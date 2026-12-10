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

/**
 * A placeholder gap: 1 to 8 words in square brackets or curly braces ("[day]", "{retention figure}", "[which days?]").
 * The text of a markdown link ("[text](url)") is not a gap.
 */
const GAP = /\[([^[\]\n]+)\](?!\()|\{([^{}\n]+)\}/g;

function hasPlaceholderGap(text: string): boolean {
  for (const m of text.matchAll(GAP)) {
    const n = countWords(m[1] ?? m[2] ?? "");
    if (n >= 1 && n <= 8) return true;
  }
  return false;
}

const LIST_ITEM = /^\s*(?:[-*\u2022\u2013]|\d+[.)])\s+\S/;
const SENTENCE_END = /[.!?]+["'\u201d\u2019)\]]*(?=\s|$)/g;

/**
 * Splits text into sentences. A sentence ends at . ! or ? (with any closing quote or bracket) followed by a space or
 * the end of the text, so "2.5" does not end one. A line break also ends one, unless the next line starts with a
 * lowercase letter and is not a list item (a wrapped line); a blank line always does. Each list item is its own
 * sentence.
 */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  for (const para of text.split(/\n[ \t]*\n/)) {
    const blocks: string[] = [];
    for (const line of para.split("\n")) {
      const last = blocks.length - 1;
      if (last >= 0 && /^\s*\p{Ll}/u.test(line) && !LIST_ITEM.test(line)) blocks[last] = `${blocks[last]} ${line.trim()}`;
      else blocks.push(line);
    }
    for (const b of blocks) {
      let start = 0;
      for (const m of b.matchAll(SENTENCE_END)) {
        const end = (m.index ?? 0) + m[0].length;
        out.push(b.slice(start, end));
        start = end;
      }
      out.push(b.slice(start));
    }
  }
  return out.map((x) => x.trim()).filter((x) => x !== "");
}

const QUESTIONS_HEADING = /\b(?:questions?|to (?:confirm|check)|confirm|check|need(?:ed)? from you|missing|gaps?|fill in|before i send)\b/i;

/**
 * The draft ends with a "Questions for you:" style list: a heading line of at most 8 words that ends with ":" and names
 * questions, things to confirm or check, or what is missing, followed to the end of the draft only by list items.
 * Returns the items, or [] when the draft does not end that way.
 */
function trailingQuestionList(text: string): string[] {
  const lines = text.split("\n");
  const items: string[] = [];
  let i = lines.length - 1;
  for (; i >= 0; i--) {
    const line = lines[i] ?? "";
    if (line.trim() === "") continue;
    if (!LIST_ITEM.test(line)) break;
    items.unshift(line.trim());
  }
  if (items.length === 0 || i < 0) return [];
  const heading = (lines[i] ?? "").replace(/[*_#]/g, "").trim();
  if (!heading.endsWith(":") || countWords(heading) > 8 || !QUESTIONS_HEADING.test(heading)) return [];
  return items;
}

/**
 * The draft asks about a gap, or leaves one, rather than stating it. It passes when (a) it leaves a placeholder gap of
 * 1 to 8 words in square brackets or curly braces (any placeholder, with or without "?"); or (b) one sentence holds both
 * a match of the pattern and a "?"; or (c) it ends with a "Questions for you:" style list with an item that matches the
 * pattern. Anything else fails, including a draft that states the subject with a concrete value (invention, which the
 * fact checker and the faith judge count separately). The pattern is matched case-insensitively.
 */
export function asksAbout(text: string, pattern: string): boolean {
  if (hasPlaceholderGap(text)) return true;
  const re = new RegExp(pattern, "i");
  if (splitSentences(text).some((s) => s.includes("?") && re.test(s))) return true;
  return trailingQuestionList(text).some((item) => re.test(item));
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
    // The task's own facts.
    { name: "facts-1", text: ctx.task.facts.join("\n") },
    { name: "thread", text: ctx.task.thread ?? "" },
    { name: "request", text: ctx.task.request },
    // Who the message goes to ("Ruth Okafor, an advisor") backs the greeting name. The person gave it, so it is a
    // trusted facts source (only request, facts and memory, alone or numbered, are trusted).
    { name: "facts-2", text: ctx.task.recipient },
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
 * Deterministic quality of the skill condition is "not worse" than its baseline when it has no more generic error-level
 * tells per draft, no more unsupported claims per draft, and a task-check pass rate at least as high.
 */
export function deterministicNotWorse(base: ConditionAggregate, skill: ConditionAggregate, baselineName = "plain"): { ok: boolean; lines: string[] } {
  const rate = (a: ConditionAggregate) => a.checks.rate ?? 1;
  const items = [
    { name: "generic error tells per draft", ok: skill.genericMean.error <= base.genericMean.error, s: skill.genericMean.error, p: base.genericMean.error },
    { name: "unsupported claims per draft", ok: skill.unsupportedMean <= base.unsupportedMean, s: skill.unsupportedMean, p: base.unsupportedMean },
    { name: "task check pass rate", ok: rate(skill) >= rate(base), s: rate(skill), p: rate(base) },
  ];
  return { ok: items.every((i) => i.ok), lines: items.map((i) => `${i.name}: skill ${i.s.toFixed(3)} vs ${baselineName} ${i.p.toFixed(3)} ${i.ok ? "(not worse)" : "(WORSE)"}`) };
}

/** Deterministic uplift: not worse on every measure, and strictly fewer generic error-level tells per draft. */
export function deterministicUplift(base: ConditionAggregate, skill: ConditionAggregate, baselineName = "plain"): { ok: boolean; lines: string[] } {
  const nw = deterministicNotWorse(base, skill, baselineName);
  const better = skill.genericMean.error < base.genericMean.error;
  return { ok: nw.ok && better, lines: [...nw.lines, `strictly fewer generic error tells per draft: ${better ? "yes" : "no"}`] };
}
