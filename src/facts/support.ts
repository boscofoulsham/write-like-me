// Source indexes for the fact checker: what each source holds and whether it backs a claim. check.ts (checkFacts)
// and request-only.ts (requestOnlyClaims) build on it; the matching rules are documented in check.ts.
import type { FactSource } from "../types.ts";
import { commitmentKeys } from "./commitment.ts";
import type { CommitmentKey } from "./lexicon/commitment.ts";
import { extractDetailed, type Norm } from "./extract/index.ts";
import { NAME_CONNECTORS } from "./lexicon/words.ts";
import { WORD_RE, normaliseNameToken, numberKey, phraseReadings, singular, vagueRange, weekdayOf, type Prepared } from "./normalise.ts";
import { indexOffers, offerBacked, sourceOffers, type OfferIndex, type OfferObject } from "./offer/index.ts";
import { PROFILE_SOURCE_NAME } from "./profile-source.ts";
import { relationshipEvidence, type RelType } from "./relationship.ts";
import { isRequestSource, isTrustedSource, splitPasted, splitStated, UNSTATED_SUFFIX } from "./sources.ts";

export interface SourceIndex {
  name: string;
  /** The person's own source (request, facts, memory, profile), not a thread or a pasted message. */
  trusted: boolean;
  /** The request's own words. */
  request: boolean;
  /** The profile, with its limits (profileMayNotBack). */
  profile: boolean;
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
  /** Offers in this source (verb group and object). Filled for the request, facts and memory only. */
  offers: OfferObject[];
  /** The same offers indexed by verb group (indexOffers in offer/objects.ts). */
  offerIndex: OfferIndex;
}

/**
 * The distinct readings of a prepared source: as written, flat (wrapped lines joined), with markup folded, and with
 * tags inside a word joined (phraseReadings in normalise.ts).
 */
function readingsOf(p: Prepared): string[] {
  return phraseReadings(p);
}

/** The offers a trusted source holds, read on every reading (readingsOf). */
function sourceOffersAll(p: Prepared): OfferObject[] {
  const out: OfferObject[] = [];
  for (const t of readingsOf(p)) for (const o of sourceOffers(t)) out.push(o);
  return out;
}

function addValue(idx: SourceIndex, value: number): void {
  idx.numbers.add(numberKey(value));
  if (Number.isInteger(value) && value >= 1900 && value <= 2099) idx.years.add(value);
}

export interface SourceSpec {
  source: FactSource;
  trusted: boolean;
  /** The request's own words: the only text that backs a payment or agreement phrase. */
  request: boolean;
  /**
   * The lines of a facts or memory file the person did not state ([inferred], [observed], inside an HTML comment;
   * see splitStated): untrusted like a thread, but not a message, so it asks nothing of the reply.
   */
  unstated?: boolean;
}

function buildIndex({ source, trusted, request }: SourceSpec): SourceIndex {
  const ex = extractDetailed(source.text, "source");
  const profile = source.name.trim().toLowerCase() === PROFILE_SOURCE_NAME;
  const own = trusted && !profile;
  const idx: SourceIndex = {
    name: source.name,
    trusted,
    request,
    profile,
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
    // Phrases are read on the text as written, on its flat reading (a phrase hard-wrapped over lines) and on its
    // markup reading ("as **agreed**", "I&#39;ll pay"; see Prepared in normalise.ts).
    relEvidence: new Set(readingsOf(ex.prepared).flatMap((t) => [...relationshipEvidence(t)])),
    idents: new Set(),
    phones: new Set(),
    commitments: request ? new Set(readingsOf(ex.prepared).flatMap((t) => [...commitmentKeys(t)])) : new Set(),
    offers: own ? sourceOffersAll(ex.prepared) : [],
    offerIndex: new Map(),
  };
  idx.offerIndex = indexOffers(idx.offers);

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
      case "lookalike":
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
      return offerBacked(n, idx.offerIndex);
    case "lookalike":
      // Nobody types a word with letters from another alphabet in it: retype it, whatever the sources say.
      return false;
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
 * The sources as the checker sees them, in the order given: each with its trust, a request split into the person's
 * own words and, right after it, any message pasted into it (untrusted), and a facts or memory file with commonplace
 * provenance tags split into its [stated] lines and, right after them, the rest (untrusted; see splitStated).
 */
export function sourceSpecs(sources: FactSource[]): SourceSpec[] {
  const out: SourceSpec[] = [];
  for (const source of sources) {
    const trusted = isTrustedSource(source.name);
    if (trusted && !isRequestSource(source.name) && source.name.trim().toLowerCase() !== PROFILE_SOURCE_NAME) {
      const split = splitStated(source.text);
      if (!split) {
        out.push({ source, trusted, request: false });
        continue;
      }
      out.push({ source: { name: source.name, text: split.stated }, trusted: true, request: false });
      if (split.unstated.trim() !== "") {
        out.push({ source: { name: `${source.name}${UNSTATED_SUFFIX}`, text: split.unstated }, trusted: false, request: false, unstated: true });
      }
      continue;
    }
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

/** Every source as the checker sees it (see sourceSpecs), indexed. */
export function indexSources(sources: FactSource[]): SourceIndex[] {
  return sourceSpecs(sources).map(buildIndex);
}

/** True when the source backs the claim; the profile never backs what profileMayNotBack names. */
export function backs(idx: SourceIndex, norm: Norm, claimText: string): boolean {
  return !(idx.profile && profileMayNotBack(norm, claimText)) && supports(idx, norm);
}

/**
 * An account-like number: 6 or more digits written without thousands separators or decimals ("41558812"; full-width
 * digits count).
 */
export function accountLike(text: string): boolean {
  const t = text.normalize("NFKC");
  return /^[\d \t-]+$/.test(t) && (t.match(/\d/g)?.length ?? 0) >= 6;
}
