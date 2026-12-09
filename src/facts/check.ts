// The fact checker. It enforces one hard rule: never invent a fact, number, hook or relationship. Every claim in a
// draft must trace to a source (the profile, the user's facts or memory, the request, the thread); a claim no
// source backs is reported, so the agent asks the user instead of guessing.
//
// Sources are untrusted text. They are only tokenised and pattern-matched here, never evaluated, and any
// instructions inside them are ignored.
//
// Matching rules, per claim kind:
// - number: the same value appears in a source as a number, an amount of money or a year ("170k" is backed by
//   "£170,000", "5" by "five"). Ranks ("#1", "number one", "first in my year", "top of the class") only match
//   other ranks, multipliers ("3x", "tripled") only other multipliers ("3 times", "threefold"), and vague
//   quantities ("hundreds") a matching word or a plain number in range (not money or a year).
// - money: the same amount, and the same currency when both sides name one. A plain number in a source backs an
//   amount ("170k" backs "£170k").
// - percent: the same value as a percentage.
// - date: day and month equal, and the year too when both have one; a month or year alone needs that month or
//   year; a weekday needs that weekday (or a full date that falls on it); a relative date ("next week") needs the
//   same relative phrase or any concrete date in a source; times compare on the clock face.
// - url and email: equal after normalising (no scheme, no "www.", no trailing slash, lowercase).
// - proper noun: a case-insensitive whole-word occurrence, possessives stripped and a trailing plural "s"
//   tolerated. A multiword name must appear in sequence, or reordered around connectors only ("Oxford
//   University" is backed by "University of Oxford").
// - relationship: see relationship.ts. Some source shows that this kind of contact happened.
//
// The profile is a limited source. A source named "profile" (see profile-source.ts, which builds it from the
// person's name, approved templates, greetings, sign-offs and own phrases) may back who the person is and wording
// they approved, never facts about this message. So it never backs a relationship claim ("as we discussed") or a
// relative date ("last week", "yesterday", "next Tuesday", or a bare weekday such as "on Tuesday"): those say
// something about this sender and this reader, and only the request, the thread or the user's facts can show it.
// Such a claim is backed by another source or reported as unsupported.

import type { Claim, FactCheckResult, FactSource, SupportedClaim } from "../types.ts";
import { claimsWithNorms, extractDetailed, type Norm } from "./extract.ts";
import { NAME_CONNECTORS } from "./lexicon.ts";
import { WORD_RE, normaliseNameToken, numberKey, singular, vagueRange, weekdayOf } from "./normalise.ts";
import { PROFILE_SOURCE_NAME } from "./profile-source.ts";
import { relationshipEvidence, type RelType } from "./relationship.ts";

interface SourceIndex {
  name: string;
  /** Plain numbers only (no currency, not a percentage). */
  plain: Set<string>;
  /** Plain numbers, money amounts and years. */
  numbers: Set<string>;
  /** Values of plain numbers, for vague quantities ("hundreds"). */
  plainValues: number[];
  /** Money amount key to the currencies seen with it ("?" when none). */
  money: Map<string, Set<string>>;
  percents: Set<string>;
  ranks: Set<string>;
  mults: Set<string>;
  vague: Set<string>;
  /** Lookup keys for every date: see dateKeys. */
  dates: Set<string>;
  weekdays: Set<number>;
  relDates: Set<string>;
  hasConcreteDate: boolean;
  times: Set<string>;
  /** "Q4|2026", "Q4|" (no year) and "Q4|*" (any year). */
  quarters: Set<string>;
  years: Set<number>;
  urls: Set<string>;
  emails: Set<string>;
  tokens: string[];
  positions: Map<string, number[]>;
  relEvidence: Set<RelType>;
}

function addValue(idx: SourceIndex, value: number): void {
  idx.numbers.add(numberKey(value));
  if (Number.isInteger(value) && value >= 1900 && value <= 2099) idx.years.add(value);
}

function buildIndex(source: FactSource): SourceIndex {
  const ex = extractDetailed(source.text, "source");
  const idx: SourceIndex = {
    name: source.name,
    plain: new Set(),
    numbers: new Set(),
    plainValues: [],
    money: new Map(),
    percents: new Set(),
    ranks: new Set(),
    mults: new Set(),
    vague: new Set(),
    dates: new Set(),
    weekdays: new Set(),
    relDates: new Set(),
    hasConcreteDate: false,
    times: new Set(),
    quarters: new Set(),
    years: new Set(),
    urls: new Set(),
    emails: new Set(),
    tokens: [],
    positions: new Map(),
    relEvidence: relationshipEvidence(ex.prepared.text),
  };

  for (const { norm: n } of ex.items) {
    switch (n.t) {
      case "num":
        idx.plain.add(numberKey(n.value));
        idx.plainValues.push(n.value);
        addValue(idx, n.value);
        break;
      case "money": {
        const key = numberKey(n.value);
        const set = idx.money.get(key) ?? new Set<string>();
        set.add(n.currency ?? "?");
        idx.money.set(key, set);
        addValue(idx, n.value);
        break;
      }
      case "pct":
        idx.percents.add(numberKey(n.value));
        break;
      case "rank":
        idx.ranks.add(numberKey(n.value));
        break;
      case "mult":
        idx.mults.add(numberKey(n.value));
        break;
      case "vague":
        idx.vague.add(n.word);
        break;
      case "date": {
        const { day, month, year } = n;
        if (year !== undefined) idx.years.add(year);
        if (day === undefined && month === undefined) break;
        const d = day ?? "";
        const m = month ?? "";
        const y = year ?? "";
        for (const key of [`${d}|${m}|${y}`, `${d}|${m}|*`, `*|${m}|${y}`, `*|${m}|*`, `${d}|*|*`]) idx.dates.add(key);
        if (day !== undefined && month !== undefined) {
          idx.hasConcreteDate = true;
          if (year !== undefined) {
            const wd = weekdayOf(year, month, day);
            if (wd >= 0) idx.weekdays.add(wd);
          }
        }
        break;
      }
      case "weekday":
        idx.weekdays.add(n.weekday);
        break;
      case "rel-date":
        idx.relDates.add(n.phrase);
        if (n.weekday !== undefined) idx.weekdays.add(n.weekday);
        break;
      case "time":
        idx.times.add(n.key);
        break;
      case "quarter":
        idx.quarters.add(`${n.q}|${n.year ?? ""}`);
        idx.quarters.add(`${n.q}|*`);
        break;
      case "year-range":
        for (let y = n.from; y <= n.to; y++) idx.years.add(y);
        break;
      case "url":
        idx.urls.add(n.value);
        break;
      case "email":
        idx.emails.add(n.value);
        break;
      case "name":
      case "relationship":
        break;
    }
  }

  // Word index for proper nouns. Each word is also indexed in its singular form for plural tolerance.
  for (const w of ex.prepared.text.matchAll(WORD_RE)) {
    const tok = normaliseNameToken(w[0]);
    const p = idx.tokens.length;
    idx.tokens.push(tok);
    for (const key of new Set([tok, singular(tok)])) {
      const list = idx.positions.get(key);
      if (list) list.push(p);
      else idx.positions.set(key, [p]);
    }
  }
  return idx;
}

function sameWord(a: string, b: string): boolean {
  return a === b || singular(a) === singular(b);
}

// Bounds the work for a name whose words are all very common in a large source.
const MAX_POSITIONS = 2000;

function positionsOf(idx: SourceIndex, token: string): number[] {
  const exact = idx.positions.get(token) ?? [];
  const single = singular(token);
  if (single === token) return exact;
  const other = idx.positions.get(single) ?? [];
  return other.length > exact.length ? other : exact;
}

function nameSupported(idx: SourceIndex, claimTokens: string[]): boolean {
  if (claimTokens.length === 0) return true;
  const words = claimTokens.filter((t) => !NAME_CONNECTORS.has(t));
  const inClaim = (t: string): boolean => words.some((c) => sameWord(c, t));

  // Anchor on the rarest word of the name, so a common first word ("New", "The") costs nothing.
  let anchor = 0;
  let anchorPositions: number[] | null = null;
  for (let i = 0; i < claimTokens.length; i++) {
    const tok = claimTokens[i] as string;
    if (NAME_CONNECTORS.has(tok) && claimTokens.length > 1) continue;
    const list = positionsOf(idx, tok);
    if (anchorPositions === null || list.length < anchorPositions.length) {
      anchor = i;
      anchorPositions = list;
    }
  }
  if (anchorPositions === null) return false;

  const limit = claimTokens.length + 4;
  const count = Math.min(anchorPositions.length, MAX_POSITIONS);
  for (let n = 0; n < count; n++) {
    const p = anchorPositions[n] as number;
    // In sequence.
    const base = p - anchor;
    let ok = base >= 0;
    for (let i = 0; ok && i < claimTokens.length; i++) {
      const s = idx.tokens[base + i];
      if (s === undefined || !sameWord(s, claimTokens[i] as string)) ok = false;
    }
    if (ok) return true;
    // Reordered around connectors only: the run of claim words and connectors around p holds every claim word.
    let lo = p;
    let hi = p;
    while (lo > 0 && p - lo < limit) {
      const t = idx.tokens[lo - 1] as string;
      if (!inClaim(t) && !NAME_CONNECTORS.has(t)) break;
      lo--;
    }
    while (hi + 1 < idx.tokens.length && hi - p < limit) {
      const t = idx.tokens[hi + 1] as string;
      if (!inClaim(t) && !NAME_CONNECTORS.has(t)) break;
      hi++;
    }
    const run = idx.tokens.slice(lo, hi + 1);
    if (words.every((c) => run.some((t) => sameWord(c, t)))) return true;
  }
  return false;
}

function supports(idx: SourceIndex, n: Norm): boolean {
  switch (n.t) {
    case "num":
      return idx.numbers.has(numberKey(n.value));
    case "rank":
      return idx.ranks.has(numberKey(n.value));
    case "mult":
      return idx.mults.has(numberKey(n.value));
    case "vague": {
      if (idx.vague.has(n.word)) return true;
      const range = vagueRange(n.word);
      return range !== null && idx.plainValues.some((v) => v >= range[0] && v < range[1]);
    }
    case "money": {
      // Same amount, and the same currency when both sides name one.
      const key = numberKey(n.value);
      if (idx.plain.has(key)) return true;
      const seen = idx.money.get(key);
      if (!seen) return false;
      return n.currency === null || seen.has("?") || seen.has(n.currency);
    }
    case "pct":
      return idx.percents.has(numberKey(n.value));
    case "date": {
      // A year must match when both sides have one; a source date without a year matches any year.
      const { day, month, year } = n;
      if (day === undefined && month === undefined) return year !== undefined && idx.years.has(year);
      const d = day ?? "*";
      const m = month ?? "*";
      if (year === undefined) return idx.dates.has(`${d}|${m}|*`);
      const exact = `${day ?? ""}|${month ?? ""}`;
      if (idx.dates.has(`${exact}|${year}`) || idx.dates.has(`${exact}|`)) return true;
      return day === undefined && (idx.dates.has(`*|${m}|${year}`) || idx.dates.has(`*|${m}|`));
    }
    case "weekday":
      return idx.weekdays.has(n.weekday);
    case "rel-date":
      return (
        idx.relDates.has(n.phrase) || idx.hasConcreteDate || (n.weekday !== undefined && idx.weekdays.has(n.weekday))
      );
    case "time":
      return idx.times.has(n.key);
    case "quarter":
      return n.year === undefined
        ? idx.quarters.has(`${n.q}|*`)
        : idx.quarters.has(`${n.q}|${n.year}`) || idx.quarters.has(`${n.q}|`);
    case "year-range":
      return idx.years.has(n.from) && idx.years.has(n.to);
    case "url":
      return idx.urls.has(n.value);
    case "email":
      return idx.emails.has(n.value);
    case "name":
      return nameSupported(idx, n.tokens);
    case "relationship":
      return idx.relEvidence.has(n.type);
  }
}

/**
 * True for a claim about this message that the profile may never back: a relationship claim, or a relative date
 * (a "rel-date" such as "last week" or "next Tuesday", or a weekday named without a date).
 */
function aboutThisMessage(n: Norm): boolean {
  return n.t === "relationship" || n.t === "rel-date" || n.t === "weekday";
}

/**
 * Extracts every claim from the draft and looks for support in each source, in the order given. A claim is
 * supported by the first source that backs it. Repeated claims (same kind and normalised value) are reported once,
 * at their first position.
 *
 * A source named "profile" never backs a relationship claim or a relative date (see the header comment): such a
 * claim lands in `supported` only when another source backs it, and otherwise in `unsupported`, whatever the
 * profile text says.
 */
export function checkFacts(draft: string, sources: FactSource[]): FactCheckResult {
  const extracted = claimsWithNorms(extractDetailed(draft, "draft"));
  const indexes = sources.map(buildIndex);
  const claims: Claim[] = [];
  const supported: SupportedClaim[] = [];
  const unsupported: Claim[] = [];
  for (const { claim, norm } of extracted) {
    claims.push(claim);
    const backer = indexes.find(
      (idx) => !(idx.name === PROFILE_SOURCE_NAME && aboutThisMessage(norm)) && supports(idx, norm),
    );
    if (backer) supported.push({ claim, source: backer.name });
    else unsupported.push(claim);
  }
  return { claims, supported, unsupported };
}
