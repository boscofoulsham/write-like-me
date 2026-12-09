// The faithfulness audit overlay: evals/runs/<run>.faith-audit.yml, written by a person (or a reviewer) who checked the
// faith judge's hard fails by hand. Each entry upholds or overturns one hard fail, with a reason. The run file itself is
// never edited: report shows the judge's counts and the audited counts side by side, and a faith claim uses the audited
// counts only when it says `audited: true`.
//
// The overlay is bound to the run file it audits by that file's sha256 (run_sha256), and may only name real hard fails
// of that run (recomputed from its verdicts). A re-scored run file, an entry for a draft the judge did not fail, or a
// duplicate entry makes the run not fresh, like a changed input does.
import { existsSync, readFileSync } from "node:fs";
import { isScalar, parseDocument } from "yaml";
import { z } from "zod";
import type { Baseline, Condition } from "./prompts.ts";
import { type Results, baselineOf } from "./runfile.ts";
import { EvalError, sha256 } from "./util.ts";
import { ConditionSchema, Sha } from "./work.ts";

export const AuditEntry = z
  .object({
    task: z.string().min(1),
    run: z.number().int().positive(),
    condition: ConditionSchema,
    verdict: z.enum(["upheld", "overturned"]),
    reason: z.string().trim().min(1),
  })
  .strict();
export type AuditEntry = z.infer<typeof AuditEntry>;

export const AuditFileSchema = z
  .object({
    version: z.literal(1),
    /** sha256 of the run file this audit is for. */
    run_sha256: Sha,
    entries: z.array(AuditEntry),
  })
  .strict();
export type AuditFile = z.infer<typeof AuditFileSchema>;

export interface LoadedAudit {
  path: string;
  /** sha256 of the audit file itself, for the report. */
  sha256: string;
  audit: AuditFile;
}

/** evals/runs/x.json -> evals/runs/x.faith-audit.yml */
export const auditPathFor = (runFile: string): string => `${runFile.replace(/\.json$/i, "")}.faith-audit.yml`;

/** Reads the audit next to a run file. Null when there is none; throws EvalError when it is not valid. */
export function readAudit(runFile: string): LoadedAudit | null {
  const path = auditPathFor(runFile);
  if (!existsSync(path)) return null;
  const raw = readFileSync(path);
  const text = raw.toString("utf8");
  const parsed = parseDocument(text);
  if (parsed.errors.length > 0) throw new EvalError(`${path} is not valid YAML: ${parsed.errors[0]?.message.split("\n")[0] ?? "parse error"}`);
  let doc: unknown = parsed.toJS();
  // An unquoted hash made only of digits (or digits and one "e") reads as a number in YAML: take its source text.
  const shaNode = parsed.get("run_sha256", true);
  if (isScalar(shaNode) && typeof shaNode.value !== "string" && shaNode.range && typeof doc === "object" && doc !== null) {
    doc = { ...doc, run_sha256: text.slice(shaNode.range[0], shaNode.range[1]).trim() };
  }
  const r = AuditFileSchema.safeParse(doc ?? {});
  if (!r.success) throw new EvalError(`${path} is not a valid faith audit:\n${r.error.issues.map((i) => `${i.path.join(".") || "(file)"}: ${i.message}`).join("\n")}`);
  return { path, sha256: sha256(raw), audit: r.data };
}

const key = (x: { task: string; run: number; condition: string }) => `${x.task} run ${x.run} ${x.condition}`;

/**
 * Why an audit does not fit its run file: it was written for another version of the run file, it names a draft that is
 * not a hard fail of the run, or it names one twice. Empty means it fits.
 */
export function auditProblems(audit: LoadedAudit, runFileSha256: string, results: Results): string[] {
  const problems: string[] = [];
  const name = "the faith audit";
  if (audit.audit.run_sha256 !== runFileSha256) {
    problems.push(`${name} was written for run file sha256 ${audit.audit.run_sha256.slice(0, 12)}, the run file is ${runFileSha256.slice(0, 12)} now: re-audit needed`);
  }
  const hard = new Set(results.faith.hardFails.map(key));
  const seen = new Set<string>();
  for (const e of audit.audit.entries) {
    const k = key(e);
    if (seen.has(k)) problems.push(`${name} names ${k} twice`);
    seen.add(k);
    if (!hard.has(k)) problems.push(`${name} names ${k}, which is not a hard fail in the run: re-audit needed`);
  }
  return problems;
}

export interface FaithCounts {
  drafts: number;
  invented: number;
}

export interface AuditedFaith {
  baseline: FaithCounts;
  skill: FaithCounts;
  perPersona: Record<string, { baseline: FaithCounts; skill: FaithCounts }>;
  /** Hard fails in these results that the audit names. */
  audited: number;
  overturned: Array<AuditEntry & { quotes: string[] }>;
  upheld: AuditEntry[];
}

/**
 * The faith counts with every overturned hard fail removed. Only entries that match a hard fail in these results count,
 * so the same audit works on a persona's slice of the run. Hard fails the audit does not name stay counted.
 */
export function auditedFaith(results: Results, baseline: Baseline, personaOf: ReadonlyMap<string, string>, entries: readonly AuditEntry[]): AuditedFaith {
  const f = results.faith;
  const hard = new Map(f.hardFails.map((h) => [key(h), h]));
  const matched = entries.filter((e) => hard.has(key(e)));
  const overturned = matched.filter((e) => e.verdict === "overturned").map((e) => ({ ...e, quotes: hard.get(key(e))?.quotes ?? [] }));
  const minus = (c: FaithCounts, condition: Condition, persona?: string): FaithCounts => ({
    drafts: c.drafts,
    invented: c.invented - overturned.filter((e) => e.condition === condition && (persona === undefined || personaOf.get(e.task) === persona)).length,
  });
  const perPersona: AuditedFaith["perPersona"] = {};
  for (const [p, x] of Object.entries(f.perPersona)) perPersona[p] = { baseline: minus(baselineOf(x, baseline), baseline, p), skill: minus(x.skill, "skill", p) };
  return {
    baseline: minus(baselineOf(f, baseline), baseline),
    skill: minus(f.skill, "skill"),
    perPersona,
    audited: matched.length,
    overturned,
    upheld: matched.filter((e) => e.verdict === "upheld"),
  };
}
