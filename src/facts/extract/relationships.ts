// Claims of shared history ("as we discussed", "Max suggested I reach out"): relationship phrases (relationship.ts).
// They take no span, so they may overlap a name or a number, but one that overlaps a commitment phrase is left to it.

import { findRelationships } from "../relationship.ts";
import { phraseUnion } from "./phrases.ts";
import type { State } from "./state.ts";

/** The relationship phrases in a draft, skipping any that overlaps a commitment phrase (`commitments`, sorted spans). */
export function extractRelationships(st: State, commitments: readonly [number, number][]): void {
  const { prepared } = st;
  // Both lists are sorted and the commitments do not overlap, so one pointer walks them in linear time.
  let ci = 0;
  for (const r of phraseUnion(prepared, findRelationships)) {
    while (ci < commitments.length && (commitments[ci] as [number, number])[1] <= r.start) ci++;
    const c = commitments[ci];
    // "As agreed" is a commitment claim already: the stricter check stands in for the relationship one.
    if (c && c[0] < r.end) continue;
    const phrase = st.text.slice(r.start, r.end).toLowerCase().replace(/\s+/g, " ");
    st.items.push({ kind: "relationship", start: r.start, end: r.end, norm: { t: "relationship", type: r.type, phrase } });
  }
}
