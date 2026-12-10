// Phrases read on every reading of the text (phraseUnion): payment and approval phrases (commitment.ts) and offers
// and promises (offer/index.ts), both claims of kind "commitment" in a draft.

import { findCommitments } from "../commitment.ts";
import { flatSpan, joinedSpan, markupSpan, originalSlice, type Prepared } from "../normalise.ts";
import { findOffers } from "../offer/index.ts";
import { add, type State } from "./state.ts";

interface PhraseSpan {
  start: number;
  end: number;
}

/**
 * The phrases `find` sees in the prepared text, in its flat reading, in its markup reading and in its joined reading
 * (spans mapped back to the prepared text), earliest first, overlapping ones dropped. `flatFirst` keeps the flat
 * reading of two that overlap (an offer, whose object may run on over a wrapped line), then the markup one, then the
 * joined one; otherwise the reading of the text as written is kept, then the flat one, then the markup one ("I'll
 * **pay**", "I&#39;ll pay"), then the joined one ("I<b>'ll</b> pay", "p<i></i>ay"; see Prepared.joined).
 */
export function phraseUnion<T extends PhraseSpan & { parts?: [number, number][] }>(p: Prepared, find: (text: string) => T[], flatFirst = false): T[] {
  const direct = find(p.text);
  if (p.flat === p.text && p.markup === p.flat && p.joined === p.markup) return direct;
  const mapped = (text: string, span: (s: number, e: number) => [number, number]): T[] =>
    find(text).map((m) => {
      const [start, end] = span(m.start, m.end);
      const out = { ...m, start, end };
      if (m.parts) out.parts = m.parts.map(([s, e]) => span(s, e));
      return out;
    });
  const flat = p.flat === p.text ? [] : mapped(p.flat, (s, e) => flatSpan(p, s, e));
  const markup = p.markup === p.flat ? [] : mapped(p.markup, (s, e) => markupSpan(p, s, e));
  const joined = p.joined === p.markup || p.joined === p.flat ? [] : mapped(p.joined, (s, e) => joinedSpan(p, s, e));
  const order = flatFirst ? [flat, markup, joined, direct] : [direct, flat, markup, joined];
  const all: { m: T; rank: number }[] = [];
  order.forEach((list, rank) => {
    for (const m of list) all.push({ m, rank });
  });
  // Earliest first; at the same start the preferred reading, then the longer one.
  all.sort((a, b) => a.m.start - b.m.start || a.rank - b.rank || b.m.end - a.m.end);
  const kept: T[] = [];
  let lastEnd = -1;
  for (const { m } of all) {
    if (m.start < lastEnd) continue;
    kept.push(m);
    lastEnd = m.end;
  }
  return kept;
}

/**
 * The commitment phrases, then the offers and promises, in a draft, as claims of kind "commitment". Returns the spans
 * of the commitment phrases (sorted, not overlapping), which extractRelationships skips.
 */
export function extractCommitments(st: State): [number, number][] {
  const { prepared } = st;
  // Phrases are read twice: on the text as written (line starts count: "Thanks\nwill pay Friday") and on the flat
  // text, where a phrase hard-wrapped over lines reads as one line ("as\nagreed"); see Prepared.flat.
  // Commitment phrases before proper nouns, so "IBAN" is not also a name.
  const commitments: [number, number][] = [];
  for (const c of phraseUnion(prepared, findCommitments)) {
    if (add(st, "commitment", c.start, c.end, { t: "commitment", key: c.key })) commitments.push([c.start, c.end]);
  }
  // Offers and promises ("I'll send it over"). A span a payment phrase already holds ("I'll pay") is skipped. The
  // flat reading comes first, so a wrapped object ("the\nsigned contract") is read whole.
  for (const o of phraseUnion(prepared, findOffers, true)) {
    const partTexts = o.parts.map(([s, e]) => originalSlice(prepared, s, e));
    const partIndexes = o.parts.map(([s]) => prepared.map[s] ?? 0);
    add(st, "commitment", o.start, o.end, { t: "offer", key: o.key, object: o.object, partTexts, partIndexes });
  }
  return commitments;
}
