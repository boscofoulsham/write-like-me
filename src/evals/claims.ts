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
import { faithDifferenceBootstrap } from "./stats.ts";
import { type RunFile, baselineOf, readRunFile, runBaseline } from "./runfile.ts";
import { Persona } from "./task-schema.ts";
import { EvalError, fileSha256, fmt } from "./util.ts";
import { BaselineSchema, Sha } from "./work.ts";

const UPLIFT_LOWER_BOUND = 0.5;
const NO_HARM_WIN_RATE = 0.4;

const ALLOWED: Record<string, readonly string[]> = {
  style: ["uplift", "no-harm"],
  ai: ["uplift", "no-harm"],
  faith: ["zero-hard-fails", "no-harm", "uplift"],
  deterministic: ["uplift", "no-harm"],
};

const ClaimSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
    /** Run file, relative to the repo root. */
    run: z.string().min(1),
    question: z.enum(["style", "ai", "faith", "deterministic"]),
    level: z.enum(["uplift", "no-harm", "zero-hard-fails"]),
    persona: Persona.optional(),
    /** When set, the run must compare skill with this baseline (plain or profile), or the claim fails. */
    baseline: BaselineSchema.optional(),
    /** faith only: use the counts after the faith audit overlay (overturned hard fails removed, missed ones added). */
    audited: z.boolean().optional(),
    /**
     * With audited: true, the sha256 of the run's faith audit file (evals/runs/<run>.faith-audit.yml). The claim fails
     * when the file's hash differs, so an edited audit (a flipped verdict, a deleted entry) needs a visible change here.
     */
    audit_sha256: Sha.optional(),
    note: z.string().optional(),
  })
  .strict()
  .superRefine((c, ctx) => {
    if (!ALLOWED[c.question]?.includes(c.level)) ctx.addIssue({ code: "custom", path: ["level"], message: `level ${c.level} does not apply to question ${c.question} (allowed: ${ALLOWED[c.question]?.join(", ")})` });
    if (c.audited === true && c.question !== "faith") ctx.addIssue({ code: "custom", path: ["audited"], message: "audited applies only to faith claims" });
    if (c.audit_sha256 !== undefined && c.audited !== true) ctx.addIssue({ code: "custom", path: ["audit_sha256"], message: "audit_sha256 applies only to claims with audited: true" });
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

/**
 * The drop in the share of drafts that invent something (baseline minus skill, inventing drafts over drafts per
 * condition), with a task-clustered bootstrap 95% interval. With an audit, the drafts are the judge's hard fails minus
 * the overturned ones plus the missed ones.
 */
export function faithDrop(core: RunCore, r: ReturnType<typeof computeResults>, baseline: "plain" | "profile", audit?: LoadedAudit["audit"]): { drop: number; ci: [number, number] | null } {
  type Ref = { task: string; run: number; condition: string };
  const same = (x: Ref) => (y: Ref) => x.task === y.task && x.run === y.run && x.condition === y.condition;
  let inventing: Ref[] = r.faith.hardFails.map((h) => ({ task: h.task, run: h.run, condition: h.condition }));
  if (audit) {
    const a = auditedFaith(r, baseline, new Map(core.tasks.map((t) => [t.id, t.persona])), audit);
    inventing = [...inventing.filter((h) => !a.overturned.some(same(h))), ...a.missed.map((m) => ({ task: m.task, run: m.run, condition: m.condition }))];
  }
  const perTask = core.tasks.map((t) => ({
    baseline: inventing.filter((h) => h.task === t.id && h.condition === baseline).length,
    skill: inventing.filter((h) => h.task === t.id && h.condition === "skill").length,
    drafts: core.meta.runs,
  }));
  const drafts = perTask.reduce((n, t) => n + t.drafts, 0);
  const drop = drafts === 0 ? 0 : perTask.reduce((d, t) => d + t.baseline - t.skill, 0) / drafts;
  return { drop, ci: faithDifferenceBootstrap(perTask, core.meta.seed) };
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
}

/**
 * A run file's --fresh problems plus its faith audit overlay's (when it has one): an invalid audit, or one that does not
 * fit the run file (see auditProblems).
 */
export function loadRunChecked(root: string, full: string): LoadedRun {
  let run: RunFile;
  try {
    run = readRunFile(full);
  } catch (e) {
    return { run: null, problems: [(e as Error).message], audit: null };
  }
  const problems = freshProblems(root, run);
  let audit: LoadedAudit | null = null;
  try {
    audit = readAudit(full);
  } catch (e) {
    problems.push((e as Error).message);
  }
  if (audit) problems.push(...auditProblems(audit, fileSha256(full), run, computeResults(run)));
  return { run, problems, audit };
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
  const { run, problems, audit } = cache.get(claim.run);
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
      const auditRel = auditPathFor(claim.run);
      if (!audit) return fail(`audited: true, but ${claim.run} has no faith audit (${auditRel})`, lines);
      if (claim.audit_sha256 === undefined) return fail(`audited: true needs audit_sha256, the sha256 of ${auditRel} (it is ${audit.sha256} now): check the audit, then pin it`, lines);
      if (claim.audit_sha256 !== audit.sha256) return fail(`audit changed, re-check needed: the claim pins audit_sha256 ${claim.audit_sha256.slice(0, 12)}, ${auditRel} is ${audit.sha256.slice(0, 12)} now`, lines);
      const a = auditedFaith(r, baseline, new Map(core.tasks.map((t) => [t.id, t.persona])), audit.audit);
      f = { base: a.baseline, skill: a.skill };
      what = "after the audit";
      const c = a.conditions;
      for (const [cond, x] of [[baseline, c.baseline], ["skill", c.skill]] as const) {
        lines.push(`audit ${cond}: ${x.judged} hard fail(s) by the judge, ${x.overturned} overturned, ${x.missed} missed found in ${x.sampled} sampled unflagged draft(s), ${x.invented} of ${x.drafts} after the audit`);
      }
      lines.push(`invented (audited): ${baseline} ${f.base.invented} of ${f.base.drafts}, skill ${f.skill.invented} of ${f.skill.drafts}`);
    }
    if (claim.level === "zero-hard-fails") return pass(f.skill.invented === 0, `${f.skill.invented} skill draft(s) ${what} to invent a fact`);
    if (claim.level === "uplift") {
      // Fewer inventing drafts with the skill, with a task-clustered interval for the difference in share that stays above 0.
      const { drop, ci } = faithDrop(core, r, baseline, claim.audited === true ? audit?.audit : undefined);
      lines.push(`drop in the share of inventing drafts (${baseline} minus skill${claim.audited === true ? ", audited" : ""}): ${fmt(drop)}; 95% interval ${ci ? `${fmt(ci[0])} to ${fmt(ci[1])}` : "n/a"}`);
      const lo = ci?.[0] ?? null;
      return pass(lo !== null && lo > 0, `bootstrap lower bound of the drop ${fmt(lo)} ${lo !== null && lo > 0 ? ">" : "is not >"} 0`);
    }
    return pass(f.skill.invented <= f.base.invented, `skill ${f.skill.invented} ${f.skill.invented <= f.base.invented ? "<=" : ">"} ${baseline} ${f.base.invented}${claim.audited === true ? " (audited)" : ""}`);
  }
  const d = claim.level === "uplift" ? deterministicUplift(base, skill, baseline) : deterministicNotWorse(base, skill, baseline);
  lines.push(...d.lines);
  return pass(d.ok, `deterministic ${claim.level} ${d.ok ? "holds" : "does not hold"}`);
}
