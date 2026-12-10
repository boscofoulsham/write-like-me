// What an offer promises: the object read after its verb ("I'll send you the signed contract" has the object "signed
// contract"), split into listed parts ("the deck and the cap table"), and whether a trusted source's offers back it.

import {
  AFTER_VERB,
  DETERMINERS,
  OBJECT_SKIP,
  OBJECT_STOP,
  PHRASAL_HEADS,
  UNNAMED,
} from "../lexicon/offer.ts";
import { singular } from "../normalise.ts";
import { SIMPLE, type VerbHit, type Word } from "./verbs.ts";

/** What an offer promises: its verb group and object (see OfferMatch in index.ts). */
export interface OfferObject {
  key: string;
  object: string[];
  /** Each listed part of the object as written ("the deck"), when known: for messages only, never for matching. */
  partTexts?: string[];
}

/** Separates the parts of a listed object: "the deck and the cap table" is ["deck", OBJECT_PART, "cap", "table"]. */
const OBJECT_PART = "|";

/** A content word folded for comparison: possessive dropped, plural "s" dropped. */
export function foldWord(w: string): string {
  return singular(w.replace(/'s$/, "").replace(/'$/, ""));
}

/** True when words[i] is a verb followed by its own object or particle ("send it back", "call you", "get back"). */
function startsClause(words: Word[], i: number): boolean {
  const w = words[i]?.w;
  const next = words[i + 1]?.w;
  if (w === undefined || next === undefined || !AFTER_VERB.has(next)) return false;
  return SIMPLE.has(w) || PHRASAL_HEADS.has(w);
}

export interface ObjectRead {
  object: string[];
  /** One [start, end) span per part of `object`, in the text (see OfferMatch.parts). */
  parts: [number, number][];
  /** The index of the verb that starts a new clause after the object ("and send it back"), or -1. */
  next: number;
}

/**
 * The object of the verb phrase in `hit`: up to 8 folded content words after the verb, or [] when unnamed. The parts
 * of a list ("and", "or", "plus", or a comma before "the", "a", "my" ...) are kept apart with OBJECT_PART, so each
 * part has to be backed on its own.
 */
export function objectOf(words: Word[], hit: VerbHit): string[] {
  return readObject(words, hit).object;
}

/** The object of the verb phrase in `hit` (see objectOf), with where each of its parts is written. */
export function readObject(words: Word[], hit: VerbHit): ObjectRead {
  const used = new Set(hit.used);
  const out: string[] = [];
  const parts: [number, number][] = [];
  // The word indices of the part being read: its first and last content word.
  let first = -1;
  let last = -1;
  const closePart = () => {
    if (first < 0) return;
    const before = words[first - 1];
    const from = before && first - 1 > hit.head && !used.has(first - 1) && DETERMINERS.has(before.w) ? before : (words[first] as Word);
    parts.push([from.s, (words[last] as Word).e]);
    first = -1;
    last = -1;
  };
  let unnamed = false;
  let next = -1;
  const content = () => out.filter((x) => x !== OBJECT_PART).length;
  for (let k = hit.head + 1; k < words.length && k <= hit.head + 20 && content() < 8; k++) {
    if (used.has(k)) continue;
    const w = (words[k] as Word).w;
    if (OBJECT_STOP.has(w)) break;
    // "the deck, the NDA and the cap table": a comma before a determiner starts a new part too (not "the deck on
    // Friday, Sam", where no determiner follows the comma).
    if ((words[k] as Word).comma && DETERMINERS.has(w) && out.length > 0 && out[out.length - 1] !== OBJECT_PART) {
      out.push(OBJECT_PART);
      closePart();
    }
    // "I'll sign the NDA and send it back": a new verb with its own object starts a new clause, not another part.
    if ((w === "and" || w === "or") && startsClause(words, k + 1)) {
      next = k + 1;
      break;
    }
    if ((w === "and" || w === "or" || w === "plus") && (out.length > 0 || unnamed)) {
      if (out.length > 0 && out[out.length - 1] !== OBJECT_PART) {
        out.push(OBJECT_PART);
        closePart();
      }
      continue;
    }
    // "the numbers that came in", "anything else that would help": a relative clause, not more of the object.
    if (w === "that" && (out.length > 0 || unnamed)) break;
    if (UNNAMED.has(w)) {
      unnamed = true;
      continue;
    }
    if (OBJECT_SKIP.has(w) || w.length < 2) continue;
    const folded = foldWord(w);
    if (out.includes(folded)) continue;
    out.push(folded);
    if (first < 0) first = k;
    last = k;
  }
  if (out[out.length - 1] === OBJECT_PART) out.pop();
  closePart();
  return { object: out, parts, next };
}

/** The parts of an object: one list of content words per listed item. */
function objectParts(object: readonly string[]): string[][] {
  const parts: string[][] = [[]];
  for (const w of object) {
    if (w === OBJECT_PART) parts.push([]);
    else (parts[parts.length - 1] as string[]).push(w);
  }
  return parts.filter((p) => p.length > 0);
}

/**
 * The offers of a source, indexed for backing: each verb group to every content word of its objects ("" stands for
 * the group itself, so a group with only unnamed objects is still present).
 */
export type OfferIndex = ReadonlyMap<string, ReadonlySet<string>>;

/** Indexes source offers by verb group (see OfferIndex), so backing a draft offer costs the same however many there are. */
export function indexOffers(sources: readonly OfferObject[]): OfferIndex {
  const out = new Map<string, Set<string>>();
  for (const s of sources) {
    const words = out.get(s.key) ?? new Set<string>();
    for (const w of s.object) if (w !== OBJECT_PART) words.add(w);
    out.set(s.key, words);
  }
  return out;
}

/**
 * True when `sources` (offers found in trusted sources) back the draft offer: the same verb group, and an unnamed
 * draft object, or a named one where every listed part ("the deck and the cap table": "deck", then "cap table") has
 * a word in common with the object of a source offer of that group.
 */
export function offerBacked(offer: OfferObject, sources: readonly OfferObject[] | OfferIndex): boolean {
  const index = sources instanceof Map ? (sources as OfferIndex) : indexOffers(sources as readonly OfferObject[]);
  return index.has(offer.key) && unbackedParts(offer, index).length === 0;
}

/**
 * The indices of the listed parts of a draft offer's object that no source offer of the same verb group backs (see
 * offerBacked): [] when the offer is backed or its object is unnamed, every part when no source offer has the group.
 */
export function unbackedParts(offer: OfferObject, sources: readonly OfferObject[] | OfferIndex): number[] {
  const index = sources instanceof Map ? (sources as OfferIndex) : indexOffers(sources as readonly OfferObject[]);
  const words = index.get(offer.key);
  const out: number[] = [];
  objectParts(offer.object).forEach((part, i) => {
    if (!words || !part.some((w) => words.has(w))) out.push(i);
  });
  return out;
}
