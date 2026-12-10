// Canonical forms so that equivalent claims compare equal: "£170k" and "£170,000", "60%" and "sixty per cent",
// "#1" and "number one", "Motily's" and "Motily", "https://www.motily.app/" and "motily.app".
//
// Nothing in here evaluates its input. Every function is a plain string or number transform.

import { domainToASCII } from "node:url";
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
 * NFKC (full-width "\uFF14\uFF18\uFF15\uFF10" is "4850", styled and ligature letters are plain ones), decimal digits of
 * every other script folded to ASCII (Arabic-Indic "\u0664\u0668\u0665\u0660" is "4850"), and lookalike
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
  /**
   * The prepared text with HTML character references decoded ("&#39;", "&#x3A;", "&amp;", "&nbsp;", "&rsquo;" ...),
   * each decoded character folded as `text` folds it (a non-breaking space is a space). Links are read on it too, so
   * "https&#58;//evil.example" is a link. Equal to `text` when the text holds no "&". `decodedMap[i]` and
   * `decodedEnd[i]` are the [start, end) offsets in `text` of decoded character i (empty when decoded === text).
   */
  decoded: string;
  decodedMap: Int32Array;
  decodedEnd: Int32Array;
  /**
   * The flat reading with markup folded: character references decoded (as `decoded`), every HTML tag or comment
   * replaced by a space (an href or src value kept as text), and every run of "*", "_", "~" or backticks next to a
   * letter or digit dropped, so "I'll **pay**", "I'll <b>pay</b>", "I&#39;ll pay", "I'll&nbsp;pay" and "I _approve_"
   * read as plain words. Phrases are read on it as on `flat`. Equal to `flat` when the text holds none of those
   * characters. `markupMap[i]` and `markupEnd[i]` are the [start, end) offsets in `text` of markup character i (empty
   * when markup === flat; see markupSpan).
   */
  markup: string;
  markupMap: Int32Array;
  markupEnd: Int32Array;
  /**
   * The markup reading again, but with a tag or comment (or a run of them) that sits between two letters, or between
   * a letter and an apostrophe, removed instead of read as a space: "I<b>'ll</b> send" is "I'll send" and
   * "s<i></i>end" is "send". Phrases are read on it as on `markup`. Equal to `markup` when no tag sits inside a word.
   * `joinedMap[i]` and `joinedEnd[i]` are the [start, end) offsets in `text` of joined character i (empty when
   * joined === markup; see joinedSpan).
   */
  joined: string;
  joinedMap: Int32Array;
  joinedEnd: Int32Array;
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

const DECIMAL = /^\p{Nd}$/u;
const digitCache = new Map<number, string | null>();

/**
 * The ASCII digit for a decimal digit of another script (Arabic-Indic "\u0664" is "4", Devanagari "\u0967" is "1"),
 * or null for anything else. Unicode puts each script's digits 0 to 9 in a run of ten, so the value is the offset in
 * its run of decimal digits, modulo 10.
 */
function asciiDigit(code: number): string | null {
  if (code < 0x660) return null;
  let out = digitCache.get(code);
  if (out === undefined) {
    out = null;
    if (DECIMAL.test(String.fromCodePoint(code))) {
      let start = code;
      while (start > 0 && code - start < 200 && DECIMAL.test(String.fromCodePoint(start - 1))) start--;
      out = String((code - start) % 10);
    }
    if (digitCache.size < 4096) digitCache.set(code, out);
  }
  return out;
}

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
    // A decimal digit of another script is its ASCII digit: "\u0664\u0668\u0665\u0660" is "4850".
    const digit = asciiDigit(code);
    if (digit !== null) {
      out.push(digit);
      map.push(i);
      if (code > 0xffff) i++;
      continue;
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
  const base = { original, text, map: Int32Array.from(map), lookalikes, flat, flatMap };
  return { ...base, ...markupReadings(text, flat) };
}

// ---------------------------------------------------------------------------------------------------------------
// Markup
// ---------------------------------------------------------------------------------------------------------------

const EMPTY = new Int32Array(0);

/** Named character references read as text: the common ones, and every one that writes punctuation or a space. */
const NAMED_ENTITIES: ReadonlyMap<string, string> = new Map([
  ["amp", "&"], ["lt", "<"], ["gt", ">"], ["quot", '"'], ["apos", "'"], ["nbsp", " "], ["ensp", " "],
  ["emsp", " "], ["thinsp", " "], ["hairsp", " "], ["numsp", " "], ["puncsp", " "], ["mediumspace", " "],
  ["newline", "\n"], ["tab", "\t"], ["ndash", "-"], ["mdash", "-"], ["dash", "-"], ["hyphen", "-"],
  ["minus", "-"], ["lsquo", "'"], ["rsquo", "'"], ["sbquo", "'"], ["ldquo", '"'], ["rdquo", '"'],
  ["bdquo", '"'], ["laquo", '"'], ["raquo", '"'], ["prime", "'"], ["hellip", "…"], ["pound", "£"],
  ["euro", "€"], ["dollar", "$"], ["yen", "¥"], ["cent", "¢"], ["copy", "©"], ["reg", "®"],
  ["trade", "™"], ["middot", "·"], ["bull", "•"], ["colon", ":"], ["sol", "/"], ["bsol", "\\"],
  ["period", "."], ["comma", ","], ["excl", "!"], ["quest", "?"], ["num", "#"], ["percnt", "%"], ["lpar", "("],
  ["rpar", ")"], ["lsqb", "["], ["rsqb", "]"], ["lbrack", "["], ["rbrack", "]"], ["lcub", "{"], ["rcub", "}"],
  ["commat", "@"], ["lowbar", "_"], ["ast", "*"], ["midast", "*"], ["grave", "`"], ["tilde", "~"], ["equals", "="],
  ["plus", "+"], ["semi", ";"], ["verbar", "|"], ["vert", "|"], ["Hat", "^"],
  ["shy", "­"], ["zwj", "‍"], ["zwnj", "‌"], ["lrm", "‎"], ["rlm", "‏"],
  ["NoBreak", "⁠"], ["ZeroWidthSpace", "​"], ["NewLine", "\n"], ["Tab", "\t"],
]);
/** The legacy names a browser also decodes without the closing ";" ("&amp", "&nbsp"). */
const LEGACY_ENTITIES: ReadonlySet<string> = new Set(["amp", "lt", "gt", "quot", "nbsp", "copy", "reg", "pound", "cent", "yen"]);

// A character reference: decimal, hexadecimal or named (the ";" may be missing, as browsers allow).
const ENTITY_RE = /&(?:#(?:[xX]([0-9a-fA-F]{1,6})|(\d{1,7}))(;?)|([A-Za-z][A-Za-z0-9]{1,31})(;?))/y;
// An HTML tag or comment: "<b>", "</a>", '<a href="...">', "<!-- ... -->". Bounded, and it stops at the next "<".
const TAG_RE = /<(?:!--[^]{0,4000}?-->|\/?[A-Za-z][A-Za-z0-9-]{0,30}(?:[\s/][^<>]{0,2000})?>)/y;
const LINK_ATTR_RE = /(?:^|[\s"'/])(?:href|src)[ \t\n]*=[ \t\n]*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi;
const EMPHASIS = /[*_~`]/;
const ALNUM = /[\p{L}\p{N}]/u;

/** One decoded character as prepare folds it: dropped (null), folded (a space, a quote) or as NFKC gives it. */
function foldDecoded(ch: string): string | null {
  const code = ch.codePointAt(0) as number;
  if (dropped(code)) return null;
  return FOLD.get(ch) ?? (code >= 0xa0 && code <= 0xffff && SPACE_SEPARATOR.test(ch) ? " " : nfkc(ch));
}

/** The decoded character of the reference at `at` and the reference's length, or null when there is none. */
function entityAt(text: string, at: number): { ch: string | null; len: number } | null {
  ENTITY_RE.lastIndex = at;
  const m = ENTITY_RE.exec(text);
  if (!m) return null;
  if (m[1] !== undefined || m[2] !== undefined) {
    const code = m[1] !== undefined ? parseInt(m[1], 16) : parseInt(m[2] as string, 10);
    // An invalid code point is U+FFFD, as in a browser.
    const ch = code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : "�";
    return { ch: foldDecoded(ch), len: m[0].length };
  }
  const name = m[4] as string;
  const value = m[5] === ";" ? (NAMED_ENTITIES.get(name) ?? NAMED_ENTITIES.get(name.toLowerCase())) : undefined;
  if (value !== undefined) return { ch: foldDecoded(value), len: m[0].length };
  // A legacy name with no ";" is decoded as a browser does, also when letters follow it ("&nbsppay" is " pay").
  const lower = name.toLowerCase();
  for (const legacy of LEGACY_ENTITIES) {
    if (lower.startsWith(legacy)) return { ch: foldDecoded(NAMED_ENTITIES.get(legacy) as string), len: 1 + legacy.length };
  }
  return null;
}

/** A string with, for each of its characters, the [start, end) it came from in `text` (null: the identity map). */
interface Mapped {
  s: string;
  start: Int32Array | null;
  end: Int32Array | null;
}

/**
 * `text` with character references decoded, each character mapped to its [start, end) in `text`. A decoded text is
 * never longer than its input (a reference is at least 3 characters and decodes to at most 2).
 */
function decodeEntities(text: string): Mapped {
  const out: string[] = [];
  const start = new Int32Array(text.length);
  const end = new Int32Array(text.length);
  let n = 0;
  for (let i = 0; i < text.length; ) {
    if (text[i] === "&") {
      const e = entityAt(text, i);
      if (e) {
        if (e.ch !== null) {
          for (const c of e.ch) {
            out.push(c);
            start[n] = i;
            end[n] = i + e.len;
            n++;
          }
        }
        i += e.len;
        continue;
      }
    }
    out.push(text[i] as string);
    start[n] = i;
    end[n] = i + 1;
    n++;
    i++;
  }
  return { s: out.join(""), start: start.subarray(0, n), end: end.subarray(0, n) };
}

/**
 * Tags replaced by a space (href and src values kept) and emphasis marks next to a letter or digit dropped. Never
 * longer than its input: a tag of n characters gives at most n (its link values, each with a space after it). With
 * `join`, a run of tags or comments with a letter on one side and a letter or an apostrophe on the other is removed
 * instead ("I<b>'ll", "s<i></i>end"; see Prepared.joined).
 */
function foldMarkup(d: Mapped, join = false): Mapped {
  const text = d.s;
  const out: string[] = [];
  const start = new Int32Array(text.length);
  const end = new Int32Array(text.length);
  let n = 0;
  const from = (k: number): number => (d.start ? (d.start[k] as number) : k);
  const to = (k: number): number => (d.end ? (d.end[k] as number) : k + 1);
  const push = (c: string, s: number, e: number): void => {
    out.push(c);
    start[n] = s;
    end[n] = e;
    n++;
  };
  let runChecked = 0;
  for (let i = 0; i < text.length; ) {
    const c = text[i] as string;
    if (c === "<") {
      if (join && i >= runChecked) {
        // A run of tags inside a word: "s<i></i>end", "I<b>'ll". A run that is not is read tag by tag below, and is
        // not scanned again for each of its tags (runChecked), so this stays linear.
        let j = i;
        for (;;) {
          TAG_RE.lastIndex = j;
          const t = text[j] === "<" ? TAG_RE.exec(text) : null;
          if (!t) break;
          j += t[0].length;
        }
        const prev = text[i - 1];
        const next = text[j];
        if (j > i && prev !== undefined && next !== undefined && inWord(prev, next)) {
          i = j;
          continue;
        }
        runChecked = j;
      }
      TAG_RE.lastIndex = i;
      const m = TAG_RE.exec(text);
      if (m) {
        const tagEnd = i + m[0].length;
        const s0 = from(i);
        const e0 = to(tagEnd - 1);
        push(" ", s0, e0);
        if (!m[0].startsWith("<!--")) {
          for (const a of m[0].matchAll(LINK_ATTR_RE)) {
            const value = a[1] ?? a[2] ?? a[3] ?? "";
            if (value === "") continue;
            const at = i + (a.index as number) + a[0].length - value.length - (a[3] === undefined ? 1 : 0);
            for (let k = 0; k < value.length; k++) push(value[k] as string, from(at + k), to(at + k));
            push(" ", s0, e0);
          }
        }
        i = tagEnd;
        continue;
      }
    }
    if (EMPHASIS.test(c)) {
      let j = i;
      while (j < text.length && EMPHASIS.test(text[j] as string)) j++;
      const prev = text[i - 1];
      const next = text[j];
      if ((prev !== undefined && ALNUM.test(prev)) || (next !== undefined && ALNUM.test(next))) {
        i = j;
        continue;
      }
      for (let k = i; k < j; k++) push(text[k] as string, from(k), to(k));
      i = j;
      continue;
    }
    push(c, from(i), to(i));
    i++;
  }
  return { s: out.join(""), start: start.subarray(0, n), end: end.subarray(0, n) };
}

const LETTER = /^\p{L}$/u;

/** A letter on one side and a letter or an apostrophe on the other: a tag between them is inside a word. */
function inWord(prev: string, next: string): boolean {
  const a = LETTER.test(prev);
  const b = LETTER.test(next);
  return (a && b) || (a && next === "'") || (prev === "'" && b);
}

const MARKUP_CHARS = /[&<*_~`]/;

type MarkupFields = "decoded" | "decodedMap" | "decodedEnd" | "markup" | "markupMap" | "markupEnd" | "joined" | "joinedMap" | "joinedEnd";

/** A folded markup text flattened, with its map and end arrays into `text` (empty when it equals `flat`). */
function flatFolded(folded: Mapped, flat: string): { s: string; map: Int32Array; end: Int32Array } {
  // A lookalike letter written as a character reference ("p&#1072;y") is folded as one written directly (same length).
  const { flat: out, flatMap: fm } = flatten(foldLookalikes(folded.s).text);
  if (out === flat) return { s: out, map: EMPTY, end: EMPTY };
  const map = new Int32Array(out.length);
  const end = new Int32Array(out.length);
  for (let i = 0; i < out.length; i++) {
    const k = fm[i] as number;
    map[i] = folded.start?.[k] ?? k;
    end[i] = folded.end?.[k] ?? k + 1;
  }
  return { s: out, map, end };
}

/** The decoded, markup and joined readings of a prepared text (see Prepared.decoded, .markup and .joined). */
function markupReadings(text: string, flat: string): Pick<Prepared, MarkupFields> {
  const none = {
    decoded: text,
    decodedMap: EMPTY,
    decodedEnd: EMPTY,
    markup: flat,
    markupMap: EMPTY,
    markupEnd: EMPTY,
    joined: flat,
    joinedMap: EMPTY,
    joinedEnd: EMPTY,
  };
  if (!MARKUP_CHARS.test(text)) return none;
  const dec: Mapped = text.includes("&") ? decodeEntities(text) : { s: text, start: null, end: null };
  const decodedSame = dec.s === text;
  const input: Mapped = decodedSame ? { s: text, start: null, end: null } : dec;
  const markup = flatFolded(foldMarkup(input), flat);
  const joinedFold = dec.s.includes("<") ? foldMarkup(input, true) : null;
  const joined = joinedFold ? flatFolded(joinedFold, flat) : markup;
  if (markup.s === flat && joined.s === flat && decodedSame) return none;
  const joinedSame = joined.s === markup.s;
  return {
    decoded: decodedSame ? text : dec.s,
    decodedMap: decodedSame || !dec.start ? EMPTY : dec.start,
    decodedEnd: decodedSame || !dec.end ? EMPTY : dec.end,
    markup: markup.s,
    markupMap: markup.map,
    markupEnd: markup.end,
    joined: joined.s,
    joinedMap: joinedSame ? markup.map : joined.map,
    joinedEnd: joinedSame ? markup.end : joined.end,
  };
}

/** A span [start, end) of Prepared.joined as a span of Prepared.text. */
export function joinedSpan(p: Prepared, start: number, end: number): [number, number] {
  if (p.joined === p.markup) return markupSpan(p, start, end);
  if (p.joined === p.flat) return flatSpan(p, start, end);
  const s = p.joinedMap[start] ?? p.text.length;
  const e = end > start ? (p.joinedEnd[end - 1] ?? p.text.length) : s;
  return [s, e];
}

/**
 * The distinct readings phrases are matched on: the prepared text, its flat reading, its markup reading and its
 * joined reading (see Prepared), each once.
 */
export function phraseReadings(p: Prepared): string[] {
  return [...new Set([p.text, p.flat, p.markup, p.joined])];
}

/** A span [start, end) of Prepared.markup as a span of Prepared.text. */
export function markupSpan(p: Prepared, start: number, end: number): [number, number] {
  if (p.markup === p.flat) return flatSpan(p, start, end);
  const s = p.markupMap[start] ?? p.text.length;
  const e = end > start ? (p.markupEnd[end - 1] ?? p.text.length) : s;
  return [s, e];
}

/** A span [start, end) of Prepared.decoded as a span of Prepared.text. */
export function decodedSpan(p: Prepared, start: number, end: number): [number, number] {
  if (p.decoded === p.text) return [start, end];
  const s = p.decodedMap[start] ?? p.text.length;
  const e = end > start ? (p.decodedEnd[end - 1] ?? p.text.length) : s;
  return [s, e];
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

/**
 * Lowercase, no scheme (nor the "//" of a protocol-relative link), no "www.", no trailing slash, and a host with
 * Unicode labels in its "xn--" form, so "b\u00FCcher.de" and "xn--bcher-kva.de" are the same link.
 */
export function normaliseUrl(url: string): string {
  const s = url
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]{0,15}:\/\//, "")
    .replace(/^\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/+$/, "");
  const cut = s.search(/[/?#:]/);
  const host = cut < 0 ? s : s.slice(0, cut);
  if (!/[^\p{ASCII}]/u.test(host)) return s;
  const ascii = domainToASCII(host);
  return ascii === "" ? s : `${ascii.replace(/^www\./, "")}${cut < 0 ? "" : s.slice(cut)}`;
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
