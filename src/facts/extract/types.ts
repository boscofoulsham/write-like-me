// The shapes of extracted claims: a claim's normalised value (Norm), its span (Detailed), the extraction mode and
// result, and the key two claims share when they say the same thing (normKey).

import type { ClaimKind } from "../../types.ts";
import type { CommitmentKey } from "../lexicon/commitment.ts";
import { numberKey, type Prepared } from "../normalise.ts";
import type { RelType } from "../relationship.ts";

/** The normalised value of a claim, used both to compare claims with sources and to deduplicate them. */
export type Norm =
  | { t: "num"; value: number }
  | { t: "rank"; value: number }
  | { t: "mult"; value: number }
  | { t: "vague"; word: string }
  | { t: "money"; value: number; currency: string | null }
  | { t: "pct"; value: number }
  | { t: "date"; day?: number; month?: number; year?: number }
  | { t: "weekday"; weekday: number }
  | { t: "rel-date"; phrase: string; weekday?: number }
  | { t: "time"; key: string }
  | { t: "quarter"; q: string; year?: number }
  | { t: "year-range"; from: number; to: number }
  | { t: "url"; value: string }
  | { t: "email"; value: string }
  | { t: "name"; tokens: string[] }
  | { t: "relationship"; type: RelType; phrase: string }
  // A bank sort code ("20-45-77") or an IBAN, kept whole so it is one claim; value is its digits (a sort code) or
  // its letters and digits without spaces (an IBAN).
  | { t: "ident"; value: string }
  // A phone number, kept whole so it is one claim; value is its digits, a UK "+44" folded to "0".
  | { t: "phone"; value: string }
  // A commitment phrase ("as agreed", "I'll pay"): see commitment.ts.
  | { t: "commitment"; key: CommitmentKey }
  // An offer or promise to do something later ("I'll send it over", "happy to go through it"): see offer/index.ts. key is
  // the verb group, object the content words after the verb ([] for "it" or nothing). partTexts and partIndexes
  // say where each listed part of the object is written in the original text ("the cap table"), for messages only.
  | { t: "offer"; key: string; object: string[]; partTexts?: string[]; partIndexes?: number[] }
  // A word written with lookalike letters from another alphabet ("pаy" with a Cyrillic "а"): see confusables.ts.
  // word is the word as folded to Latin. No source ever backs one.
  | { t: "lookalike"; word: string };

/** A claim with its span in the prepared text and its normalised value. */
export interface Detailed {
  kind: ClaimKind;
  start: number;
  end: number;
  norm: Norm;
}

/**
 * draft: the text being checked; small number words ("five") and pronoun "one" are not claims.
 * source: text that may back claims; every number is collected, and names and relationships are left to the
 * checker's own indexes.
 */
export type Mode = "draft" | "source";

export interface Extraction {
  prepared: Prepared;
  items: Detailed[];
}

export function normKey(n: Norm): string {
  switch (n.t) {
    case "num":
    case "rank":
    case "mult":
    case "pct":
      return `${n.t}:${numberKey(n.value)}`;
    case "vague":
      return `vague:${n.word}`;
    case "money":
      return `money:${numberKey(n.value)}:${n.currency ?? "?"}`;
    case "date":
      return `date:d${n.day ?? ""}m${n.month ?? ""}y${n.year ?? ""}`;
    case "weekday":
      return `weekday:${n.weekday}`;
    case "rel-date":
      return `rel:${n.phrase}`;
    case "time":
      return `time:${n.key}`;
    case "quarter":
      return `quarter:${n.q}:${n.year ?? ""}`;
    case "year-range":
      return `years:${n.from}-${n.to}`;
    case "url":
      return `url:${n.value}`;
    case "email":
      return `email:${n.value}`;
    case "name":
      return `name:${n.tokens.join(" ")}`;
    case "relationship":
      return `relationship:${n.type}:${n.phrase}`;
    case "ident":
      return `ident:${n.value}`;
    case "phone":
      return `phone:${n.value}`;
    case "commitment":
      return `commitment:${n.key}`;
    case "offer":
      return `offer:${n.key}:${n.object.join(" ")}`;
    case "lookalike":
      return `lookalike:${n.word}`;
  }
}
