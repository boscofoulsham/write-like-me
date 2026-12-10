// Canonical forms so that equivalent claims compare equal: "£170k" and "£170,000", "60%" and "sixty per cent",
// "#1" and "number one", "Motily's" and "Motily", "https://www.motily.app/" and "motily.app".
//
// Nothing in here evaluates its input. Every function is a plain string or number transform.

import { foldLookalikes } from "./confusables.ts";
import { MAGNITUDE_WORDS, NUMBER_WORDS, WEEKDAYS } from "./lexicon.ts";

// ---------------------------------------------------------------------------------------------------------------
// Text preparation
// ---------------------------------------------------------------------------------------------------------------

/**
 * A copy of the text with typographic variants folded to ASCII (curly quotes, non-breaking and thin spaces, en
 * dashes, minus signs), invisible characters removed (every format character, Unicode category Cf, which covers the
 * zero-width and bidi controls, the soft hyphen and the tag characters U+E0000-E007F; also the variation selectors
 * U+FE00-FE0F and U+E0100-E01EF, the Mongolian ones and the combining grapheme joiner), compatibility forms folded by
 * NFKC (full-width "\uFF14\uFF18\uFF15\uFF10" is "4850", styled and ligature letters are plain ones), and lookalike
 * letters (Cyrillic, Greek, IPA, small capitals, Armenian, Cherokee) folded to Latin in the words that qualify (see
 * confusables.ts). `map[i]` is the offset
 * in the original text of prepared character i, and `map[text.length]` is the original length, so spans found in the
 * prepared text can be reported against the original. `lookalikes` holds the [start, end) spans, in the prepared
 * text, of the words whose lookalike letters were folded.
 */
export interface Prepared {
  original: string;
  text: string;
  map: Int32Array;
  lookalikes: [number, number][];
  /**
   * The prepared text as phrase matching reads it (commitments, offers, relationships, payment wording): every run
   * of spaces, tabs and line breaks inside a paragraph is one space, so a phrase hard-wrapped over two lines ("as\n
   * agreed", "consider it\napproved", or the same with U+2028, \v, \f or U+1680, which `text` already holds as a line
   * break or a space) reads as written on one line. A run with a blank line in it is one "\n" (a paragraph break),
   * and so is a single line break before a line that starts a new block: a list item, a quoted line, a greeting or a
   * sign-off ("Thanks,", "Cheers", "Best wishes", "Hi Lena"). `flatMap[i]` is the offset in `text` of flat character
   * i (the first character of a folded run), and `flatMap[flat.length]` is `text.length`: compose it with `map` for
   * the original offset (see flatSpan).
   */
  flat: string;
  flatMap: Int32Array;
}

const FOLD: ReadonlyMap<string, string> = new Map([
  ["\u2018", "'"], ["\u2019", "'"], ["\u201B", "'"], ["\u2032", "'"], ["\u02BC", "'"],
  ["\u201C", '"'], ["\u201D", '"'], ["\u201E", '"'], ["\u2033", '"'], ["\u00AB", '"'], ["\u00BB", '"'],
  ["\u00A0", " "], ["\u2002", " "], ["\u2003", " "], ["\u2004", " "], ["\u2005", " "], ["\u2006", " "],
  ["\u2007", " "], ["\u2008", " "], ["\u2009", " "], ["\u200A", " "], ["\u202F", " "], ["\u205F", " "],
  ["\u3000", " "], ["\u2010", "-"], ["\u2011", "-"], ["\u2012", "-"], ["\u2013", "-"], ["\u2212", "-"],
  ["\uFF04", "$"], ["\uFFE1", "\u00A3"], ["\u2028", "\n"], ["\u2029", "\n"], ["\r", "\n"],
  // Other line breaks (vertical tab, form feed, next line) are line breaks too.
  ["\v", "\n"], ["\f", "\n"], ["\u0085", "\n"],
  // A full-width or ideographic full stop in a host ("evil-pay\u3002io") is a dot (NFKC leaves U+3002 alone and
  // turns U+FF61 into it).
  ["\u3002", "."], ["\uFF61", "."], ["\uFF0E", "."],
]);

/** Every other space separator (U+1680 ogham, U+2000-200A ...): NFKC leaves some of them alone. */
const SPACE_SEPARATOR = /^\p{Zs}$/u;
/** A combining mark (accents, strokes, overlays, enclosing marks). */
const MARK = /^\p{M}$/u;
/** A Latin letter or an ASCII digit: a combining mark on one is composed into it (an accent) or removed (a stroke). */
const LATIN_BASE = /^(?:\p{Script=Latin}|[0-9])$/u;

// Removed before anything is matched: every format character (Cf: zero-width and bidi controls, the soft hyphen,
// U+E0001 and the tag characters U+E0020-E007F), the rest of the tag block (U+E0000-E007F), the variation selectors
// (U+FE00-FE0F, U+E0100-E01EF, and the Mongolian U+180B-180F) and the combining grapheme joiner U+034F. None of them
// changes how a word reads, so "ap\uFE0Fprove" or "ap\u{E0041}prove" is "approve".
const DROP_RE = /^(?:\p{Cf}|\u034F|[\u180B-\u180F]|[\uFE00-\uFE0F]|[\u{E0000}-\u{E007F}]|[\u{E0100}-\u{E01EF}])$/u;
const dropCache = new Map<number, boolean>();

/** True for a code point prepare removes (see DROP_RE). */
function dropped(code: number): boolean {
  if (code < 0xad) return false;
  let out = dropCache.get(code);
  if (out === undefined) {
    out = DROP_RE.test(String.fromCodePoint(code));
    if (dropCache.size < 4096) dropCache.set(code, out);
  }
  return out;
}

// Kept as written rather than folded by NFKC: an ellipsis would become three full stops (a sentence end), and a
// fraction, superscript or subscript ("\u00BD", "m\u00B2") would become digits that read as numbers.
const NO_NFKC = /[\u2026\u00B2\u00B3\u00B9\u00BC-\u00BE\u2070-\u209F\u2150-\u218F\u2460-\u24FF]/;

/** NFKC of one character (a code point), cached; the character itself when NFKC leaves it alone or it is kept. */
const nfkcCache = new Map<string, string>();
function nfkc(ch: string): string {
  if (ch.charCodeAt(0) < 0xa0) return ch;
  let out = nfkcCache.get(ch);
  if (out === undefined) {
    out = NO_NFKC.test(ch) ? ch : ch.normalize("NFKC");
    if (nfkcCache.size < 4096) nfkcCache.set(ch, out);
  }
  return out;
}

export function prepare(original: string): Prepared {
  const out: string[] = [];
  const map: number[] = [];
  // Output offsets of Latin letters a combining mark was removed from ("appr\u0336ove"): their words are lookalikes.
  const stripped: number[] = [];
  for (let i = 0; i < original.length; i++) {
    const ch = original[i] as string;
    // One code point: a surrogate pair is read whole, so a tag character or a supplementary variation selector goes too.
    const code = original.codePointAt(i) as number;
    if (dropped(code)) {
      if (code > 0xffff) i++;
      continue;
    }
    // "\r\n" becomes a single "\n" mapped to the "\r".
    if (ch === "\r" && original[i + 1] === "\n") {
      out.push("\n");
      map.push(i);
      i++;
      continue;
    }
    const folded = FOLD.get(ch) ?? (code >= 0xa0 && code <= 0xffff && SPACE_SEPARATOR.test(ch) ? " " : undefined);
    if (folded !== undefined) {
      out.push(folded);
      map.push(i);
      continue;
    }
    // A combining mark on a Latin letter or a digit: an accent that composes with it ("e" + U+0301 is "\u00E9") is
    // composed; anything else (a strike-through U+0336, an overlay, an enclosing mark) is removed, and the word is
    // reported as a lookalike, so "appr\u0336ove" is read as "approve" and flagged. Marks on other scripts stay.
    if (code >= 0x300 && code <= 0xffff && MARK.test(ch) && out.length > 0) {
      const prev = out[out.length - 1] as string;
      if (LATIN_BASE.test(prev)) {
        const composed = (prev + ch).normalize("NFC");
        if (composed.length === 1) out[out.length - 1] = composed;
        else stripped.push(out.length - 1);
        continue;
      }
    }
    // One code point (a surrogate pair is read whole), folded by NFKC; every character it becomes maps to its start.
    const point = code > 0xffff ? original.slice(i, i + 2) : ch;
    const norm = nfkc(point);
    if (norm === point) {
      for (let k = 0; k < point.length; k++) {
        out.push(point[k] as string);
        map.push(i + k);
      }
    } else {
      for (let k = 0; k < norm.length; k++) {
        out.push(FOLD.get(norm[k] as string) ?? (norm[k] as string));
        map.push(i);
      }
    }
    i += point.length - 1;
  }
  map.push(original.length);
  const { text, words } = foldLookalikes(out.join(""));
  const lookalikes = stripped.length === 0 ? words : withStrippedWords(text, words, stripped);
  const { flat, flatMap } = flatten(text);
  return { original, text, map: Int32Array.from(map), lookalikes, flat, flatMap };
}

const WORD_CHAR = /[\p{L}\p{N}\p{M}']/u;

/**
 * The lookalike word spans plus the words holding a removed combining mark, sorted, each word once. `stripped` is in
 * text order, so a position inside the last word found is skipped and each character is read at most once or twice.
 */
function withStrippedWords(text: string, words: [number, number][], stripped: number[]): [number, number][] {
  const starts = new Set(words.map((w) => w[0]));
  const out = [...words];
  let lastEnd = -1;
  for (const at of stripped) {
    if (at < lastEnd) continue;
    let s = at;
    let e = at + 1;
    while (s > 0 && WORD_CHAR.test(text[s - 1] as string)) s--;
    while (e < text.length && WORD_CHAR.test(text[e] as string)) e++;
    lastEnd = e;
    if (!starts.has(s)) {
      starts.add(s);
      out.push([s, e]);
    }
  }
  return out.sort((a, b) => a[0] - b[0]);
}

// A line that starts a new block, so a single line break before it is kept: a list item or a quoted line, a greeting
// or a sign-off. Matched on the text right after the break.
const NEW_BLOCK =
  /^(?:[-*\u2022>]|\d{1,3}[.)][ \t]|(?:thanks|thank[ \t]+you|many[ \t]+thanks|cheers|regards|kind[ \t]+regards|best[ \t]+(?:wishes|regards)|all[ \t]+the[ \t]+best|warm(?:est)?[ \t]+(?:regards|wishes)|yours|sincerely|sent[ \t]+from|hi|hey|hello|dear|p\.?s)(?![\p{L}\p{N}])|(?:best|love)[ \t]*(?:[,!.]|$))/iu;

/** See Prepared.flat. Linear: each character is read once, and NEW_BLOCK reads a bounded slice. */
export function flatten(text: string): { flat: string; flatMap: Int32Array } {
  const out: string[] = [];
  const map: number[] = [];
  const n = text.length;
  let i = 0;
  while (i < n) {
    const c = text[i] as string;
    if (c !== " " && c !== "\t" && c !== "\n") {
      out.push(c);
      map.push(i);
      i++;
      continue;
    }
    let j = i;
    let breaks = 0;
    while (j < n && (text[j] === " " || text[j] === "\t" || text[j] === "\n")) {
      if (text[j] === "\n") breaks++;
      j++;
    }
    const keep = breaks >= 2 || (breaks === 1 && j < n && NEW_BLOCK.test(text.slice(j, j + 24)));
    out.push(keep ? "\n" : " ");
    map.push(i);
    i = j;
  }
  map.push(n);
  return { flat: out.join(""), flatMap: Int32Array.from(map) };
}

/** A span [start, end) of Prepared.flat as a span of Prepared.text. */
export function flatSpan(p: Prepared, start: number, end: number): [number, number] {
  const s = p.flatMap[start] ?? p.text.length;
  const e = end > start ? (p.flatMap[end - 1] ?? p.text.length - 1) + 1 : s;
  return [s, e];
}

/** The original substring for a span [start, end) of the prepared text. */
export function originalSlice(p: Prepared, start: number, end: number): string {
  const s = p.map[start] ?? p.original.length;
  let e = end > start ? (p.map[end - 1] ?? p.original.length - 1) + 1 : s;
  // A character NFKC folded from a surrogate pair maps to the pair's first half: take the second half too.
  const last = p.original.charCodeAt(e - 1);
  if (last >= 0xd800 && last <= 0xdbff && e < p.original.length) e++;
  return p.original.slice(s, e);
}

// ---------------------------------------------------------------------------------------------------------------
// Numbers
// ---------------------------------------------------------------------------------------------------------------

/** A stable string key for a numeric value, so 1500, 1500.0 and 1.5e3 all give "1500". */
export function numberKey(value: number): string {
  if (!Number.isFinite(value)) return "nan";
  return String(Number(value.toFixed(6)));
}

/** "1,500" or "2.5" to a number. */
export function parseDigits(text: string): number {
  return Number(text.replace(/,/g, ""));
}

const MAGNITUDE_SUFFIX: ReadonlyMap<string, number> = new Map([
  ["k", 1e3], ["thousand", 1e3], ["grand", 1e3], ["m", 1e6], ["mn", 1e6], ["million", 1e6], ["b", 1e9],
  ["bn", 1e9], ["billion", 1e9], ["trillion", 1e12],
]);

/** Multiplier for a magnitude suffix such as "k", "m", "bn" or "million". 1 when there is no suffix. */
export function magnitude(suffix: string | undefined): number {
  if (!suffix) return 1;
  return MAGNITUDE_SUFFIX.get(suffix.toLowerCase()) ?? 1;
}

/**
 * Parses an English number-word phrase such as "three hundred and fifty", "twenty-five", "a million" or "two
 * thousand". Returns null when the phrase holds no number word.
 */
export function parseNumberWords(phrase: string): number | null {
  const words = phrase.toLowerCase().split(/[\s-]+/).filter((w) => w.length > 0 && w !== "and");
  let total = 0;
  let current = 0;
  let seen = false;
  for (const w of words) {
    if (w === "a" || w === "an") {
      current = current === 0 ? 1 : current;
      continue;
    }
    const small = NUMBER_WORDS.get(w);
    if (small !== undefined) {
      current += small;
      seen = true;
      continue;
    }
    const mag = MAGNITUDE_WORDS.get(w);
    if (mag === undefined) continue;
    seen = true;
    if (mag === 100) {
      current = (current === 0 ? 1 : current) * 100;
    } else {
      total += (current === 0 ? 1 : current) * mag;
      current = 0;
    }
  }
  return seen ? total + current : null;
}

/** True when the phrase contains a magnitude word (hundred, thousand, million ...). */
export function hasMagnitudeWord(phrase: string): boolean {
  return phrase
    .toLowerCase()
    .split(/[\s-]+/)
    .some((w) => MAGNITUDE_WORDS.has(w));
}

/** Range of values a vague quantity covers: "hundreds" is [100, 1000). */
export function vagueRange(word: string): [number, number] | null {
  switch (word.toLowerCase()) {
    case "dozens":
      return [24, 100];
    case "hundreds":
      return [100, 1e3];
    case "thousands":
      return [1e3, 1e6];
    case "millions":
      return [1e6, 1e9];
    case "billions":
      return [1e9, 1e12];
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Money
// ---------------------------------------------------------------------------------------------------------------

const CURRENCIES: ReadonlyMap<string, string> = new Map([
  ["\u00A3", "GBP"], ["gbp", "GBP"], ["pound", "GBP"], ["pounds", "GBP"], ["quid", "GBP"], ["sterling", "GBP"],
  ["$", "USD"], ["us$", "USD"], ["usd", "USD"], ["dollar", "USD"], ["dollars", "USD"],
  ["\u20AC", "EUR"], ["eur", "EUR"], ["euro", "EUR"], ["euros", "EUR"],
  ["\u00A5", "JPY"], ["jpy", "JPY"], ["yen", "JPY"],
  ["a$", "AUD"], ["au$", "AUD"], ["aud", "AUD"], ["c$", "CAD"], ["ca$", "CAD"], ["cad", "CAD"],
  ["nz$", "NZD"], ["nzd", "NZD"],
]);

/** ISO code for a currency symbol, code or word, or null when unknown (as for "grand"). */
export function currencyCode(token: string | undefined): string | null {
  if (!token) return null;
  return CURRENCIES.get(token.trim().toLowerCase()) ?? null;
}

// ---------------------------------------------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------------------------------------------

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** 1..12 for a month name or abbreviation, or 0 when it is not a month. */
export function monthIndex(name: string): number {
  return MONTHS.indexOf(name.toLowerCase().replace(/\.$/, "").slice(0, 3)) + 1;
}

/** 0 (Sunday) .. 6 (Saturday), or -1. Any case; accepts plurals ("Mondays") and short forms ("Thurs.", "sat"). */
export function weekdayIndex(name: string): number {
  const w = name.toLowerCase().replace(/\.$/, "").replace(/s$/, "");
  return WEEKDAYS.get(w) ?? -1;
}

/** Weekday of a calendar date, or -1 when the date is not valid. */
export function weekdayOf(year: number, month: number, day: number): number {
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return -1;
  return d.getUTCDay();
}

/** A two-digit year to four digits (26 -> 2026, 99 -> 1999). */
export function fullYear(y: number): number {
  if (y >= 100) return y;
  return y < 70 ? 2000 + y : 1900 + y;
}

const UNIT_SINGULAR: ReadonlyMap<string, string> = new Map([
  ["days", "day"], ["weeks", "week"], ["months", "month"], ["years", "year"], ["hours", "hour"], ["fall", "autumn"],
]);

/**
 * Canonical form of a relative date phrase: lowercase, single spaces, number words and "a"/"an" as digits, unit
 * plurals folded. "In two weeks" and "in 2 weeks" both give "in 2 week".
 */
export function relativeKey(phrase: string): string {
  const words = phrase.toLowerCase().split(/\s+/).filter((w) => w.length > 0);
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i] as string;
    const n = NUMBER_WORDS.get(w);
    if (n !== undefined) {
      out.push(String(n));
    } else if ((w === "a" || w === "an") && i + 1 < words.length && words[i + 1] !== "few" && words[i + 1] !== "couple") {
      out.push("1");
    } else {
      out.push(UNIT_SINGULAR.get(w) ?? w);
    }
  }
  return out.join(" ");
}

/** Hours and minutes to a key that ignores am/pm ("3pm", "15:00" and "3:00" all give "3:00"). */
export function timeKey(hours: number, minutes: number): string {
  const h = hours % 12;
  return `${h}:${String(minutes).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------------------------------------------
// Links and emails
// ---------------------------------------------------------------------------------------------------------------

/** Lowercase, no scheme, no "www.", no trailing slash. */
export function normaliseUrl(url: string): string {
  return url
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]{0,15}:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/+$/, "");
}

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase().replace(/^mailto:/, "");
}

// ---------------------------------------------------------------------------------------------------------------
// Proper nouns
// ---------------------------------------------------------------------------------------------------------------

/** Words as the proper-noun matcher sees them. Hyphens and full stops split words; apostrophes do not. */
export const WORD_RE = /[\p{L}\p{N}][\p{L}\p{N}\p{M}]*(?:'[\p{L}\p{M}]+)*/gu;

/** NFC, lowercase, possessive "'s" or trailing "'" removed: "Motily's" -> "motily". */
export function normaliseNameToken(token: string): string {
  return token.normalize("NFC").toLowerCase().replace(/'s$/, "").replace(/'$/, "");
}

/** A trailing "s" dropped, for plural tolerance ("Motilys" and "Motily"). Short words are left alone. */
export function singular(token: string): string {
  return token.length > 3 && token.endsWith("s") && !token.endsWith("ss") ? token.slice(0, -1) : token;
}
