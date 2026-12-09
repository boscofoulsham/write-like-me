// Draft statistics: words, sentence lengths, first-person rates, exclamation marks and dashes.
import type { DraftStats } from "../types.ts";
import { prepare, sentenceWords } from "./text.ts";

export const FIRST_SINGULAR = new Set(["i", "i'm", "i've", "i'd", "i'll", "me", "my", "mine", "myself", "im", "ive"]);
export const FIRST_PLURAL = new Set(["we", "we're", "we've", "we'd", "we'll", "our", "ours", "ourselves", "us"]);

/** Em dashes, plus " -- " and spaced en dashes used as dashes (an en dash between two numbers is a range). */
export const DASH_RE = /\u2014|(?<=\s)--(?=\s)|(?<=\s)\u2013(?=\s)/g;

/** Positions of every dash used as an em dash. */
export function dashHits(text: string): { index: number; length: number }[] {
  const out: { index: number; length: number }[] = [];
  DASH_RE.lastIndex = 0;
  for (const m of text.matchAll(DASH_RE)) {
    const i = m.index ?? 0;
    if (m[0] === "\u2013") {
      // "2019 \u2013 2020" or "9 \u2013 5" is a range, not a dash.
      const before = text[i - 2];
      const after = text[i + 2];
      if (before !== undefined && after !== undefined && /\d/.test(before) && /\d/.test(after)) continue;
    }
    out.push({ index: i, length: m[0].length });
  }
  return out;
}

function isPluralWord(w: string, original: string): boolean {
  if (w === "us") return original === "us"; // "US" is the country
  return FIRST_PLURAL.has(w);
}

function round(n: number, places = 3): number {
  const f = 10 ** places;
  return Math.round(n * f) / f;
}

export function draftStats(text: string): DraftStats {
  const p = prepare(text);
  let words = 0;
  let sentences = 0;
  let longest = 0;
  let singular = 0;
  let plural = 0;
  for (const sp of p.sentences) {
    const ws = sentenceWords(p, sp);
    if (ws.length === 0) continue;
    sentences++;
    words += ws.length;
    if (ws.length > longest) longest = ws.length;
    if (ws.some((w) => FIRST_SINGULAR.has(w.lower))) singular++;
    if (ws.some((w) => isPluralWord(w.lower, w.text))) plural++;
  }
  let exclamations = 0;
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 33) exclamations++;
  return {
    words,
    sentences,
    meanSentenceWords: sentences === 0 ? 0 : round(words / sentences, 2),
    longestSentenceWords: longest,
    firstPersonRate: sentences === 0 ? 0 : round(singular / sentences),
    firstPersonPluralRate: sentences === 0 ? 0 : round(plural / sentences),
    exclamations,
    emDashes: dashHits(text).length,
  };
}
