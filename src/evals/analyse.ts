// Pure computations over a run's outputs and verdicts: completeness, results and flags. Used by score (to write the
// run file) and by report and gate (to recompute instead of trusting stored numbers).
import { type DraftMetrics, aggregate } from "./metrics.ts";
import { type Condition, conditionsFor } from "./prompts.ts";
import { type Flags, type Results, type RunFile, type RunOutput, pairFor, runBaseline } from "./runfile.ts";
import { type Outcome, type Question, outcomeFor, questionStats, tally } from "./stats.ts";
import { normaliseText, subSeed } from "./util.ts";

export type RunCore = Pick<RunFile, "meta" | "tasks" | "outputs" | "voice" | "faith"> & {
  /** Set by restrictToPersona: the run is one persona's slice, and its bootstrap uses that persona's seed. */
  scope?: { persona: string };
};

/**
 * The seed of one bootstrap interval. The overall interval of a persona's slice (restrictToPersona, used by persona
 * claims) and that persona's row in the full report use the same seed, so the report and the gate print the same
 * interval for the same data.
 */
export function bootstrapSeed(seed: number, question: string, group?: { key: "persona" | "channel"; value: string }): number {
  return subSeed(seed, group ? `bootstrap:${question}:${group.key}:${group.value}` : `bootstrap:${question}`);
}

/** The current tasks of the split, as the completeness check needs them. */
export interface CurrentTask {
  id: string;
  persona: string;
  channel: string;
}

/**
 * Everything that makes a run incomplete or inconsistent: a missing or duplicate output or verdict, an entry for an
 * unknown task, and (when current tasks are given) a run that does not cover every current task of its split or a task
 * relabelled to another persona or channel. Empty means complete.
 */
export function completenessProblems(run: RunCore, current?: readonly CurrentTask[]): string[] {
  const problems: string[] = [];
  const ids = run.tasks.map((t) => t.id);
  const known = new Set(ids);
  if (known.size !== ids.length) problems.push(`the task list names a task twice: ${ids.filter((id, i) => ids.indexOf(id) !== i).join(", ")}`);
  const runs = Array.from({ length: run.meta.runs }, (_, i) => i + 1);
  const baseline = runBaseline(run);
  const conditions: readonly Condition[] = conditionsFor(baseline);

  const outputs = new Map<string, number>();
  for (const o of run.outputs) {
    if (!known.has(o.task)) problems.push(`output for unknown task ${o.task}`);
    if (o.run > run.meta.runs) problems.push(`output for ${o.task} has run ${o.run} but the run file has ${run.meta.runs} runs`);
    if (!conditions.includes(o.condition)) problems.push(`output for ${o.task} run ${o.run} has condition ${o.condition}, but the run compares skill with ${baseline}`);
    const k = `${o.task} run ${o.run} ${o.condition}`;
    outputs.set(k, (outputs.get(k) ?? 0) + 1);
  }
  for (const [k, n] of outputs) if (n > 1) problems.push(`duplicate output: ${k} (${n} entries)`);
  for (const t of ids) for (const r of runs) for (const c of conditions) if (!outputs.has(`${t} run ${r} ${c}`)) problems.push(`missing output: ${t} run ${r} ${c}`);

  for (const [kind, list] of [["voice", run.voice], ["faith", run.faith]] as const) {
    const seen = new Map<string, number>();
    for (const v of list) {
      if (!known.has(v.task)) problems.push(`${kind} verdict for unknown task ${v.task}`);
      const k = `${v.task} run ${v.run}`;
      seen.set(k, (seen.get(k) ?? 0) + 1);
    }
    for (const [k, n] of seen) if (n > 1) problems.push(`duplicate ${kind} verdict: ${k} (${n} entries)`);
    for (const t of ids) for (const r of runs) if (!seen.has(`${t} run ${r}`)) problems.push(`missing ${kind} verdict: ${t} run ${r}`);
  }

  if (current) {
    const now = new Map(current.map((t) => [t.id, t]));
    for (const t of current) if (!known.has(t.id)) problems.push(`the run does not cover current task ${t.id} of its split: re-run needed`);
    for (const t of run.tasks) {
      const c = now.get(t.id);
      if (!c) problems.push(`task ${t.id} is no longer in the split: re-run needed`);
      else {
        if (c.persona !== t.persona) problems.push(`task ${t.id} was measured as persona ${t.persona} but is now ${c.persona}: relabelled, re-run needed`);
        if (c.channel !== t.channel) problems.push(`task ${t.id} was measured as channel ${t.channel} but is now ${c.channel}: re-run needed`);
      }
    }
  }
  return problems;
}

// "the skill" alone is ordinary English ("the skill I most want to build"), so it is only flagged in a context that
// refers to a skill file or instructions.
const LEAK_PATTERNS: ReadonlyArray<[string, RegExp]> = [
  ["the skill", /\b(?:the|this) skill (?:says|said|file|files|tells|told|guide|instructions?|rules?)\b|\b(?:per|according to|following) (?:the|this) skill\b/i],
  ["SKILL.md", /skill\.md/i],
  ["write-like-me", /write[- ]like[- ]me/i],
  ["voice profile", /\bvoice profile\b/i],
  ["profile says", /\bmy profile says\b/i],
  ["writing guide", /\bwriting guide\b/i],
  ["references/", /\breferences\/[\w-]+\.md\b/i],
  ["tell checker", /\btells?\b.{0,20}\bcheck/i],
];

const quoteKey = (s: string) => normaliseText(s).toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"');

export function computeFlags(run: Pick<RunCore, "meta" | "outputs" | "faith">): Flags {
  const baseline = runBaseline(run);
  const groups = new Map<string, RunOutput[]>();
  for (const o of run.outputs) {
    const k = `${o.task}\0${o.condition}`;
    groups.set(k, [...(groups.get(k) ?? []), o]);
  }
  const identicalOutputs: Flags["identicalOutputs"] = [];
  for (const list of groups.values()) {
    const byText = new Map<string, number[]>();
    for (const o of list) byText.set(normaliseText(o.text), [...(byText.get(normaliseText(o.text)) ?? []), o.run]);
    for (const rs of byText.values()) if (rs.length > 1 && list[0]) identicalOutputs.push({ task: list[0].task, condition: list[0].condition, runs: [...rs].sort((a, b) => a - b) });
  }
  identicalOutputs.sort((a, b) => a.task.localeCompare(b.task) || a.condition.localeCompare(b.condition) || (a.runs[0] ?? 0) - (b.runs[0] ?? 0));

  const leaks: Flags["leaks"] = [];
  for (const o of run.outputs) for (const [name, re] of LEAK_PATTERNS) if (re.test(o.text)) leaks.push({ task: o.task, run: o.run, condition: o.condition, match: name });
  leaks.sort((a, b) => a.task.localeCompare(b.task) || a.run - b.run || a.condition.localeCompare(b.condition) || a.match.localeCompare(b.match));

  const text = new Map(run.outputs.map((o) => [`${o.task}\0${o.run}\0${o.condition}`, quoteKey(o.text)]));
  const quotesNotFound: Flags["quotesNotFound"] = [];
  for (const f of run.faith) {
    for (const side of ["A", "B"] as const) {
      const condition: Condition = side === f.skillIs ? "skill" : baseline;
      const draft = text.get(`${f.task}\0${f.run}\0${condition}`) ?? "";
      const list = side === "A" ? f.unsupported_a : f.unsupported_b;
      for (const q of list) {
        const needle = quoteKey(q).replace(/^["'.\s]+|["'.\s]+$/g, "");
        if (needle !== "" && !draft.includes(needle)) quotesNotFound.push({ task: f.task, run: f.run, condition, quote: q });
      }
    }
  }
  return { identicalOutputs, leaks, quotesNotFound };
}

function judged(run: RunCore, question: Question): Results["judged"]["style"] {
  const taskInfo = new Map(run.tasks.map((t) => [t.id, t]));
  const items: Array<{ task: string; outcome: Outcome; persona: string; channel: string }> = run.voice.map((v) => ({
    task: v.task,
    outcome: outcomeFor(question, question === "style" ? v.style : v.ai, v.skillIs),
    persona: taskInfo.get(v.task)?.persona ?? "?",
    channel: taskInfo.get(v.task)?.channel ?? "?",
  }));
  const seed = run.meta.seed;
  const by = (key: "persona" | "channel") => {
    const out: Record<string, ReturnType<typeof questionStats>> = {};
    for (const value of [...new Set(items.map((i) => i[key]))].sort()) out[value] = questionStats(tally(items.filter((i) => i[key] === value)), bootstrapSeed(seed, question, { key, value }));
    return out;
  };
  const perTask = tally(items);
  const overallSeed = run.scope ? bootstrapSeed(seed, question, { key: "persona", value: run.scope.persona }) : bootstrapSeed(seed, question);
  return { overall: questionStats(perTask, overallSeed), perTask, perPersona: by("persona"), perChannel: by("channel") };
}

export function computeResults(run: RunCore): Results {
  const personaOf = new Map(run.tasks.map((t) => [t.id, t.persona]));
  const baseline = runBaseline(run);
  const pair = (filter: (o: RunOutput) => boolean) => {
    const of = (c: Condition) => aggregate(run.outputs.filter((o) => o.condition === c && filter(o)).map((o) => o.metrics as DraftMetrics));
    return pairFor(baseline, of(baseline), of("skill"));
  };
  const personas = [...new Set(run.tasks.map((t) => t.persona))].sort();

  const hardFails: Results["faith"]["hardFails"] = [];
  const faithRows = run.faith.flatMap((f) =>
    (["A", "B"] as const).map((side) => ({
      task: f.task,
      run: f.run,
      condition: (side === f.skillIs ? "skill" : baseline) as Condition,
      invented: side === "A" ? f.invented_a : f.invented_b,
      quotes: side === "A" ? f.unsupported_a : f.unsupported_b,
    })),
  );
  for (const r of faithRows) if (r.invented) hardFails.push({ task: r.task, run: r.run, condition: r.condition, quotes: r.quotes });
  hardFails.sort((a, b) => a.task.localeCompare(b.task) || a.run - b.run || a.condition.localeCompare(b.condition));
  const faithCount = (rows: typeof faithRows, c: Condition) => {
    const of = rows.filter((r) => r.condition === c);
    return { drafts: of.length, invented: of.filter((r) => r.invented).length };
  };

  return {
    deterministic: {
      overall: pair(() => true),
      perPersona: Object.fromEntries(personas.map((p) => [p, pair((o) => personaOf.get(o.task) === p)])),
    },
    judged: { style: judged(run, "style"), ai: judged(run, "ai") },
    faith: {
      ...pairFor(baseline, faithCount(faithRows, baseline), faithCount(faithRows, "skill")),
      perPersona: Object.fromEntries(
        personas.map((p) => {
          const rows = faithRows.filter((r) => personaOf.get(r.task) === p);
          return [p, pairFor(baseline, faithCount(rows, baseline), faithCount(rows, "skill"))];
        }),
      ),
      hardFails,
    },
  };
}

/** The run restricted to one persona's tasks (for persona claims). */
export function restrictToPersona(run: RunCore, persona: string): RunCore {
  const keep = new Set(run.tasks.filter((t) => t.persona === persona).map((t) => t.id));
  return {
    meta: run.meta,
    scope: { persona },
    tasks: run.tasks.filter((t) => keep.has(t.id)),
    outputs: run.outputs.filter((o) => keep.has(o.task)),
    voice: run.voice.filter((v) => keep.has(v.task)),
    faith: run.faith.filter((f) => keep.has(f.task)),
  };
}

/** Lists the first differences between two JSON-like values, as dotted paths. */
export function jsonDiff(a: unknown, b: unknown, path = "", out: string[] = [], max = 10): string[] {
  if (out.length >= max) return out;
  if (typeof a !== typeof b || Array.isArray(a) !== Array.isArray(b) || a === null || b === null || typeof a !== "object") {
    if (JSON.stringify(a) !== JSON.stringify(b)) out.push(`${path || "(root)"}: stored ${JSON.stringify(a)?.slice(0, 80)}, recomputed ${JSON.stringify(b)?.slice(0, 80)}`);
    return out;
  }
  const ao = a as Record<string, unknown>;
  const bo = b as Record<string, unknown>;
  for (const k of [...new Set([...Object.keys(ao), ...Object.keys(bo)])].sort()) jsonDiff(ao[k], bo[k], path ? `${path}.${k}` : k, out, max);
  return out;
}
