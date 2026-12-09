// Text handling shared by the tell rules: masking, sentence splitting, word tokens, positions and excerpts.
// Every regex here is linear time: a run-matching pattern either starts after a literal or after a one-character
// lookbehind that stops it starting in the middle of a run, and no quantified group repeats an overlapping class.

import { DOMAIN_RE, EMAIL_RE, TERMINATORS, URL_RE, isSpace, sentenceSpans, type Span } from "../text/sentences.ts";

export type { Span } from "../text/sentences.ts";

/** At most this many findings per rule per text. A real draft never gets near it; it keeps hostile input fast. */
export const MAX_HITS_PER_RULE = 1000;

export interface WordToken extends Span {
  lower: string;
}

/** Placeholders like {first_name}: filled in later from facts, never part of the prose. */
export const PLACEHOLDER_RE = /\{[A-Za-z_][A-Za-z0-9_]*\}/g;
/** Words: letters or digits, joined by an apostrophe or hyphen. Starts only after a non-word character. */
export const WORD_RE = /(?<![\p{L}\p{N}])[\p{L}\p{N}]+(?:['\u2019][\p{L}]+|-[\p{L}\p{N}]+)*/gu;

export interface Prepared {
  text: string;
  /** Same length as text: URLs, emails, domains and placeholders replaced by runs of "x" so they count as one plain word. */
  masked: string;
  placeholders: Span[];
  sentences: Span[];
  words: WordToken[];
  lineStarts: number[];
}

function maskRuns(s: string, re: RegExp, out: Span[] | null): string {
  re.lastIndex = 0;
  return s.replace(re, (m: string, ...rest: unknown[]) => {
    const offset = rest[rest.length - 2] as number;
    if (out) out.push({ start: offset, end: offset + m.length, text: m });
    return "x".repeat(m.length);
  });
}

export function maskText(text: string): { masked: string; placeholders: Span[] } {
  const placeholders: Span[] = [];
  let masked = maskRuns(text, PLACEHOLDER_RE, placeholders);
  masked = maskRuns(masked, URL_RE, null);
  masked = maskRuns(masked, EMAIL_RE, null);
  masked = maskRuns(masked, DOMAIN_RE, null);
  return { masked, placeholders };
}

export function lineStartsOf(text: string): number[] {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) starts.push(i + 1);
  return starts;
}

/** 1-based line and column (UTF-16 code units) of a UTF-16 offset. */
export function lineCol(lineStarts: number[], index: number): { line: number; column: number } {
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((lineStarts[mid] ?? 0) <= index) lo = mid;
    else hi = mid - 1;
  }
  return { line: lo + 1, column: index - (lineStarts[lo] ?? 0) + 1 };
}

/** C0 and C1 controls, the Arabic letter mark, zero-width and directional marks, bidi embeddings, overrides and isolates, and the BOM. */
function isControl(c: number): boolean {
  return (
    c <= 0x1f ||
    (c >= 0x7f && c <= 0x9f) ||
    c === 0x061c ||
    (c >= 0x200b && c <= 0x200f) ||
    (c >= 0x202a && c <= 0x202e) ||
    (c >= 0x2066 && c <= 0x2069) ||
    c === 0xfeff
  );
}

/** Removes control and bidi characters (tabs and line breaks become spaces) and collapses runs of spaces. */
export function stripControl(s: string): string {
  let out = "";
  let lastSpace = false;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    let ch: string;
    if (c === 9 || c === 10 || c === 11 || c === 12 || c === 13) ch = " ";
    else if (isControl(c)) continue;
    else ch = s[i] as string;
    if (ch === " ") {
      if (lastSpace) continue;
      lastSpace = true;
    } else lastSpace = false;
    out += ch;
  }
  return out;
}

/** A short, safe, single-line excerpt: control characters removed, at most max code points. */
export function excerpt(s: string, max = 80): string {
  const clean = stripControl(s).trim();
  const cps = Array.from(clean);
  if (cps.length <= max) return clean;
  return cps.slice(0, max - 3).join("").trimEnd() + "...";
}

export function wordsOf(s: string, base = 0): WordToken[] {
  const out: WordToken[] = [];
  WORD_RE.lastIndex = 0;
  for (const m of s.matchAll(WORD_RE)) {
    const start = base + (m.index ?? 0);
    out.push({ start, end: start + m[0].length, text: m[0], lower: m[0].toLowerCase().replace(/\u2019/g, "'") });
  }
  return out;
}

let cacheKey: string | null = null;
let cacheValue: Prepared | null = null;

/** Masks, splits and tokenises text once; rules share the result (a one-entry cache keyed on the text). */
export function prepare(text: string): Prepared {
  if (cacheKey === text && cacheValue) return cacheValue;
  const { masked, placeholders } = maskText(text);
  const value: Prepared = {
    text,
    masked,
    placeholders,
    sentences: sentenceSpans(masked).map((sp) => ({ ...sp, text: text.slice(sp.start, sp.end) })),
    words: wordsOf(masked),
    lineStarts: lineStartsOf(text),
  };
  cacheKey = text;
  cacheValue = value;
  return value;
}

/** Words of one sentence (from the masked text, so URLs and placeholders are single "xxx" words). */
export function sentenceWords(p: Prepared, sp: Span): WordToken[] {
  return wordsOf(p.masked.slice(sp.start, sp.end), sp.start);
}

export function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * A whole-word, case-insensitive regex for a phrase: spaces match any run of whitespace, straight and curly
 * apostrophes match each other. Linear: literal segments joined by \s+.
 */
export function phraseRegex(phrase: string, flags = "giu"): RegExp {
  const parts = phrase
    .trim()
    .split(/\s+/)
    .map((w) => escapeRegex(w).replace(/['\u2019]/g, "['\u2019]"));
  const body = parts.join("\\s+");
  const startsWord = /^[\p{L}\p{N}]/u.test(phrase.trim());
  const endsWord = /[\p{L}\p{N}]$/u.test(phrase.trim());
  return new RegExp(`${startsWord ? "(?<![\\p{L}\\p{N}_])" : ""}${body}${endsWord ? "(?![\\p{L}\\p{N}_])" : ""}`, flags);
}

export interface Match {
  index: number;
  length: number;
  text: string;
  groups: (string | undefined)[];
}

export function findAll(re: RegExp, s: string): Match[] {
  const flags = re.flags.includes("g") ? re.flags : re.flags + "g";
  const g = new RegExp(re.source, flags);
  const out: Match[] = [];
  for (const m of s.matchAll(g)) {
    if (m[0].length === 0) continue;
    out.push({ index: m.index ?? 0, length: m[0].length, text: m[0], groups: m.slice(1) });
  }
  return out;
}

/** Greeting lines that open a message: "Hi Max,", "Hey!", "Dear Ms Smith,", "{first_name},", "Morning all". */
const GREETING_LINE_RE =
  /^(?:(?:hi|hey|hello|hiya|heya|dear|morning|evening|afternoon|good\s+(?:morning|afternoon|evening)|yo|howdy|greetings|hullo)(?![\p{L}])(?:\s+[\p{L}{}_'.&-]+){0,3}\s*[,!.:]*|[\p{L}{}_ .'-]{1,40},)\s*$/iu;

/** Offset where the body starts: after leading blank lines and a greeting line, if there is one. */
export function bodyStart(text: string): number {
  let i = 0;
  while (i < text.length && isSpace(text[i])) i++;
  const nl = text.indexOf("\n", i);
  const lineEnd = nl === -1 ? text.length : nl;
  const line = text.slice(i, lineEnd);
  if (line.length <= 60 && GREETING_LINE_RE.test(line)) return lineEnd;
  return i;
}

/** Whether a word token is the first word of its sentence (ignoring opening quotes and brackets). */
export function isSentenceInitial(s: string, index: number): boolean {
  let k = index - 1;
  let steps = 0;
  while (k >= 0 && steps < 12 && (isSpace(s[k]) || /["'\u2018\u201c([*_]/.test(s[k] as string))) {
    if (s[k] === "\n") return true;
    k--;
    steps++;
  }
  if (k < 0) return true;
  return TERMINATORS.has(s[k] as string) || s[k] === ":";
}

/** The text around a hit, on one line, for messages about one-character hits (dashes, semicolons, emoji). */
export function around(text: string, index: number, length: number, radius = 25): string {
  let a = Math.max(0, index - radius);
  let b = Math.min(text.length, index + length + radius);
  // Search only inside the window, so many hits on one long line stay linear.
  const nlBefore = text.slice(a, index).lastIndexOf("\n");
  if (nlBefore !== -1) a = a + nlBefore + 1;
  const nlAfter = text.slice(index + length, b).indexOf("\n");
  if (nlAfter !== -1) b = index + length + nlAfter;
  return excerpt(text.slice(a, b), 60);
}
