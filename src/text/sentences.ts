// The one sentence splitter and the one word count, shared by the profile builder (src/profile/stats.ts) and the
// tell checker (src/tells/). Both must measure sentences the same way, or a profile's sentences.max_words would
// mean something different to the checker that enforces it. Pure functions; every regex is linear time.

export interface Span {
  /** UTF-16 offset of the first character (inclusive). */
  start: number;
  /** UTF-16 offset after the last character (exclusive). */
  end: number;
  text: string;
}

// A URL or path never ends in sentence punctuation: "see https://x.io/a." ends the sentence after the link.
export const URL_RE = /(?<![\w/])(?:https?:\/\/|www\.)[^\s<>"'`]*[^\s<>"'`.,;:!?)\]]/gi;
export const EMAIL_RE = /(?<![\w.+-])[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
/** Bare domains such as example.com or motily.app/about. The lookbehind keeps it linear. */
export const DOMAIN_RE =
  /(?<![\w@./-])[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:com|co|uk|org|net|io|ai|app|dev|me|so|xyz|gov|edu)(?![\w-])(?:\/(?:[^\s<>"'`]*[^\s<>"'`.,;:!?)\]])?)?/gi;

function maskWith(s: string, re: RegExp): string {
  re.lastIndex = 0;
  return s.replace(re, (m: string) => "x".repeat(m.length));
}

/** URLs, email addresses and bare domains replaced by same-length runs of "x", so their dots never end a sentence. */
export function maskLinks(text: string): string {
  return maskWith(maskWith(maskWith(text, URL_RE), EMAIL_RE), DOMAIN_RE);
}

/** Abbreviations that never end a sentence. Lower case, without the final dot. */
const NEVER_END = new Set([
  "mr", "mrs", "ms", "mx", "dr", "prof", "st", "mt", "vs", "v", "e.g", "i.e", "eg", "ie", "cf", "viz", "approx", "fig",
  "vol", "dept", "ref", "rev", "hon", "capt", "lt", "col", "gen", "sgt", "jan", "feb", "mar", "apr", "jun", "jul",
  "aug", "sep", "sept", "oct", "nov", "dec",
]);
/** Abbreviations that end a sentence only when the next word starts with a capital letter. */
const MAYBE_END = new Set([
  "etc", "a.m", "p.m", "am", "pm", "u.k", "u.s", "u.s.a", "inc", "ltd", "co", "corp", "jr", "sr", "plc", "llc", "al",
  "ca", "est", "ave", "rd",
]);

export const TERMINATORS: ReadonlySet<string> = new Set([".", "!", "?", "…"]);
const CLOSERS = new Set(['"', "'", "’", "”", ")", "]", "*", "_"]);

export function isSpace(ch: string | undefined): boolean {
  return ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f" || ch === "\v" || ch === " ";
}
function isUpper(ch: string | undefined): boolean {
  return ch !== undefined && ch !== ch.toLowerCase() && ch === ch.toUpperCase();
}
function isLower(ch: string | undefined): boolean {
  return ch !== undefined && ch !== ch.toUpperCase() && ch === ch.toLowerCase();
}

function nextNonSpace(s: string, from: number): { ch: string | undefined; crossedNewline: boolean; lastNewline: number } {
  let i = from;
  let lastNewline = -1;
  while (i < s.length && isSpace(s[i])) {
    if (s[i] === "\n") lastNewline = i;
    i++;
  }
  return { ch: s[i], crossedNewline: lastNewline !== -1, lastNewline };
}

/** Whether a "." at dotIndex ends the sentence, given what comes before and after. */
function dotEnds(s: string, dotIndex: number, after: number): boolean {
  let k = dotIndex;
  while (k > 0 && !isSpace(s[k - 1]) && s[k - 1] !== "(" && s[k - 1] !== "[" && s[k - 1] !== '"') k--;
  const tok = s.slice(k, dotIndex).toLowerCase();
  const next = nextNonSpace(s, after);
  if (next.ch === undefined || next.crossedNewline) return true;
  if (NEVER_END.has(tok)) return false;
  if (tok === "no" && next.ch >= "0" && next.ch <= "9") return false;
  if (MAYBE_END.has(tok)) return isUpper(next.ch);
  // A single capital letter is an initial (J. Smith), unless it is "I".
  if (tok.length === 1 && isUpper(s[k]) && s[k] !== "I" && isUpper(next.ch)) return false;
  // Dotted initialisms not in the lists (U.N., p.s.): end only before a capital.
  if (/^[a-z](?:\.[a-z])+$/.test(tok)) return isUpper(next.ch);
  return true;
}

/**
 * Splits text into sentence spans. Pass text whose links are masked (maskLinks), so dots inside URLs and emails are
 * gone. Handles abbreviations (e.g., i.e., Mr., Dr., U.K.), decimals, ellipses, closing quotes and brackets, and line
 * breaks: a blank line always ends a sentence, and a single line break ends one unless it looks like a hard-wrapped
 * line (a line of 40 or more characters that does not end in punctuation, followed by a line starting in lower case).
 */
export function sentenceSpans(s: string): Span[] {
  const out: Span[] = [];
  let start = 0;
  const push = (end: number): void => {
    let a = start;
    let b = end;
    while (a < b && isSpace(s[a])) a++;
    while (b > a && isSpace(s[b - 1])) b--;
    if (b > a) out.push({ start: a, end: b, text: s.slice(a, b) });
    start = end;
  };
  let lineStart = 0;
  let i = 0;
  while (i < s.length) {
    const ch = s[i] as string;
    if (ch === "\n") {
      const next = nextNonSpace(s, i + 1);
      const blank = next.crossedNewline || next.ch === undefined;
      let p = i;
      while (p > lineStart && isSpace(s[p - 1])) p--;
      const prev = s[p - 1];
      const lineLen = p - lineStart;
      const wrapped = !blank && lineLen >= 40 && prev !== undefined && /[\p{L}\p{N},]/u.test(prev) && isLower(next.ch);
      if (!wrapped) push(i + 1);
      if (blank && next.lastNewline !== -1) {
        // Skip the whole run of blank lines at once, so a long run of newlines stays linear.
        i = next.lastNewline + 1;
      } else i++;
      lineStart = i;
      continue;
    }
    if (TERMINATORS.has(ch)) {
      let j = i;
      let dots = 0;
      let other = false;
      while (j < s.length && TERMINATORS.has(s[j] as string)) {
        if (s[j] === ".") dots++;
        else other = true;
        j++;
      }
      while (j < s.length && CLOSERS.has(s[j] as string)) j++;
      if (j >= s.length || isSpace(s[j])) {
        let ends: boolean;
        const run = s.slice(i, j);
        if (other && !run.includes("…")) ends = true;
        else if (dots >= 2 || run.includes("…")) {
          const next = nextNonSpace(s, j);
          ends = next.ch === undefined || next.crossedNewline || isUpper(next.ch);
        } else ends = dotEnds(s, i, j);
        if (ends) push(j);
      }
      i = j;
      continue;
    }
    i++;
  }
  push(s.length);
  return out;
}

/** Splits plain text into sentences (strings), masking links first. Same rules as sentenceSpans. */
export function splitSentences(text: string): string[] {
  const t = text.replace(/\r\n?/g, "\n");
  return sentenceSpans(maskLinks(t)).map((sp) => t.slice(sp.start, sp.end));
}

/**
 * Words in a sentence, as both the profile builder and the sentence-length rule count them: whitespace-separated
 * tokens with at least one letter or digit. Emoji and bare punctuation do not count; "e.g.", "3.5" and a link are one.
 */
export function countWords(text: string): number {
  let n = 0;
  for (const token of text.split(/\s+/)) if (/[\p{L}\p{N}]/u.test(token)) n++;
  return n;
}
