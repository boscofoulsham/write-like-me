// The faithfulness audit overlay: evals/runs/<run>.faith-audit.yml, written by whoever re-checked the faith
// judge's verdicts (for the committed runs, fresh blind Claude subagents; each file's header says who). The run file itself is never edited: report shows the judge's counts and the audited
// counts side by side, and a faith claim uses the audited counts only when it says `audited: true`.
//
// Precision: every hard fail of the run (a draft the judge marked invented) must have an entry, upheld or overturned,
// with a reason. Overturned hard fails are removed from the audited counts.
// Recall: the auditor may also check drafts the judge did NOT flag. A `missed` entry (with a reason) is an unflagged
// draft that does state an invented fact: it is added to the audited counts. `sampled` lists the unflagged drafts the
// auditor checked and found clean, so the report can say how many unflagged drafts were checked and how many misses
// were found among them (sampled clean plus missed).
//
// The overlay is bound to the run file it audits by that file's sha256 (run_sha256). It may only name real drafts of
// that run, each at most once: upheld and overturned only hard fails, missed and sampled only unflagged drafts. A
// re-scored run file, a missing hard fail, a wrong or duplicate entry makes the run not fresh, like a changed input does.
// A claim with `audited: true` also pins the audit file's own sha256 (claims.ts), so editing the audit is visible.
import { existsSync, readFileSync } from "node:fs";
import { isScalar, parseDocument } from "yaml";
import { z } from "zod";
import type { RunCore } from "./analyse.ts";
import type { Baseline, Condition } from "./prompts.ts";
import { type Results, baselineOf } from "./runfile.ts";
import { EvalError, sha256 } from "./util.ts";
import { ConditionSchema, Sha } from "./work.ts";

const DraftRef = z
  .object({
    task: z.string().min(1),
    run: z.number().int().positive(),
    condition: ConditionSchema,
  })
  .strict();
type DraftRef = z.infer<typeof DraftRef>;

const AuditEntry = DraftRef.extend({
  /** upheld or overturned: a hard fail of the judge. missed: a draft the judge did not flag that does invent a fact. */
  verdict: z.enum(["upheld", "overturned", "missed"]),
  reason: z.string().trim().min(1),
}).strict();
export type AuditEntry = z.infer<typeof AuditEntry>;

const AuditFileSchema = z
  .object({
    version: z.literal(1),
    /** sha256 of the run file this audit is for. */
    run_sha256: Sha,
    entries: z.array(AuditEntry),
    /** Drafts the judge did not flag that the auditor checked and found clean. */
    sampled: z.array(DraftRef).default([]),
  })
  .strict();
export type AuditFile = z.infer<typeof AuditFileSchema>;

export interface LoadedAudit {
  path: string;
  /** sha256 of the audit file itself: a claim with `audited: true` must name it as audit_sha256. */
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

const key = (x: DraftRef) => `${x.task} run ${x.run} ${x.condition}`;

/**
 * Why an audit does not fit its run file. Empty means it fits. It does not fit when it was written for another version
 * of the run file; when a hard fail of the run has no upheld or overturned entry; when an entry or a sampled draft is not
 * a draft of the run, or is named twice; when upheld or overturned names a draft the judge did not flag; and when missed
 * or sampled names one it did flag.
 */
export function auditProblems(audit: LoadedAudit, runFileSha256: string, run: Pick<RunCore, "outputs">, results: Results): string[] {
  const problems: string[] = [];
  const name = "the faith audit";
  if (audit.audit.run_sha256 !== runFileSha256) {
    problems.push(`${name} was written for run file sha256 ${audit.audit.run_sha256.slice(0, 12)}, the run file is ${runFileSha256.slice(0, 12)} now: re-audit needed`);
  }
  const drafts = new Set(run.outputs.map(key));
  const hard = new Set(results.faith.hardFails.map(key));
  const seen = new Set<string>();
  const audited = new Set<string>();
  const refs: Array<DraftRef & { as: AuditEntry["verdict"] | "sampled" }> = [
    ...audit.audit.entries.map((e) => ({ ...e, as: e.verdict })),
    ...audit.audit.sampled.map((s) => ({ ...s, as: "sampled" as const })),
  ];
  for (const e of refs) {
    const k = key(e);
    if (seen.has(k)) problems.push(`${name} names ${k} twice`);
    seen.add(k);
    if (!drafts.has(k)) {
      problems.push(`${name} names ${k}, which is not a draft of the run: re-audit needed`);
      continue;
    }
    if (e.as === "upheld" || e.as === "overturned") {
      if (hard.has(k)) audited.add(k);
      else problems.push(`${name} marks ${k} ${e.as}, but it is not a hard fail in the run (use missed or sampled for a draft the judge did not flag): re-audit needed`);
    } else if (hard.has(k)) {
      problems.push(`${name} ${e.as === "missed" ? "marks" : "lists"} ${k} as ${e.as}, but the judge flagged it: a hard fail is upheld or overturned: re-audit needed`);
    }
  }
  for (const h of results.faith.hardFails) {
    const k = key(h);
    if (!audited.has(k)) problems.push(`${name} does not audit hard fail ${k}: every hard fail needs an upheld or overturned entry: re-audit needed`);
  }
  return problems;
}

export interface FaithCounts {
  drafts: number;
  invented: number;
}

/** What the audit did for one condition (in the scope it was computed for). */
export interface ConditionAudit {
  drafts: number;
  /** Hard fails by the judge. */
  judged: number;
  upheld: number;
  overturned: number;
  /** Unflagged drafts the auditor checked: sampled clean plus missed. */
  sampled: number;
  /** Unflagged drafts the auditor found to invent a fact. */
  missed: number;
  /** Drafts inventing a fact after the audit: judged - overturned + missed. */
  invented: number;
}

export interface AuditedFaith {
  baseline: FaithCounts;
  skill: FaithCounts;
  perPersona: Record<string, { baseline: FaithCounts; skill: FaithCounts }>;
  /** Per condition: hard fails by the judge, upheld, overturned, unflagged drafts sampled, misses found, audited count. */
  conditions: { baseline: ConditionAudit; skill: ConditionAudit };
  overturned: Array<AuditEntry & { quotes: string[] }>;
  upheld: AuditEntry[];
  missed: AuditEntry[];
}

/**
 * The faith counts after the audit: overturned hard fails removed, missed drafts added. Only entries for tasks in
 * personaOf count (upheld and overturned only when they match a hard fail in these results, missed only when they do
 * not), so the same audit works on a persona's slice of the run.
 */
export function auditedFaith(results: Results, baseline: Baseline, personaOf: ReadonlyMap<string, string>, audit: AuditFile): AuditedFaith {
  const f = results.faith;
  const hard = new Map(f.hardFails.map((h) => [key(h), h]));
  const inScope = (e: DraftRef) => personaOf.has(e.task);
  const matched = audit.entries.filter((e) => inScope(e) && (e.verdict === "missed" ? !hard.has(key(e)) : hard.has(key(e))));
  const overturned = matched.filter((e) => e.verdict === "overturned").map((e) => ({ ...e, quotes: hard.get(key(e))?.quotes ?? [] }));
  const upheld = matched.filter((e) => e.verdict === "upheld");
  const missed = matched.filter((e) => e.verdict === "missed");
  const sampled = audit.sampled.filter((s) => inScope(s) && !hard.has(key(s)));
  const of = (list: readonly DraftRef[], condition: Condition, persona?: string) => list.filter((e) => e.condition === condition && (persona === undefined || personaOf.get(e.task) === persona)).length;
  const adjust = (c: FaithCounts, condition: Condition, persona?: string): FaithCounts => ({
    drafts: c.drafts,
    invented: c.invented - of(overturned, condition, persona) + of(missed, condition, persona),
  });
  const summary = (c: FaithCounts, condition: Condition): ConditionAudit => ({
    drafts: c.drafts,
    judged: c.invented,
    upheld: of(upheld, condition),
    overturned: of(overturned, condition),
    sampled: of(sampled, condition) + of(missed, condition),
    missed: of(missed, condition),
    invented: adjust(c, condition).invented,
  });
  const perPersona: AuditedFaith["perPersona"] = {};
  for (const [p, x] of Object.entries(f.perPersona)) perPersona[p] = { baseline: adjust(baselineOf(x, baseline), baseline, p), skill: adjust(x.skill, "skill", p) };
  const base = baselineOf(f, baseline);
  return {
    baseline: adjust(base, baseline),
    skill: adjust(f.skill, "skill"),
    perPersona,
    conditions: { baseline: summary(base, baseline), skill: summary(f.skill, "skill") },
    overturned,
    upheld,
    missed,
  };
}
