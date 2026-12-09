// Text helpers for style measurement: sentence splitting, word counting, emoji detection. Pure functions.

/** Abbreviations whose full stop never ends a sentence. */
const HARD_ABBREVIATIONS = new Set([
  "mr", "mrs", "ms", "dr", "prof", "sr", "jr", "st", "vs", "cf", "fig", "approx", "dept", "est", "mt", "gen", "sgt",
  "e.g", "i.e", "viz", "ca", "ave", "rd",
]);
/** Abbreviations that can end a sentence: split only when a capital letter follows. */
const SOFT_ABBREVIATIONS = new Set(["etc", "inc", "ltd", "co", "corp", "a.m", "p.m", "am", "pm", "al"]);

const CANDIDATE = /([.!?\u2026]+)(["')\]\u201D\u2019]*)(\s+|$)/gu;

function isUpper(ch: string | undefined): boolean {
  return ch !== undefined && ch !== "" && ch.toLowerCase() !== ch.toUpperCase() && ch === ch.toUpperCase();
}

/** The word that sits just before a full stop, e.g. "e.g" or "Dr". */
function wordBefore(text: string, end: number): string {
  const m = /([\p{L}][\p{L}.]*)$/u.exec(text.slice(Math.max(0, end - 20), end));
  return m?.[1] ?? "";
}

/** Splits one line (no newlines) into sentences. */
function splitLine(line: string): string[] {
  const out: string[] = [];
  let start = 0;
  for (const m of line.matchAll(CANDIDATE)) {
    const run = m[1] ?? "";
    const after = m[3] ?? "";
    const end = m.index + run.length + (m[2] ?? "").length;
    const next = line.slice(end + after.length, end + after.length + 1);
    const atEnd = end + after.length >= line.length;
    let split = true;
    if (!atEnd && run === ".") {
      const word = wordBefore(line, m.index);
      const lower = word.toLowerCase();
      if (HARD_ABBREVIATIONS.has(lower)) split = false;
      else if (lower === "no" && /\d/.test(next)) split = false;
      else if (SOFT_ABBREVIATIONS.has(lower)) split = isUpper(next);
      else if (/^\p{Lu}$/u.test(word) && isUpper(next)) split = false; // initials: "J. Smith"
    } else if (!atEnd && /^(\.{2,}|\u2026)$/.test(run) && next !== "" && !isUpper(next)) {
      split = false; // "well... maybe"
    }
    if (split) {
      out.push(line.slice(start, end));
      start = end + after.length;
    }
  }
  if (start < line.length) out.push(line.slice(start));
  return out.map((s) => s.trim()).filter((s) => s !== "");
}

/**
 * Splits text into sentences. A line break always ends a sentence. Full stops inside decimals, URLs, email
 * addresses, abbreviations (Dr., e.g., etc.) and initials do not.
 */
export function splitSentences(text: string): string[] {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .flatMap((line) => splitLine(line));
}

/** Whitespace-separated tokens that contain at least one letter or digit. Emoji and bare punctuation do not count. */
export function countWords(text: string): number {
  let n = 0;
  for (const token of text.split(/\s+/)) if (/[\p{L}\p{N}]/u.test(token)) n++;
  return n;
}

const EMOJI = /\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F|\p{Regional_Indicator}/u;

export function hasEmoji(text: string): boolean {
  return EMOJI.test(text);
}

/** Counts emoji as a reader sees them: a ZWJ family, a flag or a skin-tone emoji is one. */
export function countEmoji(text: string): number {
  const seg = new Intl.Segmenter("en", { granularity: "grapheme" });
  let n = 0;
  for (const { segment } of seg.segment(text)) if (EMOJI.test(segment)) n++;
  return n;
}

export const STOPWORDS: ReadonlySet<string> = new Set(
  (
    "a about after all also am an and any are as at be been but by can could did do does for from had has have he her " +
    "him his how i i'd i'll i'm i've if in into is it it's its just me more my no not of on one or our out she so some " +
    "than that the their them then there these they this to up us was we were what when which who will with would you " +
    "your yours really very too get got let lets"
  ).split(" "),
);
