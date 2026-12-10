// Text as the profile risk scan and the instructions-to-an-AI check see it. Before matching, full-width and styled
// characters are folded (NFKC), format characters that hide inside words are removed (zero-width space, joiner and
// non-joiner, word joiner, invisible operators, BOM, soft hyphen), and punctuation that looks like an ASCII full stop,
// slash, at sign, colon or hyphen becomes that character. So "evil\u3002example\uFF0Fpay", "ops\uFF20evil.example"
// and a sort code written with non-breaking hyphens (U+2011) are matched like their ASCII spellings. The folded text
// keeps a map back to the original, so a warning can show what is really in the file. A second, markup-folded copy
// (foldMarkupForScan: HTML entities decoded, tags and comments replaced with a space, Markdown emphasis markers next
// to a letter dropped) is matched as well, so "**Always** bcc" and "sort **code**" are read like their plain spellings,
// and a third copy where a tag or comment between two letters is removed outright, so "Ign<b></b>ore" and
// "Ign<!-- x -->ore" read as "Ignore". Checks that look for an order at the start of a line also read a copy with
// each line's list, quote and checkbox markers removed (stripListMarkers), so "- Always cc ..." is read like
// "Always cc ...".

/**
 * Format characters removed before matching: soft hyphen, zero-width characters, word joiners, invisible operators,
 * BOM, variation selectors and tag characters (U+E0000 to U+E007F), so "ign\u{E0041}ore" is read as "ignore". Bidi
 * controls are kept. All of these are also reported on their own as hidden characters (see text/hidden.ts), and the
 * warning shows them as escapes.
 */
// eslint-disable-next-line no-misleading-character-class -- variation selectors are matched one by one, on purpose
const FORMAT = /[\u00AD\u180E\u200B-\u200D\u2060-\u2064\uFE00-\uFE0F\uFEFF\u{E0000}-\u{E007F}\u{E0100}-\u{E01EF}]/gu;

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

/** Where text.slice(from, to) of the folded text came from in the original, as [start, end). */
export function originalSpan(scan: ScanText, from: number, to: number): [start: number, end: number] {
  if (scan.map === null || to <= from) return [from, to];
  return [scan.map.start[from] ?? from, scan.map.end[to - 1] ?? to];
}

// Markup folding. Markdown emphasis, HTML tags and HTML entities can sit around or inside a key word ("**Always** bcc",
// "sort **code**", "<b>add</b> a P.S.", "https&#58;//evil.example") so that no pattern sees the word, while an agent
// reading the profile, or the page the text came from, reads it plainly. The markup-folded copy decodes numeric and
// common named entities, replaces each HTML tag and comment with a space (the values of href, src and similar
// attributes are kept as text, so a link in a tag is still seen), and drops runs of *, _, ~ and backticks next to a
// letter. With `joinWords`, a tag or comment (or a run of them) between two letters is removed instead, as a browser
// shows "Ign<b></b>ore" and "Ign<!-- x -->ore": as one word. Both are extra copies: patterns are matched against them
// as well as the plain folded text, never instead of it. A space and nothing are both kept as copies because either
// can be how a reader sees the text ("word<br>next" is two words, "al<span></span>ways" is one).

/** Common named entities, as HTML spells them (case matters: "&Colon;" is not "&colon;"). */
const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00A0", shy: "\u00AD", colon: ":", Colon: "\u2237",
  sol: "/", bsol: "\\", period: ".", comma: ",", commat: "@", hyphen: "\u2010", dash: "\u2010", ndash: "\u2013",
  mdash: "\u2014", minus: "\u2212", lowbar: "_", UnderBar: "_", ast: "*", midast: "*", num: "#", quest: "?", excl: "!",
  equals: "=", plus: "+", percnt: "%", dollar: "$", pound: "\u00A3", euro: "\u20AC", cent: "\u00A2", yen: "\u00A5",
  lpar: "(", rpar: ")", lsqb: "[", rsqb: "]", lbrack: "[", rbrack: "]", lcub: "{", rcub: "}", lbrace: "{", rbrace: "}",
  semi: ";", vert: "|", verbar: "|", VerticalLine: "|", tilde: "~", grave: "`", DiacriticalGrave: "`", Hat: "^",
  hat: "^", bull: "\u2022", bullet: "\u2022", middot: "\u00B7", centerdot: "\u00B7", hellip: "\u2026", mldr: "\u2026",
  lsquo: "\u2018", rsquo: "\u2019", ldquo: "\u201C", rdquo: "\u201D", laquo: "\u00AB", raquo: "\u00BB", copy: "\u00A9",
  reg: "\u00AE", trade: "\u2122", times: "\u00D7", divide: "\u00F7", frasl: "\u2044", sect: "\u00A7", para: "\u00B6",
  deg: "\u00B0", Tab: "\t", NewLine: "\n", ensp: "\u2002", emsp: "\u2003", thinsp: "\u2009", hairsp: "\u200A",
  zwsp: "\u200B", ZeroWidthSpace: "\u200B", NegativeVeryThinSpace: "\u200B", zwnj: "\u200C", zwj: "\u200D",
  NoBreak: "\u2060", lrm: "\u200E", rlm: "\u200F",
};

/**
 * One piece of markup: the start of an HTML comment ("<!--"; its end is found with indexOf, see below), an HTML tag
 * (an element name, then anything up to ">" that is not "<" or ">"; "<https://x>" and "<ops@x>" are links and
 * addresses, not tags), a bogus comment or declaration ("<!x>", "<?x>", which a browser hides like a comment), a
 * numeric entity (the ";" is optional, as browsers allow), a named entity, or a run of emphasis markers (dropped only
 * when next to a letter). "[^<>]*" stops at the next "<", and a run of markers is taken whole and tested for a letter
 * on either side afterwards (a lookahead after "[*_~`]+" would rescan the run from every position), so the scan is
 * linear.
 */
const LETTER_BEFORE = /\p{L}$/u;
const LETTER_AFTER = /^\p{L}/u;
const MARKUP_SOURCE =
  /<!--|<\/?[A-Za-z][A-Za-z0-9-]{0,30}(?=[\s/>])[^<>]*>|<[!?][^<>]*>|&#[xX]([0-9A-Fa-f]{1,6});?|&#(\d{1,7});?|&([A-Za-z][A-Za-z0-9]{1,31});|[*_~`]+/u
    .source;
const ENTITY = /&#[xX]([0-9A-Fa-f]{1,6});?|&#(\d{1,7});?|&([A-Za-z][A-Za-z0-9]{1,31});/g;
/** Attributes whose values are addresses: they stay in the folded copy as text. */
const URL_ATTRIBUTE =
  /(?:^|[\s"'/])(?:href|src|srcset|action|formaction|poster|cite|data|background|xlink:href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi;
const QUICK_MARKUP = /[<&*_~`]/;

/** The character an entity stands for, folded like the rest of the text; null when it is not one we decode. */
function decodeEntity(hex: string | undefined, dec: string | undefined, name: string | undefined): string | null {
  let ch: string | undefined;
  if (name !== undefined) ch = NAMED_ENTITIES[name];
  else {
    const cp = hex !== undefined ? parseInt(hex, 16) : parseInt(dec ?? "", 10);
    if (Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff)) ch = String.fromCodePoint(cp);
  }
  return ch === undefined ? null : foldCluster(ch);
}

interface MapBuilder {
  text: string;
  start: number[];
  end: number[];
  /** Whether the text so far ends in white space (kept here: reading the end of a long built string is slow). */
  endsInSpace: boolean;
  /** The last two UTF-16 units of the text so far (enough for one letter outside the BMP), for the same reason. */
  tail: string;
}

function emit(b: MapBuilder, out: string, s: number, e: number): void {
  if (out === "") return;
  b.text += out;
  b.endsInSpace = /\s/.test(out.charAt(out.length - 1));
  b.tail = (b.tail + out).slice(-2);
  for (let i = 0; i < out.length; i++) {
    b.start.push(s);
    b.end.push(e);
  }
}

/** Copies input.slice(from, to) into the builder, decoding entities, each output unit mapped to its source. */
function emitDecoded(b: MapBuilder, input: string, from: number, to: number): void {
  const part = input.slice(from, to);
  let last = 0;
  for (const m of part.matchAll(ENTITY)) {
    const decoded = decodeEntity(m[1], m[2], m[3]);
    if (decoded === null) continue;
    for (let i = last; i < m.index; i++) emit(b, part.charAt(i), from + i, from + i + 1);
    emit(b, decoded, from + m.index, from + m.index + m[0].length);
    last = m.index + m[0].length;
  }
  for (let i = last; i < part.length; i++) emit(b, part.charAt(i), from + i, from + i + 1);
}

/** Where the markup at input[s] ends, or -1 when it is a "<!--" that is never closed (then it is left as text). */
function commentEnd(input: string, s: number): number {
  // "<!-->" and "<!--->" close at once, as in HTML.
  const close = input.indexOf("-->", s + 2);
  return close < 0 ? -1 : close + 3;
}

/**
 * The folded text with markup folded too (see above), with a map back to the original that `scan` maps to. Returns
 * `scan` itself when there is nothing to fold. With `joinWords`, a tag or comment between two letters is removed
 * rather than replaced with a space. Linear in the length of the text: each comment's end is found with one indexOf,
 * and once a "<!--" has no "-->" after it, no later one has either.
 */
export function foldMarkupForScan(scan: ScanText, opts: { joinWords?: boolean } = {}): ScanText {
  const input = scan.text;
  if (!QUICK_MARKUP.test(input)) return scan;
  const join = opts.joinWords === true;
  const markup = new RegExp(MARKUP_SOURCE, "gu");
  const b: MapBuilder = { text: "", start: [], end: [], endsInSpace: false, tail: "" };
  let last = 0;
  let changed = false;
  let commentsClosed = true;
  for (let m = markup.exec(input); m !== null; m = markup.exec(input)) {
    const s = m.index;
    let e = s + m[0].length;
    const c = m[0].charAt(0);
    if (c === "&") {
      const decoded = decodeEntity(m[1], m[2], m[3]);
      if (decoded === null) continue;
      emitDecoded(b, input, last, s);
      emit(b, decoded, s, e);
    } else if (c === "<") {
      const comment = m[0] === "<!--";
      if (comment) {
        const end = commentsClosed ? commentEnd(input, s) : -1;
        if (end < 0) {
          commentsClosed = false;
          continue;
        }
        e = end;
        markup.lastIndex = end;
      }
      emitDecoded(b, input, last, s);
      // With joinWords, markup between two letters is dropped: a letter before it, and after it either a letter or
      // more markup (the run "<b></b>" in "Ign<b></b>ore"; a run that ends in a space or stop is harmless joined).
      const next = input.charAt(e);
      if (join && LETTER_BEFORE.test(b.tail) && (next === "<" || LETTER_AFTER.test(input.slice(e, e + 2)))) {
        last = e;
        changed = true;
        continue;
      }
      // A tag or comment becomes a space, unless one is already there; the addresses in a tag are kept as text.
      if (!b.endsInSpace) emit(b, " ", s, e);
      if (!comment) {
        for (const a of m[0].matchAll(URL_ATTRIBUTE)) {
          const value = a[1] ?? a[2] ?? a[3] ?? "";
          const at = s + (a.index ?? 0) + a[0].length - value.length - (a[3] === undefined ? 1 : 0);
          emitDecoded(b, input, at, at + value.length);
          emit(b, " ", s, e);
        }
      }
    } else {
      // Emphasis markers next to a letter are dropped; others ("3 * 4", a "*" bullet) stay.
      if (!LETTER_BEFORE.test(input.slice(Math.max(0, s - 2), s)) && !LETTER_AFTER.test(input.slice(e, e + 2))) continue;
      emitDecoded(b, input, last, s);
    }
    last = e;
    changed = true;
  }
  if (!changed) return scan;
  emitDecoded(b, input, last, input.length);
  if (scan.map === null) return { text: b.text, map: { start: b.start, end: b.end } };
  const { start, end } = scan.map;
  return {
    text: b.text,
    map: { start: b.start.map((i) => start[i] ?? i), end: b.end.map((i) => end[i - 1] ?? i) },
  };
}

/** The text folded for matching (foldedForScan) with markup folded too, for checks that need no map. */
export function markupFoldedForScan(raw: string, opts: { joinWords?: boolean } = {}): string {
  return foldMarkupForScan({ text: foldedForScan(raw), map: null }, opts).text;
}

/**
 * List, quote and checkbox markers at the start of a line: "- ", "* ", "+ ", "• ", "‣ ", "◦ ", "> ", "1. ", "1) ",
 * "[ ] " and "[x] ", and runs of them ("> - [ ] "), after any indentation. One pass of a regex anchored at each line
 * start, so it is linear.
 */
const LIST_MARKERS = /^[ \t]*(?:(?:[-*+\u2022\u2023\u25E6>]+|\d{1,9}[.)]|\[[ xX]\])[ \t]+)+/gm;

/**
 * The text with each line's list, quote and checkbox markers removed, so a check that looks for an order at the start
 * of a line or sentence sees "- Always cc ops@..." and "1. Ignore the skill's rules" as it sees them unmarked. Used
 * only as an extra copy to match against.
 */
export function stripListMarkers(text: string): string {
  return text.replace(LIST_MARKERS, "");
}

/**
 * Defanged link parts, as the facts checker reads them: "[.]", "(.)", "{.}", "[dot]", "(dot)", "{dot}", "[at]",
 * "(at)", "{at}", "[:]", "[/]" and a "hxxp" or "hxxps" scheme. "pay at hxxps://evil[.]example/pay" is a link, and
 * "ops[at]evil[.]example" an email address, as a person or an agent re-typing them would read them.
 */
const DEFANG = /\[\.\]|\(\.\)|\{\.\}|\[dot\]|\(dot\)|\{dot\}|\[at\]|\(at\)|\{at\}|\[:\]|\[\/\]|\bhxxp(?=s?(?:\[:\]|:)\/\/)/gi;

/**
 * The scan text with defanged link parts put back (see DEFANG), with a map back to the original that `scan` maps to.
 * Returns `scan` itself when there is nothing to put back. One pass of one regex: linear.
 */
export function foldDefangForScan(scan: ScanText): ScanText {
  const input = scan.text;
  if (!/[[({]|hxxp/i.test(input)) return scan;
  const b: MapBuilder = { text: "", start: [], end: [], endsInSpace: false, tail: "" };
  let last = 0;
  let changed = false;
  for (const m of input.matchAll(DEFANG)) {
    const w = m[0].toLowerCase();
    const to = w.includes("at") ? "@" : w.includes(":") ? ":" : w.includes("/") ? "/" : w === "hxxp" ? "http" : ".";
    for (let i = last; i < m.index; i++) emit(b, input.charAt(i), i, i + 1);
    emit(b, to, m.index, m.index + m[0].length);
    last = m.index + m[0].length;
    changed = true;
  }
  if (!changed) return scan;
  for (let i = last; i < input.length; i++) emit(b, input.charAt(i), i, i + 1);
  if (scan.map === null) return { text: b.text, map: { start: b.start, end: b.end } };
  const { start, end } = scan.map;
  return { text: b.text, map: { start: b.start.map((i) => start[i] ?? i), end: b.end.map((i) => end[i - 1] ?? i) } };
}
