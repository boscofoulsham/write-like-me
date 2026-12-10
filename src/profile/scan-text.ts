// Text as the profile risk scan and the instructions-to-an-AI check see it. Before matching, full-width and styled
// characters are folded (NFKC), format characters that hide inside words are removed (zero-width space, joiner and
// non-joiner, word joiner, invisible operators, BOM, soft hyphen), and punctuation that looks like an ASCII full stop,
// slash, at sign, colon or hyphen becomes that character. So "evil\u3002example\uFF0Fpay", "ops\uFF20evil.example"
// and a sort code written with non-breaking hyphens (U+2011) are matched like their ASCII spellings. The folded text
// keeps a map back to the original, so a warning can show what is really in the file.

/** Format characters removed before matching. Bidi controls are kept: the warning shows them as escapes. */
const FORMAT = /[\u00AD\u180E\u200B-\u200D\u2060-\u2064\uFEFF]/g;

/** Punctuation that looks like ASCII, after NFKC (which already folds full-width forms such as U+FF20 and U+FF0F). */
const LOOKALIKE: Readonly<Record<string, string>> = {
  // Full stops: ideographic (U+FF61 folds to it under NFKC), small and one-dot leader forms are folded by NFKC.
  "\u3002": ".",
  "\u0701": ".",
  "\u0702": ".",
  "\uA4F8": ".",
  "\uA60E": ".",
  // Slashes.
  "\u2044": "/",
  "\u2215": "/",
  "\u29F8": "/",
  "\u2571": "/",
  // Colons.
  "\u2236": ":",
  "\uA789": ":",
  "\u02D0": ":",
  "\u0589": ":",
  // Hyphens, dashes and minus signs.
  "\u2010": "-",
  "\u2011": "-",
  "\u2012": "-",
  "\u2013": "-",
  "\u2014": "-",
  "\u2015": "-",
  "\u2043": "-",
  "\u2212": "-",
  "\uFE58": "-",
  "\u02D7": "-",
  "\u2796": "-",
};
const LOOKALIKE_RE = new RegExp(`[${Object.keys(LOOKALIKE).join("")}]`, "g");

/** Plain printable ASCII and line breaks need no folding. */
const PLAIN = /^[\t\n\r\x20-\x7e]*$/;

/** A base character and the combining marks after it, so NFKC can compose them; or a run of stray marks. */
const CLUSTER = /\P{M}\p{M}*|\p{M}+/gsu;

export interface ScanText {
  /** The folded text that patterns are matched against. */
  text: string;
  /** For each UTF-16 unit of `text`, where its source starts and ends in the original; null when nothing changed. */
  map: { start: number[]; end: number[] } | null;
}

function foldCluster(cluster: string): string {
  return cluster.replace(FORMAT, "").normalize("NFKC").replace(LOOKALIKE_RE, (c) => LOOKALIKE[c] ?? c);
}

/** The text folded for matching, with a map back to the original. Linear in the length of the text. */
export function foldForScan(raw: string): ScanText {
  if (PLAIN.test(raw)) return { text: raw, map: null };
  let text = "";
  const start: number[] = [];
  const end: number[] = [];
  for (const m of raw.matchAll(CLUSTER)) {
    const folded = foldCluster(m[0]);
    const s = m.index;
    const e = s + m[0].length;
    for (let i = 0; i < folded.length; i++) {
      start.push(s);
      end.push(e);
    }
    text += folded;
  }
  return { text, map: { start, end } };
}

/** The folded text alone (for checks that need no map back to the original). */
export function foldedForScan(raw: string): string {
  if (PLAIN.test(raw)) return raw;
  let out = "";
  for (const m of raw.matchAll(CLUSTER)) out += foldCluster(m[0]);
  return out;
}

/** The part of the original text that produced text.slice(from, to) of the folded text. */
export function originalSlice(raw: string, scan: ScanText, from: number, to: number): string {
  if (scan.map === null || to <= from) return raw.slice(from, to);
  return raw.slice(scan.map.start[from], scan.map.end[to - 1]);
}
