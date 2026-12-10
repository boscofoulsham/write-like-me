// `evals score`: checks the work folder is complete and unchanged, unblinds it, computes every metric and writes the
// run file.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseProfile } from "../profile/load.ts";
import { completenessProblems, computeFlags, computeResults } from "./analyse.ts";
import { inputsChangedSincePrepare, loadWork, readAnswers } from "./judge.ts";
import { type MetricsContext, draftMetrics, runCheck } from "./metrics.ts";
import { DEFAULT_PROFILES_DIR, readJudgeSamples, readPersonaFacts, readProfileText } from "./personas.ts";
import { conditionsFor } from "./prompts.ts";
import { RUN_SCHEMA, type RunFile, RunFileSchema } from "./runfile.ts";
import type { Persona } from "./task-schema.ts";
import { type LoadedTask, loadTasks } from "./tasks.ts";
import { parseVerdicts } from "./verdicts.ts";
import { EvalError, StaleError, limitList, today, zodProblems } from "./util.ts";
import { JudgeKey, JudgeManifest, type JudgeType, metaProfilesDir, paths, readJson, workBaseline } from "./work.ts";

/**
 * Builds the metric context (task, facts, profile) for each task, with the profiles from the folder the conditions saw
 * (relative to root, default voice). Throws if a profile does not parse.
 */
/**
 * Answers that look as if they were written for another task: the draft fails most of its own task's "mentions" checks
 * while passing every one (at least two) of another task's. This catches a generator that wrote an answer into the
 * wrong packet file, which would otherwise be judged against the wrong request.
 */
export function misplacedAnswers(outputs: ReadonlyArray<{ task: string; run: number; condition: string; text: string }>, tasks: readonly LoadedTask[]): string[] {
  const mentions = new Map(tasks.map((t) => [t.task.id, t.task.checks.filter((c) => c.type === "mentions")]));
  const passRate = (text: string, id: string): number => {
    const cs = mentions.get(id) ?? [];
    return cs.length === 0 ? 1 : cs.filter((c) => runCheck(text, c).pass).length / cs.length;
  };
  const out: string[] = [];
  for (const o of outputs) {
    if (o.text.trim() === "" || passRate(o.text, o.task) >= 0.5) continue;
    const other = tasks.find((t) => t.task.id !== o.task && (mentions.get(t.task.id)?.length ?? 0) >= 2 && passRate(o.text, t.task.id) === 1);
    if (other) out.push(`${o.task} run ${o.run} ${o.condition}: the answer reads as if written for ${other.task.id}. Regenerate that packet.`);
  }
  return out;
}

export function metricsContexts(root: string, tasks: readonly LoadedTask[], profilesDir: string = DEFAULT_PROFILES_DIR): Map<string, MetricsContext> {
  const personas = [...new Set(tasks.map((t) => t.task.persona))].sort() as Persona[];
  const per = new Map<string, Omit<MetricsContext, "task">>();
  for (const p of personas) {
    const facts = readPersonaFacts(root, p).facts;
    const profileText = readProfileText(root, p, profilesDir).text;
    const label = `${profilesDir}/${p}.md`;
    let profile;
    try {
      profile = parseProfile(profileText, label).profile;
    } catch (e) {
      const issues = (e as { issues?: string[] }).issues;
      throw new EvalError(`${label} does not parse: ${(e as Error).message}${issues ? `\n${issues.join("\n")}` : ""}`);
    }
    per.set(p, { facts, profileText, profile });
  }
  const out = new Map<string, MetricsContext>();
  for (const t of tasks) {
    const base = per.get(t.task.persona);
    if (base) out.set(t.task.id, { ...base, task: t.task });
  }
  return out;
}

export interface ScoreOptions {
  root: string;
  work: string;
  out: string;
  generatorModel: string;
  judgeModel: string;
  notes?: string;
  date?: string;
}

export function scoreWork(o: ScoreOptions): RunFile {
  const w = loadWork(o.work);
  const p = paths(w.work);
  if (!w.meta.judge || !existsSync(p.judgeKey)) throw new EvalError("no judge packets yet: run judge-prepare first");
  const answers = readAnswers(w);
  const jman = readJson(p.judgeManifest, JudgeManifest, "judge-manifest.json");
  const jkey = readJson(p.judgeKey, JudgeKey, "key/judge.json");

  // Inputs must be what the generators and judges saw.
  const stale = inputsChangedSincePrepare(o.root, w);
  const tasks = loadTasks(join(o.root, w.meta.tasksDir), w.meta.split);
  for (const persona of Object.keys(w.meta.judge.judgeSamples).sort()) {
    const now = readJudgeSamples(o.root, persona as Persona).sha256;
    if (now !== w.meta.judge.judgeSamples[persona]) stale.push(`judge samples for ${persona} changed since judge-prepare: re-judge needed`);
  }
  if (stale.length > 0) throw new StaleError(stale);

  // The key must cover every current task, every run and both conditions (skill and the baseline), with the persona
  // it had at prepare, and hold no packet of another condition.
  const baseline = workBaseline(w.meta);
  const conditions: readonly string[] = conditionsFor(baseline);
  const keyProblems: string[] = [];
  const have = new Set(Object.values(w.key.packets).map((k) => `${k.task}|${k.run}|${k.condition}`));
  for (const t of tasks) {
    for (let r = 1; r <= w.meta.runs; r++) for (const c of conditions) if (!have.has(`${t.task.id}|${r}|${c}`)) keyProblems.push(`no packet for ${t.task.id} run ${r} ${c}`);
  }
  for (const k of Object.values(w.key.packets)) {
    if (!conditions.includes(k.condition)) keyProblems.push(`packet for ${k.task} run ${k.run} has condition ${k.condition}, but this work folder compares skill with ${baseline}`);
    const t = tasks.find((x) => x.task.id === k.task);
    if (!t) keyProblems.push(`packet for task ${k.task}, which is no longer in the split`);
    else if (t.task.persona !== k.persona) keyProblems.push(`task ${k.task} was persona ${k.persona} at prepare and is ${t.task.persona} now: relabelled, re-run needed`);
  }
  if (keyProblems.length > 0) throw new EvalError(`the work folder does not match the current tasks:\n${limitList(keyProblems)}`);

  // Verdicts: every judge packet answered exactly once, with the right type.
  const typeOf = new Map<string, JudgeType>();
  for (const g of jman.groups) for (const id of g.packets) typeOf.set(id, g.type);
  const files = existsSync(p.verdicts)
    ? readdirSync(p.verdicts)
        .filter((n) => n.endsWith(".jsonl"))
        .sort()
        .map((n) => ({ label: `verdicts/${n}`, text: readFileSync(join(p.verdicts, n), "utf8") }))
    : [];
  const verdicts = parseVerdicts(files, typeOf);

  const profilesDir = metaProfilesDir(w.meta);
  const contexts = metricsContexts(o.root, tasks, profilesDir);
  const outputs: RunFile["outputs"] = Object.entries(w.key.packets)
    .map(([id, k]) => {
      const text = answers.get(id) ?? "";
      const ctx = contexts.get(k.task);
      if (!ctx) throw new EvalError(`no context for task ${k.task}`);
      return { task: k.task, run: k.run, condition: k.condition, text, metrics: draftMetrics(text, ctx) };
    })
    .sort((a, b) => a.task.localeCompare(b.task) || a.run - b.run || a.condition.localeCompare(b.condition));

  const voice: RunFile["voice"] = [];
  const faith: RunFile["faith"] = [];
  for (const pair of [...jkey.pairs].sort((a, b) => a.task.localeCompare(b.task) || a.run - b.run)) {
    const v = verdicts.voice.get(pair.voicePacket);
    const f = verdicts.faith.get(pair.faithPacket);
    if (!v || !f) throw new EvalError(`missing verdict for ${pair.task} run ${pair.run}`);
    voice.push({ task: pair.task, run: pair.run, skillIs: pair.skillIs, style: v.style, style_reason: v.style_reason, ai: v.ai, ai_reason: v.ai_reason });
    faith.push({ task: pair.task, run: pair.run, skillIs: pair.skillIs, unsupported_a: f.unsupported_a, invented_a: f.invented_a, unsupported_b: f.unsupported_b, invented_b: f.invented_b });
  }

  const core = {
    meta: {
      date: o.date ?? today(),
      generatorModel: o.generatorModel,
      judgeModel: o.judgeModel,
      method: "claude-code-subagent-packets" as const,
      seed: w.meta.seed,
      baseline,
      runs: w.meta.runs,
      split: w.meta.split,
      tasksDir: w.meta.tasksDir,
      profilesDir,
      notes: o.notes ?? "",
    },
    tasks: tasks.map((t) => ({ id: t.task.id, persona: t.task.persona, channel: t.task.channel, kind: t.task.kind })),
    outputs,
    voice,
    faith,
  };
  const misplaced = misplacedAnswers(outputs, tasks);
  if (misplaced.length > 0) throw new EvalError(`some answers look misplaced:\n${limitList(misplaced)}`);
  const problems = completenessProblems(core, core.tasks);
  if (problems.length > 0) throw new EvalError(`the run is incomplete:\n${limitList(problems)}`);
  const run: RunFile = {
    schema: RUN_SCHEMA,
    ...core,
    hashes: { ...w.meta.hashes, judgeSamples: w.meta.judge.judgeSamples },
    results: computeResults(core),
    flags: computeFlags(core),
  };
  const bad = zodProblems(RunFileSchema, run);
  if (bad.length > 0) throw new EvalError(`internal: the run file does not match its schema:\n${bad.slice(0, 10).join("\n")}`);
  mkdirSync(dirname(o.out), { recursive: true });
  writeFileSync(o.out, `${JSON.stringify(run, null, 2)}\n`);
  return run;
}
