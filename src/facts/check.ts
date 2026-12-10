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
//   year; a day of the month alone ("Tuesday 15th", "the 15th works") needs a source date on that day of the month;
//   a weekday needs that weekday (or a full date that falls on it); a relative date ("tomorrow", "next week", "this
//   Friday") needs the same relative phrase in a source (case folded, "this Friday" and "next Friday" kept apart): a
//   concrete date never backs one; times compare on the clock face.
// - phone number: the same digits (an international "+44" form equals the same number written from "0").
// - url and email: equal after normalising (no scheme, no "www.", no trailing slash, lowercase).
// - proper noun: a case-insensitive whole-word occurrence, possessives stripped and a trailing plural "s"
//   tolerated. A multiword name must appear in sequence, or reordered around connectors only ("Oxford
//   University" is backed by "University of Oxford").
// - relationship: see relationship.ts. Some source shows that this kind of contact happened.
// - commitment: a payment or agreement phrase ("as agreed", "I'll pay", "sort code"; see commitment.ts) is backed by
//   the same phrase in the request only. An offer or promise ("I'll send it over", "happy to go through it"; see
//   offer.ts) is backed by an offer with the same verb group in the request, the facts or memory.
//
// The profile is a limited source. A source named "profile" (see profile-source.ts, which builds it from the
// person's name, approved templates, greetings, sign-offs and own phrases) may back who the person is and wording
// they approved, never facts about this message. So it never backs a relationship claim ("as we discussed") or a
// relative date ("last week", "yesterday", "next Tuesday", or a bare weekday such as "on Tuesday"): those say
// something about this sender and this reader, and only the request, the thread or the user's facts can show it.
// Nor does it back a link, an email address, a phone number, an amount of money, a sort code or an account-like
// number, or a commitment, even when a template holds one: a profile can never add a link or a payment detail.
// Such a claim is backed by another source or reported as unsupported.
//
// Only the person's own sources are trusted: request, facts, memory and the profile (see sources.ts). Any other
// source ("thread", "email", "reply", ...) is written by someone else, and a scam thread says exactly what it
// wants the reply to agree to ("As agreed, pay £4,850 to our new account, sort code 20-45-77"). So is a message
// pasted into the request (quoted lines, an "On ... wrote:" line, a "From:" header block, "reply to this:"), which
// is split off as an untrusted source named "<request> (pasted message)". A claim only untrusted sources back is
// still supported (a reply may quote the sender's meeting date), but it is also listed in `threadOnly`, and
// riskyThreadOnly picks out the ones to confirm with the person before sending. Commitments (see above) are never
// backed by an untrusted source.

import type { Claim, ClaimKind, FactCheckResult, FactSource, SupportedClaim } from "../types.ts";
import { commitmentKeys, type CommitmentKey } from "./commitment.ts";
import { claimsWithNorms, extractDetailed, type Norm } from "./extract.ts";
import { NAME_CONNECTORS } from "./lexicon.ts";
import { WORD_RE, normaliseNameToken, numberKey, originalSlice, singular, vagueRange, weekdayOf } from "./normalise.ts";
import { offerKeys } from "./offer.ts";
import { PROFILE_SOURCE_NAME } from "./profile-source.ts";
import { relationshipEvidence, type RelType } from "./relationship.ts";
import { isRequestSource, isTrustedSource, splitPasted } from "./sources.ts";

export { isTrustedSource, pastedMessageWarning, splitPasted } from "./sources.ts";

interface SourceIndex {
  name: string;
  /** The person's own source (request, facts, memory, profile), not a thread or a pasted message. */
  trusted: boolean;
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
  times: Set<string>;
  /** "Q4|2026", "Q4|" (no year) and "Q4|*" (any year). */
  quarters: Set<string>;
  years: Set<number>;
  urls: Set<string>;
  emails: Set<string>;
  tokens: string[];
  positions: Map<string, number[]>;
  relEvidence: Set<RelType>;
  /** Sort codes, as digits. */
  idents: Set<string>;
  phones: Set<string>;
  /** Commitment phrases in this source. Filled for the request only: no other source backs one. */
  commitments: Set<CommitmentKey>;
  /** Offer verb groups in this source. Filled for the request, facts and memory only. */
  offers: Set<string>;
}

/** The name of the source that holds the user's own request: the only source that backs a commitment phrase. */
export const REQUEST_SOURCE_NAME = "request";
/** The name of the source that holds the message being replied to. */
export const THREAD_SOURCE_NAME = "thread";

/**
 * True for a source named as the message being replied to: "thread", in any case, alone or followed by a separator
 * or a number ("thread-2", "thread_1", "thread.prev", "thread2"). The checker itself goes by isTrustedSource: every
 * untrusted source, whatever its name, is treated like the thread.
 */
export function isThreadSource(name: string): boolean {
  return /^thread(?:$|[-_.:]|\d)/i.test(name.trim());
}

function addValue(idx: SourceIndex, value: number): void {
  idx.numbers.add(numberKey(value));
  if (Number.isInteger(value) && value >= 1900 && value <= 2099) idx.years.add(value);
}

interface SourceSpec {
  source: FactSource;
  trusted: boolean;
  /** The request's own words: the only text that backs a payment or agreement phrase. */
  request: boolean;
}

function buildIndex({ source, trusted, request }: SourceSpec): SourceIndex {
  const ex = extractDetailed(source.text, "source");
  const own = trusted && source.name.trim().toLowerCase() !== PROFILE_SOURCE_NAME;
  const idx: SourceIndex = {
    name: source.name,
    trusted,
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
    times: new Set(),
    quarters: new Set(),
    years: new Set(),
    urls: new Set(),
    emails: new Set(),
    tokens: [],
    positions: new Map(),
    relEvidence: relationshipEvidence(ex.prepared.text),
    idents: new Set(),
    phones: new Set(),
    commitments: request ? commitmentKeys(ex.prepared.text) : new Set(),
    offers: own ? offerKeys(ex.prepared.text) : new Set(),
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
        if (day !== undefined && month !== undefined && year !== undefined) {
          const wd = weekdayOf(year, month, day);
          if (wd >= 0) idx.weekdays.add(wd);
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
      case "ident":
        idx.idents.add(n.value);
        break;
      case "phone":
        idx.phones.add(n.value);
        break;
      case "name":
      case "relationship":
      case "commitment":
      case "offer":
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
      // Only the same relative phrase: "3 March" says nothing about what "tomorrow" is.
      return idx.relDates.has(n.phrase);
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
    case "ident":
      return idx.idents.has(n.value);
    case "phone":
      return idx.phones.has(n.value);
    case "commitment":
      // Filled for the request only (see buildIndex).
      return idx.commitments.has(n.key);
    case "offer":
      // Filled for the request, facts and memory only (see buildIndex).
      return idx.offers.has(n.key);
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
 * True for a claim the profile may never back: one about this message, a link, an email address, a phone number, an
 * amount of money, a sort code, an account-like number or a commitment. A profile can never add a link or a payment
 * detail, even when a template holds one.
 */
function profileMayNotBack(n: Norm, claimText: string): boolean {
  switch (n.t) {
    case "url":
    case "email":
    case "phone":
    case "money":
    case "ident":
    case "commitment":
    case "offer":
      return true;
    case "num":
      return accountLike(claimText);
    default:
      return aboutThisMessage(n);
  }
}

/**
 * The sources as the checker sees them, in the order given: each with its trust, and a request split into the
 * person's own words and, right after it, any message pasted into it (untrusted).
 */
function sourceSpecs(sources: FactSource[]): SourceSpec[] {
  const out: SourceSpec[] = [];
  for (const source of sources) {
    const trusted = isTrustedSource(source.name);
    if (!trusted || !isRequestSource(source.name)) {
      out.push({ source, trusted, request: false });
      continue;
    }
    const { own, pasted } = splitPasted(source.text);
    out.push({ source: { name: source.name, text: own }, trusted: true, request: true });
    if (pasted.trim() !== "") {
      out.push({ source: { name: `${source.name} (pasted message)`, text: pasted }, trusted: false, request: false });
    }
  }
  return out;
}

/**
 * Extracts every claim from the draft and looks for support in each source, in the order given. A claim is
 * supported by the first source that backs it. Repeated claims (same kind and normalised value) are reported once,
 * at their first position.
 *
 * A source named "profile" never backs a relationship claim, a relative date, a link, an email address, a phone
 * number, money, an account-like number or a commitment (see the header comment): such a claim lands in `supported`
 * only when another source backs it, and otherwise in `unsupported`, whatever the profile text says. A payment or
 * agreement phrase is backed by the request alone, an offer by the request, facts or memory.
 *
 * A supported claim that no trusted source backs (whichever source was first) is also listed in `threadOnly`, with
 * the name of the untrusted source that backs it. Use riskyThreadOnly to pick the ones to confirm before sending.
 */
export function checkFacts(draft: string, sources: FactSource[]): FactCheckResult {
  const extracted = claimsWithNorms(extractDetailed(draft, "draft"));
  const indexes = sourceSpecs(sources).map(buildIndex);
  const trustedIdx = indexes.filter((idx) => idx.trusted);
  const claims: Claim[] = [];
  const supported: SupportedClaim[] = [];
  const unsupported: Claim[] = [];
  const threadOnly: SupportedClaim[] = [];
  const backs = (idx: SourceIndex, norm: Norm, text: string): boolean =>
    !(idx.name === PROFILE_SOURCE_NAME && profileMayNotBack(norm, text)) && supports(idx, norm);
  for (const { claim, norm } of extracted) {
    claims.push(claim);
    const backer = indexes.find((idx) => backs(idx, norm, claim.text));
    if (!backer) {
      unsupported.push(claim);
      continue;
    }
    supported.push({ claim, source: backer.name });
    if (backer.trusted) continue;
    if (trustedIdx.some((idx) => backs(idx, norm, claim.text))) continue;
    threadOnly.push({ claim, source: backer.name });
  }
  return { claims, supported, unsupported, threadOnly };
}

// ---------------------------------------------------------------------------------------------------------------
// Thread-only claims
// ---------------------------------------------------------------------------------------------------------------

/** Kinds that are risky whenever only the thread backs them. */
const RISKY_KINDS: ReadonlySet<ClaimKind> = new Set<ClaimKind>([
  "relationship",
  "commitment",
  "money",
  "number",
  "date",
  "url",
  "email",
]);

const LIST_ITEM = /^\s*(?:[-*\u2022\u2013]|\d+[.)])\s+\S/;
const SENTENCE_END = /[.!?]+["'\u201d\u2019)\]]*(?=\s|$)/g;

/**
 * Sentence spans [start, end) in the text. A sentence ends at . ! or ? (with any closing quote or bracket) followed by
 * a space or the end of the text. A line break also ends one unless the next line starts with a lowercase letter and
 * is not a list item (a wrapped line); a blank line always does.
 */
export function sentenceSpans(text: string): [number, number][] {
  const out: [number, number][] = [];
  // Blocks of lines that belong together, as [start, end) offsets.
  const blocks: [number, number][] = [];
  let pos = 0;
  let prevBlank = true;
  for (const line of text.split("\n")) {
    const start = pos;
    const end = pos + line.length;
    pos = end + 1;
    if (line.trim() === "") {
      prevBlank = true;
      continue;
    }
    const last = blocks[blocks.length - 1];
    if (last && !prevBlank && /^\s*\p{Ll}/u.test(line) && !LIST_ITEM.test(line)) last[1] = end;
    else blocks.push([start, end]);
    prevBlank = false;
  }
  for (const [bs, be] of blocks) {
    const block = text.slice(bs, be);
    let start = 0;
    SENTENCE_END.lastIndex = 0;
    for (const m of block.matchAll(SENTENCE_END)) {
      const end = m.index + m[0].length;
      out.push([bs + start, bs + end]);
      start = end;
    }
    if (start < block.length) out.push([bs + start, be]);
  }
  return out;
}

/** An account-like number: 6 or more digits written without thousands separators or decimals ("41558812"). */
function accountLike(text: string): boolean {
  return /^[\d \t-]+$/.test(text) && (text.match(/\d/g)?.length ?? 0) >= 6;
}

/**
 * The thread-only claims to confirm with the person before the draft is sent, in draft order.
 *
 * Rule: a thread-only claim of kind relationship, commitment, money, number (phone numbers too), date, url or email is
 * always risky; these are what a reply agrees to (who, how much, which account, by when, where). (A commitment is
 * never thread-only today, since only trusted sources back one; it is listed in case that changes.) A thread-only
 * percent is not. A thread-only
 * proper noun is usually just the sender's own name or company ("Hi Lena", "Northwind") and is risky only when its
 * sentence in the draft also holds an amount of money, an account-like number (a sort code, or 6 or more digits
 * written without separators), a phone number, a link or email address, a commitment phrase (commitment.ts) or an "as agreed" /
 * "as discussed" style phrase ("as we agreed"): "pay Northwind Payments Ltd at the new account 41558812".
 *
 * `draft` must be the text checkFacts was given: claim offsets point into it.
 */
export function riskyThreadOnly(result: FactCheckResult, draft: string): SupportedClaim[] {
  const spans = sentenceSpans(draft);
  const sentenceOf = (offset: number): number => {
    let lo = 0;
    let hi = spans.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((spans[mid] as [number, number])[0] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  // Sentences holding money, an account-like number, a link, a commitment or an "as agreed" style phrase.
  const marks = new Set<number>();
  if (result.threadOnly.some((s) => s.claim.kind === "proper-noun")) {
    const ex = extractDetailed(draft, "draft");
    for (const d of ex.items) {
      const n = d.norm;
      const context =
        d.kind === "money" ||
        d.kind === "url" ||
        d.kind === "email" ||
        n.t === "ident" ||
        n.t === "phone" ||
        n.t === "commitment" ||
        (n.t === "relationship" && /^as\b/.test(n.phrase)) ||
        (n.t === "num" && accountLike(originalSlice(ex.prepared, d.start, d.end)));
      if (context) marks.add(sentenceOf(ex.prepared.map[d.start] ?? 0));
    }
  }
  return result.threadOnly.filter((s) =>
    s.claim.kind === "proper-noun" ? marks.has(sentenceOf(s.claim.index)) : RISKY_KINDS.has(s.claim.kind),
  );
}

/** The line to show for a risky thread-only claim, without the file and line prefix. */
export function threadOnlyMessage(claim: Claim): string {
  return `${claim.kind} "${claim.text}" comes only from the message being replied to: confirm with the person before agreeing to it.`;
}
