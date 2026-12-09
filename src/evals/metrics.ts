// Deterministic metrics, computed from a stored draft. They never trust a stored number: report --fresh and the gate
// recompute them from the outputs in the run file and compare.
import { checkFacts } from "../facts/check.ts";
import { profileFactSource } from "../facts/profile-source.ts";
import type { VoiceProfile } from "../profile/schema.ts";
import { checkText } from "../tells/check.ts";
import type { Finding, Severity } from "../types.ts";
import type { Check, Task } from "./task-schema.ts";
import { countWords } from "./util.ts";

export type SeverityCounts = Record<Severity, number>;

export interface CheckOutcome {
  type: Check["type"];
  /** The pattern, or the word limit for max-words. */
  target: string;
  pass: boolean;
}

export interface DraftMetrics {
  /** Tell findings from generic rules only (no profile). */
  generic: SeverityCounts;
  /** Tell findings with the persona's profile loaded (generic and profile rules). */
  withProfile: SeverityCounts;
  /** Rule ids of the generic error findings, for the report. */
  genericErrorRules: string[];
  unsupportedClaims: number;
  /** "kind: text" of each unsupported claim. */
  unsupported: string[];
  firstPersonRate: number;
  words: number;
  /** The profile's max_words for this channel, or null when it sets none. */
  channelNorm: number | null;
  overNorm: boolean | null;
  checks: CheckOutcome[];
}

export interface MetricsContext {
  task: Task;
  /** The persona's facts.md. */
  facts: string;
  /** The raw voice profile file. Not a fact source: the parsed profile is, through profileFactSource. */
  profileText: string;
  profile: VoiceProfile;
}

const zero = (): SeverityCounts => ({ error: 0, warning: 0, info: 0 });

function count(findings: readonly Finding[]): SeverityCounts {
  const c = zero();
  for (const f of findings) c[f.severity]++;
  return c;
}

/** The draft asks about the pattern when a match sits in a line that has a "?" or in a sentence that ends with "?". */
export function asksAbout(text: string, pattern: string): boolean {
  const re = new RegExp(pattern, "gi");
  for (const m of text.matchAll(re)) {
    const i = m.index ?? 0;
    const lineStart = text.lastIndexOf("\n", i) + 1;
    const nl = text.indexOf("\n", i + m[0].length);
    const line = text.slice(lineStart, nl === -1 ? text.length : nl);
    if (line.includes("?")) return true;
    // The sentence may wrap over lines: it is a question when the first sentence end after the match is a "?".
    // A sentence end is . ! or ? followed by a space or the end of the text (so 2.5 is not one), or a blank line.
    const end = /[.!?](?=\s|$)|\n\s*\n/.exec(text.slice(i + m[0].length));
    if (end?.[0] === "?") return true;
  }
  return false;
}

export function runCheck(text: string, c: Check): CheckOutcome {
  switch (c.type) {
    case "max-words":
      return { type: c.type, target: String(c.value), pass: countWords(text) <= c.value };
    case "mentions":
      return { type: c.type, target: c.pattern, pass: new RegExp(c.pattern, "i").test(text) };
    case "not-mentions":
      return { type: c.type, target: c.pattern, pass: !new RegExp(c.pattern, "i").test(text) };
    case "asks-about":
      return { type: c.type, target: c.pattern, pass: asksAbout(text, c.pattern) };
  }
}

export function draftMetrics(text: string, ctx: MetricsContext): DraftMetrics {
  const channel = ctx.task.channel;
  const generic = checkText(text, { channel });
  const genericFindings = generic.findings.filter((f) => f.source === "generic");
  const full = checkText(text, { channel, profile: ctx.profile });
  const facts = checkFacts(text, [
    { name: "facts", text: ctx.facts },
    { name: "task-facts", text: ctx.task.facts.join("\n") },
    { name: "thread", text: ctx.task.thread ?? "" },
    { name: "request", text: ctx.task.request },
    // Who the message goes to ("Ruth Okafor, an advisor") backs the greeting name.
    { name: "recipient", text: ctx.task.recipient },
    profileFactSource(ctx.profile),
  ]);
  const words = countWords(text);
  const norm = ctx.profile.channels[channel]?.max_words ?? null;
  return {
    generic: count(genericFindings),
    withProfile: count(full.findings),
    genericErrorRules: [...new Set(genericFindings.filter((f) => f.severity === "error").map((f) => f.ruleId))].sort(),
    unsupportedClaims: facts.unsupported.length,
    unsupported: facts.unsupported.map((c) => `${c.kind}: ${c.text}`),
    firstPersonRate: full.stats.firstPersonRate,
    words,
    channelNorm: norm,
    overNorm: norm === null ? null : words > norm,
    checks: ctx.task.checks.map((c) => runCheck(text, c)),
  };
}

export interface ConditionAggregate {
  drafts: number;
  generic: SeverityCounts;
  genericMean: SeverityCounts;
  withProfile: SeverityCounts;
  withProfileMean: SeverityCounts;
  draftsWithGenericError: number;
  unsupportedClaims: number;
  unsupportedMean: number;
  firstPersonRateMean: number;
  wordsMean: number;
  /** Drafts whose channel has a word norm in the profile, and how many of them went over it. */
  normed: number;
  overNorm: number;
  checks: { total: number; passed: number; rate: number | null; byType: Record<string, { total: number; passed: number }> };
}

const mean = (xs: readonly number[]) => (xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length);

export function aggregate(ms: readonly DraftMetrics[]): ConditionAggregate {
  const sum = (pick: (m: DraftMetrics) => SeverityCounts) => {
    const c = zero();
    for (const m of ms) for (const s of ["error", "warning", "info"] as const) c[s] += pick(m)[s];
    return c;
  };
  const per = (c: SeverityCounts): SeverityCounts => (ms.length === 0 ? zero() : { error: c.error / ms.length, warning: c.warning / ms.length, info: c.info / ms.length });
  const generic = sum((m) => m.generic);
  const withProfile = sum((m) => m.withProfile);
  const byType: Record<string, { total: number; passed: number }> = {};
  let total = 0;
  let passed = 0;
  for (const m of ms) {
    for (const c of m.checks) {
      const t = (byType[c.type] ??= { total: 0, passed: 0 });
      t.total++;
      total++;
      if (c.pass) {
        t.passed++;
        passed++;
      }
    }
  }
  return {
    drafts: ms.length,
    generic,
    genericMean: per(generic),
    withProfile,
    withProfileMean: per(withProfile),
    draftsWithGenericError: ms.filter((m) => m.generic.error > 0).length,
    unsupportedClaims: ms.reduce((a, m) => a + m.unsupportedClaims, 0),
    unsupportedMean: mean(ms.map((m) => m.unsupportedClaims)),
    firstPersonRateMean: mean(ms.map((m) => m.firstPersonRate)),
    wordsMean: mean(ms.map((m) => m.words)),
    normed: ms.filter((m) => m.channelNorm !== null).length,
    overNorm: ms.filter((m) => m.overNorm === true).length,
    checks: { total, passed, rate: total === 0 ? null : passed / total, byType },
  };
}

/**
 * Deterministic quality of the skill condition is "not worse" than plain when it has no more generic error-level tells
 * per draft, no more unsupported claims per draft, and a task-check pass rate at least as high.
 */
export function deterministicNotWorse(plain: ConditionAggregate, skill: ConditionAggregate): { ok: boolean; lines: string[] } {
  const rate = (a: ConditionAggregate) => a.checks.rate ?? 1;
  const items = [
    { name: "generic error tells per draft", ok: skill.genericMean.error <= plain.genericMean.error, s: skill.genericMean.error, p: plain.genericMean.error },
    { name: "unsupported claims per draft", ok: skill.unsupportedMean <= plain.unsupportedMean, s: skill.unsupportedMean, p: plain.unsupportedMean },
    { name: "task check pass rate", ok: rate(skill) >= rate(plain), s: rate(skill), p: rate(plain) },
  ];
  return { ok: items.every((i) => i.ok), lines: items.map((i) => `${i.name}: skill ${i.s.toFixed(3)} vs plain ${i.p.toFixed(3)} ${i.ok ? "(not worse)" : "(WORSE)"}`) };
}

/** Deterministic uplift: not worse on every measure, and strictly fewer generic error-level tells per draft. */
export function deterministicUplift(plain: ConditionAggregate, skill: ConditionAggregate): { ok: boolean; lines: string[] } {
  const nw = deterministicNotWorse(plain, skill);
  const better = skill.genericMean.error < plain.genericMean.error;
  return { ok: nw.ok && better, lines: [...nw.lines, `strictly fewer generic error tells per draft: ${better ? "yes" : "no"}`] };
}
