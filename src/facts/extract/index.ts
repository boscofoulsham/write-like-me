// Claim extraction: pulls every checkable claim out of a piece of text. This file runs the extractors in order and
// turns their spans into claims. Each kind of claim has its own file here: links.ts and refang.ts (links, addresses,
// handles), accounts.ts (wallets, IBANs, sort codes, reference codes, phone numbers), money.ts (money, percentages),
// dates.ts, numbers.ts (ranks, multipliers, figures), names.ts (proper nouns), phrases.ts (payment and approval
// phrases, offers) and relationships.ts; types.ts, state.ts and blocks.ts hold what they share.
//
// The text is first prepared (curly quotes, non-breaking spaces and en dashes folded, format characters and
// variation selectors dropped, lookalike letters folded; see normalise.ts). Extractors then run in a fixed priority
// order and each one marks the characters it claims, so a later extractor never re-reads them: placeholders and
// idioms, greeting names, links and emails (found anywhere, also inside markup and on the reading with character
// references decoded; a host on any top-level domain when a path follows it, see links.ts), crypto wallet
// addresses, money, percentages, phone numbers, dates, reference codes ("PAYREF-77812"), numbers, commitment phrases
// and offers, proper nouns. Relationship phrases run last and may overlap the others ("Max suggested I reach out" is
// both a name and a relationship claim). Phrases are read on the text as written, on its flat reading and on its
// markup reading (see phraseUnion in phrases.ts).
// In a draft, every word prepare folded from lookalike letters ("pаy" with a Cyrillic "а") is also a claim of kind
// "lookalike" that no source backs: a person does not type one, so it is reported.
//
// Every regex here is anchored on a fixed character class or word, uses bounded or unambiguous quantifiers and
// only fixed-width look-behinds, so extraction is linear in the length of the text. Look-behinds that would need
// to scan back an unbounded distance are done in code over a short slice instead.

import type { Claim } from "../../types.ts";
import { originalSlice, prepare } from "../normalise.ts";
import { extractIbans, extractPhones, extractRefCodes, extractWallets } from "./accounts.ts";
import { extractDates } from "./dates.ts";
import { extractLinks } from "./links.ts";
import { extractMoney, extractPercent } from "./money.ts";
import { extractGreetingNames, extractProperNouns } from "./names.ts";
import { extractNumbers } from "./numbers.ts";
import { extractCommitments } from "./phrases.ts";
import { extractRelationships } from "./relationships.ts";
import { each, occupy, type State } from "./state.ts";
import { normKey, type Extraction, type Mode, type Norm } from "./types.ts";

export { isContactHandle } from "./links.ts";
export { normKey } from "./types.ts";
export type { Detailed, Extraction, Mode, Norm } from "./types.ts";

const RE = {
  placeholder: /\{[^{}\n]{0,80}\}/g,
  idiom: /(?<![\p{L}\p{N}])(?:24\/7|1:1|1-1|1-on-1|1-to-1|9-5|9-to-5|9 to 5|one-on-one|one-to-one)(?![\p{L}\p{N}])/giu,
};

function maskPlaceholders(st: State): void {
  each(RE.placeholder, st.text, (m) => occupy(st, m.index, m.index + m[0].length));
  each(RE.idiom, st.text, (m) => occupy(st, m.index, m.index + m[0].length));
}

/** Every claim in the text, with spans in the prepared text, in priority order (not deduplicated). */
export function extractDetailed(raw: string, mode: Mode): Extraction {
  const prepared = prepare(raw);
  const st: State = { prepared, text: prepared.text, occupied: new Uint8Array(prepared.text.length), items: [], mode };
  maskPlaceholders(st);
  if (mode === "draft") extractGreetingNames(st);
  extractLinks(st);
  extractWallets(st);
  extractIbans(st);
  extractMoney(st);
  extractPercent(st);
  extractPhones(st);
  extractDates(st);
  extractRefCodes(st);
  extractNumbers(st);
  if (mode === "draft") {
    const commitments = extractCommitments(st);
    extractProperNouns(st);
    extractRelationships(st, commitments);
    // Words written with lookalike letters, folded by prepare. They take no span: the folded word still counts for
    // every other claim ("As аgreed" is also the commitment "As agreed").
    for (const [start, end] of prepared.lookalikes) {
      st.items.push({ kind: "lookalike", start, end, norm: { t: "lookalike", word: st.text.slice(start, end).toLowerCase() } });
    }
  }
  return { prepared, items: st.items };
}

export interface ExtractedClaim {
  claim: Claim;
  norm: Norm;
}

/**
 * Claims in order of appearance, with repeats (same kind and normalised value) dropped after the first. Offers are
 * never dropped: each is its own promise ("I'll send it" twice may be two things).
 */
export function claimsWithNorms(ex: Extraction): ExtractedClaim[] {
  const lineStarts: number[] = [0];
  const orig = ex.prepared.original;
  // A line ends at "\n", "\r\n" or a lone "\r" (old Mac line endings), as an editor numbers lines. U+2028, U+2029 and
  // U+0085 do not start a numbered line (most editors and grep -n do not count them), though they break lines for
  // phrase reading and the paste split.
  for (let i = 0; i < orig.length; i++) {
    const c = orig.charCodeAt(i);
    if (c === 10 || (c === 13 && orig.charCodeAt(i + 1) !== 10)) lineStarts.push(i + 1);
  }
  const lineOf = (index: number): number => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((lineStarts[mid] as number) <= index) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };

  const sorted = [...ex.items].sort((a, b) => a.start - b.start || b.end - a.end);
  const seen = new Set<string>();
  const out: ExtractedClaim[] = [];
  for (const d of sorted) {
    const key = d.norm.t === "offer" ? `offer@${d.start}` : `${d.kind}|${normKey(d.norm)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const index = ex.prepared.map[d.start] ?? 0;
    out.push({
      claim: { kind: d.kind, text: originalSlice(ex.prepared, d.start, d.end), index, line: lineOf(index) },
      norm: d.norm,
    });
  }
  return out;
}

/** Every checkable claim in a draft, in order of appearance, repeats dropped. */
export function extractClaims(draft: string): Claim[] {
  return claimsWithNorms(extractDetailed(draft, "draft")).map((c) => c.claim);
}
