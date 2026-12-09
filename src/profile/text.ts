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

// ---------------------------------------------------------------------------------------------------------------
// Line shapes: list items, table rows and signature lines. Used to keep style measurement on prose only and to cut
// signature blocks from mail. All patterns are bounded, so matching is linear.
// ---------------------------------------------------------------------------------------------------------------

/** "1. x", "1) x", "a) x", "- x", "* x", "\u2022 x" and similar bullets. */
const LIST_ITEM = /^(?:(?:\d{1,3}[.)]|[a-z]\)|\(\d{1,3}\)|\(?[ivx]{1,4}\)|[-*+\u2013])\s+\S|[\u2022\u2023\u25E6\u2043\u2219\u25AA\u25CF]\s*\S)/u;

export function isListItem(line: string): boolean {
  const t = line.trim();
  // "-- " signature separators and "---" rules are not bullets.
  if (/^-{2,}/.test(t)) return false;
  return LIST_ITEM.test(t);
}

/** A row of a table: two or more "|" cells, a markdown rule, or tab-separated cells. */
export function isTableRow(line: string): boolean {
  if (/\t\S*\t/.test(line) || /\S\t+\S.*\t/.test(line)) return true;
  const t = line.trim();
  if (/^\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?$/.test(t)) return true;
  let pipes = 0;
  for (const ch of t) if (ch === "|") pipes++;
  // "site | email | link" is a signature, not a table: callers check signatures first where it matters.
  return pipes >= 2 || (pipes === 1 && (t.startsWith("|") || t.endsWith("|")));
}

/** True when the line ends a sentence: ". ! ? \u2026", allowing closing quotes or brackets after it. */
export function endsWithSentencePunctuation(line: string): boolean {
  return /[.!?\u2026]["')\]\u201D\u2019]*$/u.test(line.trim());
}

const TITLE_WORDS =
  "founder|co-founder|cofounder|ceo|cto|coo|cfo|cmo|cpo|chief|director|manager|head|partner|president|vp|lead|engineer|" +
  "consultant|associate|analyst|owner|chair|chairman|chairwoman|chairperson|secretary|officer|designer|developer|" +
  "intern|advisor|adviser|recruiter|producer|editor|executive|principal|researcher|scientist|specialist|coordinator|" +
  "administrator|assistant|representative|operations|marketing|sales|strategy|product|growth|investor|student|" +
  "fellow|trustee|board member|managing|md|gm";
const TITLE_LINE = new RegExp(`(?<![\\p{L}])(?:${TITLE_WORDS})(?![\\p{L}])`, "iu");
const CONTACT_START =
  /^(?:(?:registered (?:office|address|in)|company (?:number|no|reg)|reg(?:istered)? (?:no|number)|vat (?:number|no|reg)|address|office|telephone|phone|mobile|cell|email|e-mail|web|website|site|linkedin|twitter|instagram|facebook|github|x|t|m|e|w|p|f)\s*:|(?:tel|mob|fax|ph)\.?\s*[:+(\d])|^(?:registered (?:office|address|in)|company (?:number|no)|vat (?:number|no))(?![\p{L}])/iu;
const SOCIAL = /(?<![\p{L}])(?:linkedin|twitter|instagram|facebook|tiktok|youtube|github|app store|google play|substack|medium)(?![\p{L}])/iu;
const LINKISH = /:\/\/|www\.|\]\(|(?<![\p{L}\p{N}])[\p{L}\p{N}-]{1,63}\.(?:com|co\.uk|org|org\.uk|net|io|app|ai|dev|co|uk|me|xyz|health|tech|shop|store|eu|de|fr)(?![\p{L}\p{N}])/iu;
const POSTCODE_LIKE = /(?<![\p{L}\p{N}])[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}(?![\p{L}\p{N}])/u;
const STREET_LIKE =
  /(?<![\p{L}])\d{1,4}[A-Za-z]?(?:[-\u2013]\d{1,4}[A-Za-z]?)?,? [\p{L}' -]{1,40}(?:street|st|road|rd|lane|ln|avenue|ave|close|drive|way|place|square|gardens|crescent|court|terrace|mews|hill|row|walk|grove|park|parade|wharf|yard)(?![\p{L}])/iu;

function digitCount(s: string): number {
  let n = 0;
  for (const ch of s) if (ch >= "0" && ch <= "9") n++;
  return n;
}

/**
 * A line that only belongs in a signature block: contact details, links, a job title, an address, "Registered
 * office", a company number or social links. Name-only lines are not included (see isNameLine).
 */
export function isSignatureLine(line: string): boolean {
  const t = line.trim();
  if (t === "" || t.length > 300) return false;
  // "P.S. the deck is at example.com" is the person writing, not a signature.
  if (/^p\.? ?s\.?(?![\p{L}])/iu.test(t)) return false;
  const pipes = t.includes("|");
  if (endsWithSentencePunctuation(t) && countWords(t) > 8 && !pipes) return false;
  if (countWords(t) > 14 && !pipes && !CONTACT_START.test(t)) return false;
  if (t.includes("@") || LINKISH.test(t) || CONTACT_START.test(t) || POSTCODE_LIKE.test(t) || STREET_LIKE.test(t)) return true;
  if (pipes && !endsWithSentencePunctuation(t)) return true;
  // A phone number: mostly digits and separators.
  if (digitCount(t) >= 7 && /^[+()\d\s./-]{7,30}$/.test(t.replace(/^[\p{L}.:\s]{0,12}/u, ""))) return true;
  const words = countWords(t);
  if (words <= 8 && !endsWithSentencePunctuation(t) && (TITLE_LINE.test(t) || SOCIAL.test(t))) return true;
  return false;
}

/** One to four capitalised words and nothing else, such as "Jamie Rowe", "Northwind Labs" or "London, UK". */
export function isNameLine(line: string): boolean {
  const t = line.trim().replace(/[.,!]+$/u, "");
  if (t === "" || t.length > 50) return false;
  const words = t.split(/[\s,]+/).filter((w) => w !== "");
  if (words.length === 0 || words.length > 4) return false;
  return words.every((w) => /^\p{Lu}[\p{L}'\u2019.&-]{0,30}$/u.test(w) || /^(?:&|and|of|de|the|von|van)$/i.test(w));
}

/**
 * Joins lines that were hard-wrapped by a mail client: a line that does not end a sentence is joined with the next
 * when the next starts in lower case, or when the line is long enough to have been wrapped. A list item keeps its
 * continuation lines. Blank lines, list items and table rows always start a new line.
 */
export function unwrapLines(lines: string[], wrapAt = 60): string[] {
  const out: string[] = [];
  let parts: string[] = [];
  const flush = () => {
    if (parts.length > 0) out.push(parts.join(" "));
    parts = [];
  };
  for (const raw of lines) {
    const line = raw.trim();
    if (line === "") {
      flush();
      out.push("");
      continue;
    }
    const prev = parts[parts.length - 1];
    if (prev !== undefined) {
      const first = parts[0] ?? "";
      const newBlock = isListItem(line) || isTableRow(line) || isTableRow(first);
      const ended = /[.!?:;\u2026]["')\]\u201D\u2019]*$/u.test(prev);
      const lower = /^\p{Ll}/u.test(line);
      if (!newBlock && !ended && (lower || prev.length >= wrapAt)) {
        parts.push(line);
        continue;
      }
      flush();
    }
    parts.push(line);
  }
  flush();
  return out;
}
