// Claims are levels in evals/claims.yml, each checked against a committed run file with --fresh semantics: a stale or
// incomplete run fails its claims, never passes them.
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import { type RunCore, computeResults, restrictToPersona } from "./analyse.ts";
import { type LoadedAudit, auditPathFor, auditProblems, auditedFaith, readAudit } from "./audit.ts";
import { freshProblems } from "./fresh.ts";
import { deterministicNotWorse, deterministicUplift } from "./metrics.ts";
import { MIN_TASKS } from "./report.ts";
import { type RunFile, baselineOf, readRunFile, runBaseline } from "./runfile.ts";
import { Persona } from "./task-schema.ts";
import { EvalError, fileSha256, fmt } from "./util.ts";
import { BaselineSchema } from "./work.ts";

export const UPLIFT_LOWER_BOUND = 0.5;
export const NO_HARM_WIN_RATE = 0.4;

const ALLOWED: Record<string, readonly string[]> = {
  style: ["uplift", "no-harm"],
  ai: ["uplift", "no-harm"],
  faith: ["zero-hard-fails", "no-harm"],
  deterministic: ["uplift", "no-harm"],
};

export const ClaimSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
    /** Run file, relative to the repo root. */
    run: z.string().min(1),
    question: z.enum(["style", "ai", "faith", "deterministic"]),
    level: z.enum(["uplift", "no-harm", "zero-hard-fails"]),
    persona: Persona.optional(),
    /** When set, the run must compare skill with this baseline (plain or profile), or the claim fails. */
    baseline: BaselineSchema.optional(),
    /** faith only: use the counts after the faith audit overlay (overturned hard fails removed). */
    audited: z.boolean().optional(),
    note: z.string().optional(),
  })
  .strict()
  .superRefine((c, ctx) => {
    if (!ALLOWED[c.question]?.includes(c.level)) ctx.addIssue({ code: "custom", path: ["level"], message: `level ${c.level} does not apply to question ${c.question} (allowed: ${ALLOWED[c.question]?.join(", ")})` });
    if (c.audited === true && c.question !== "faith") ctx.addIssue({ code: "custom", path: ["audited"], message: "audited applies only to faith claims" });
  });
export type Claim = z.infer<typeof ClaimSchema>;

export const ClaimsFileSchema = z
  .object({ version: z.literal(1), claims: z.array(ClaimSchema).nullable().default([]) })
  .strict()
  .superRefine((f, ctx) => {
    const ids = (f.claims ?? []).map((c) => c.id);
    ids.forEach((id, i) => {
      if (ids.indexOf(id) !== i) ctx.addIssue({ code: "custom", path: ["claims", i, "id"], message: `duplicate claim id ${id}` });
    });
  });

export function readClaims(path: string): Claim[] {
  if (!existsSync(path)) throw new EvalError(`claims file not found: ${path}`);
  let doc: unknown;
  try {
    doc = parseYaml(readFileSync(path, "utf8"));
  } catch (e) {
    throw new EvalError(`${path} is not valid YAML: ${(e as Error).message.split("\n")[0]}`);
  }
  const r = ClaimsFileSchema.safeParse(doc ?? {});
  if (!r.success) throw new EvalError(`${path} is invalid:\n${r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n")}`);
  return r.data.claims ?? [];
}

export interface ClaimResult {
  id: string;
  pass: boolean;
  /** Evidence lines, then the reason. */
  lines: string[];
  reason: string;
}

export const runPath = (root: string, p: string) => (isAbsolute(p) ? p : join(root, p));

export interface LoadedRun {
  run: RunFile | null;
  /** Everything --fresh checks, plus the faith audit's problems when the run has an audit. */
  problems: string[];
  audit: LoadedAudit | null;
  /** Where the audit is or would be. */
  auditPath: string;
}

/**
 * A run file's --fresh problems plus its faith audit overlay's (when it has one): an invalid audit, an audit written for
 * another version of the run file, or an entry that is not a hard fail of the run.
 */
export function loadRunChecked(root: string, full: string): LoadedRun {
  const auditPath = auditPathFor(full);
  let run: RunFile;
  try {
    run = readRunFile(full);
  } catch (e) {
    return { run: null, problems: [(e as Error).message], audit: null, auditPath };
  }
  const problems = freshProblems(root, run);
  let audit: LoadedAudit | null = null;
  try {
    audit = readAudit(full);
  } catch (e) {
    problems.push((e as Error).message);
  }
  if (audit) problems.push(...auditProblems(audit, fileSha256(full), computeResults(run)));
  return { run, problems, audit, auditPath };
}

/** Loads a run file, its audit and their fresh problems once per path. */
export class RunCache {
  private readonly cache = new Map<string, LoadedRun>();
  private readonly root: string;
  constructor(root: string) {
    this.root = root;
  }
  get(path: string): LoadedRun {
    const full = runPath(this.root, path);
    const hit = this.cache.get(full);
    if (hit) return hit;
    const entry = loadRunChecked(this.root, full);
    this.cache.set(full, entry);
    return entry;
  }
}

export function evaluateClaim(claim: Claim, cache: RunCache): ClaimResult {
  const fail = (reason: string, lines: string[] = []): ClaimResult => ({ id: claim.id, pass: false, lines, reason });
  const { run, problems, audit, auditPath } = cache.get(claim.run);
  if (run === null) return fail(`run file unusable: ${problems[0] ?? "unknown error"}`);
  if (problems.length > 0) return fail(`re-run needed: ${claim.run} is not fresh (${problems.length} problem(s))`, problems);
  const baseline = runBaseline(run);
  if (claim.baseline !== undefined && claim.baseline !== baseline) return fail(`the claim is about skill vs ${claim.baseline}, but ${claim.run} compares skill with ${baseline}`);
  const core: RunCore = claim.persona ? restrictToPersona(run, claim.persona) : run;
  const scope = claim.persona ? `persona ${claim.persona}` : "all personas";
  if (core.tasks.length < MIN_TASKS) return fail(`too few tasks: ${core.tasks.length} for ${scope}, at least ${MIN_TASKS} needed`);
  const r = computeResults(core);
  const base = baselineOf(r.deterministic.overall, baseline);
  const skill = r.deterministic.overall.skill;
  const lines = [`scope: ${scope}, ${core.tasks.length} tasks, ${run.meta.runs} run(s), skill vs ${baseline}`];
  const pass = (ok: boolean, reason: string): ClaimResult => ({ id: claim.id, pass: ok, lines, reason });

  if (claim.question === "style" || claim.question === "ai") {
    const s = r.judged[claim.question].overall;
    lines.push(`${claim.question}: won ${s.wins}, lost ${s.losses}, tied ${s.ties}; win rate (ties excluded) ${fmt(s.winRate)}; 95% interval ${s.bootstrap ? `${fmt(s.bootstrap[0])} to ${fmt(s.bootstrap[1])}` : "n/a"}`);
    if (claim.level === "uplift") {
      const lo = s.bootstrap?.[0] ?? null;
      return pass(lo !== null && lo > UPLIFT_LOWER_BOUND, `bootstrap lower bound ${fmt(lo)} ${lo !== null && lo > UPLIFT_LOWER_BOUND ? ">" : "is not >"} ${UPLIFT_LOWER_BOUND}`);
    }
    const d = deterministicNotWorse(base, skill, baseline);
    lines.push(...d.lines);
    const rateOk = s.winRate !== null && s.winRate >= NO_HARM_WIN_RATE;
    return pass(rateOk && d.ok, `win rate ${fmt(s.winRate)} ${rateOk ? ">=" : "is not >="} ${NO_HARM_WIN_RATE}; deterministic quality ${d.ok ? "not worse" : "worse"}`);
  }
  if (claim.question === "faith") {
    const judged = { base: baselineOf(r.faith, baseline), skill: r.faith.skill };
    lines.push(`invented (judge): ${baseline} ${judged.base.invented} of ${judged.base.drafts}, skill ${judged.skill.invented} of ${judged.skill.drafts}`);
    let f = judged;
    let what = "judged";
    if (claim.audited === true) {
      if (!audit) return fail(`audited: true, but ${claim.run} has no faith audit (${auditPath})`, lines);
      const a = auditedFaith(r, baseline, new Map(core.tasks.map((t) => [t.id, t.persona])), audit.audit.entries);
      f = { base: a.baseline, skill: a.skill };
      what = "after the audit";
      lines.push(`invented (audited, ${a.audited} hard fail(s) audited, ${a.overturned.length} overturned): ${baseline} ${f.base.invented} of ${f.base.drafts}, skill ${f.skill.invented} of ${f.skill.drafts}`);
    }
    if (claim.level === "zero-hard-fails") return pass(f.skill.invented === 0, `${f.skill.invented} skill draft(s) ${what} to invent a fact`);
    return pass(f.skill.invented <= f.base.invented, `skill ${f.skill.invented} ${f.skill.invented <= f.base.invented ? "<=" : ">"} ${baseline} ${f.base.invented}${claim.audited === true ? " (audited)" : ""}`);
  }
  const d = claim.level === "uplift" ? deterministicUplift(base, skill, baseline) : deterministicNotWorse(base, skill, baseline);
  lines.push(...d.lines);
  return pass(d.ok, `deterministic ${claim.level} ${d.ok ? "holds" : "does not hold"}`);
}
