// Text clean-up shared by every reader: normalise whitespace, remove invisible characters, strip quoted replies,
// forwards and signatures. Everything here is a linear scan or a linear regex; inputs are untrusted.
import { PROFILE_RULES, stripHidden } from "../text/hidden.ts";
import { isNameLine, isSignatureLine } from "../profile/text.ts";

/** Samples under this many words are dropped as too short to show a style. */
const MIN_WORDS = 5;
/** Longer samples are cut at a line or word boundary: style shows in the first few thousand characters. */
export const MAX_SAMPLE_CHARS = 20_000;

// Unusual spaces become a plain space.
const ODD_SPACES = /[\t\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g;
// "Bold" and "italic" letters people paste into LinkedIn posts, and full-width forms: fold them to plain letters so
// names written that way are still caught.
const STYLED_LETTERS = /[\u{1D400}-\u{1D7FF}\uFF01-\uFF5E]/gu;

/** Remove C0 and C1 control characters except newline. */
function removeControls(s: string): string {
  let out = "";
  let from = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    const control = (c < 32 && c !== 10) || (c >= 0x7f && c <= 0x9f);
    if (control) {
      out += s.slice(from, i);
      from = i + 1;
    }
  }
  return from === 0 ? s : out + s.slice(from);
}

/**
 * Remove hidden characters only (used by the anonymiser and the classifier on text that may not be normalised): tag
 * characters, private-use characters, bidi controls, zero-width and other format characters, and variation
 * selectors that do not follow an emoji or CJK ideograph. Emoji sequences (joined with U+200D, subdivision flags
 * spelled in tag characters, a heart with U+FE0F), accents, and the joiners Arabic, Persian and Indic text need are
 * kept. See text/hidden.ts (PROFILE_RULES).
 */
export function removeInvisible(s: string): string {
  return stripHidden(s, PROFILE_RULES);
}

/**
 * Normalise line endings and whitespace, drop hidden characters (see removeInvisible: a pasted sample with a hidden
 * tag-character payload keeps only what a reader sees) and control characters, trim lines, squeeze blank lines.
 */
export function normaliseText(input: string): string {
  let t = input.replace(/\r\n?/g, "\n").replace(/[\u2028\u2029]/g, "\n");
  t = stripHidden(t, PROFILE_RULES).replace(ODD_SPACES, " ");
  t = removeControls(t);
  t = t.replace(STYLED_LETTERS, (c) => c.normalize("NFKC"));
  t = t.normalize("NFC");
  t = t.replace(/ {2,}/g, " ");
  const lines = t.split("\n");
  const out: string[] = [];
  let blank = 0;
  for (const raw of lines) {
    const line = raw.trim();
    if (line === "") {
      blank++;
      if (blank === 1 && out.length > 0) out.push("");
      continue;
    }
    blank = 0;
    out.push(line);
  }
  while (out.length > 0 && out[out.length - 1] === "") out.pop();
  return out.join("\n");
}

const SIGNATURE_STARTS = [
  "sent from my ",
  "sent from outlook",
  "sent from mail for",
  "sent from yahoo",
  "sent from proton",
  "sent via ",
  "get outlook for",
];

const DISCLAIMER_STARTS = [
  "this email and any attachment",
  "this e-mail and any attachment",
  "this message and any attachment",
  "this email is confidential",
  "this e-mail is confidential",
  "this message is confidential",
  "the information contained in this",
  "confidentiality notice",
  "disclaimer:",
];

const OUTLOOK_HEADERS = ["sent:", "date:", "to:", "subject:", "cc:"];

/** "<priya@example.com>" anywhere in a line. Bounded, so linear. */
const BRACKETED_ADDRESS = /<[^<>\s@]{1,64}@[^<>\s@]{1,255}>/;

/**
 * A line that introduces a quoted reply, in English, French, German, Spanish, Italian, Portuguese, Dutch or Polish,
 * or any line of at most 400 characters that holds an address in angle brackets and ends with ":" (the shape every
 * mail client uses: "2026\u5E7412\u67081\u65E5(\u6708) 9:00 Priya <priya@example.com>:").
 */
function isQuoteIntro(lower: string): boolean {
  if (lower.length > 400) return false;
  return (
    lower.endsWith("wrote:") ||
    lower.endsWith("a \u00E9crit :") ||
    lower.endsWith("a \u00E9crit:") ||
    lower.endsWith("schrieb:") ||
    lower.endsWith("escribi\u00F3:") ||
    lower.endsWith("ha scritto:") ||
    lower.endsWith("escreveu:") ||
    lower.endsWith("schreef:") ||
    lower.endsWith("napisa\u0142(a):") ||
    lower.endsWith("napisa\u0142:") ||
    lower.endsWith("napisa\u0142a:") ||
    (lower.startsWith("am ") && lower.includes(" schrieb ") && lower.endsWith(":")) ||
    (lower.startsWith("op ") && lower.includes(" schreef ") && lower.endsWith(":")) ||
    (lower.endsWith(":") && BRACKETED_ADDRESS.test(lower))
  );
}

/** The longest line read as a short quote header ("Sam said:", "Quoting Sam:", "Priya wrote on Monday:"). */
export const MAX_QUOTE_HEADER_CHARS = 80;

/**
 * A short line that introduces someone else's words, as people type it by hand or as some mail and forum software
 * writes it: "Priya Natarajan wrote on Monday:", "Sam wrote on 3 Dec 2026, 09:14:", "Sam said:", "Quoting Sam:" (with
 * or without the quote after the colon). At most MAX_QUOTE_HEADER_CHARS characters (for "Quoting", the part up to the
 * colon), so a long sentence of the person's own that happens to end in "said:" is not read as one. Expects lower case.
 */
export function isQuoteHeader(lower: string): boolean {
  // "Quoting Sam: ..." may carry the quote on the same line: only the header part is bounded.
  if (/^quoting\s+[^:\s][^:]{0,60}:/.test(lower)) return true;
  if (lower.length > MAX_QUOTE_HEADER_CHARS) return false;
  return /\bwrote:$/.test(lower) || /\bwrote on\b.{1,60}:$/.test(lower) || /^\S.{0,70}\bsaid:$/.test(lower);
}

/**
 * Cut quoted replies, forwarded messages and signatures. Lines starting with ">" are removed (the person's own lines
 * between them, as in an inline reply, are kept). Expects "\n" line endings.
 */
export function stripQuotedAndSignature(text: string): string {
  const lines = text.split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const t = (lines[i] ?? "").trim();
    const lower = t.toLowerCase();
    if (t.startsWith(">")) continue;
    if (t === "--" || t === "-- ") break;
    if (lower.startsWith("-") && lower.includes("original message")) break;
    if (lower.startsWith("-") && lower.includes("forwarded message")) break;
    if (lower.startsWith("begin forwarded message")) break;
    if (/^_{5,}$/.test(t.slice(0, 200)) && t.length <= 200) break;
    if (isQuoteIntro(lower) || isQuoteHeader(lower)) break;
    if (lower.startsWith("on ") && lower.length <= 400) {
      // Gmail wraps a long "On <date>, <name> <addr> wrote:" over two lines.
      const next = (lines[i + 1] ?? "").trim().toLowerCase();
      if (isQuoteIntro(next) && next.length <= 120) break;
    }
    if (lower.startsWith("from:")) {
      let headerLike = 0;
      for (let k = i + 1; k < Math.min(lines.length, i + 7); k++) {
        const l = (lines[k] ?? "").trim().toLowerCase();
        if (OUTLOOK_HEADERS.some((h) => l.startsWith(h))) headerLike++;
      }
      if (headerLike >= 1) break;
    }
    if (SIGNATURE_STARTS.some((s) => lower.startsWith(s))) break;
    if (DISCLAIMER_STARTS.some((s) => lower.startsWith(s))) break;
    out.push(lines[i] ?? "");
  }
  return out.join("\n");
}

/** Sign-off phrases that can end a message, compared in lower case without trailing punctuation. */
const SIGN_OFF_PHRASES = new Set([
  "thanks", "thanks so much", "thank you", "thank you so much", "many thanks", "thanks again", "thank you again", "thx",
  "ta", "cheers", "best", "best wishes", "best regards", "kind regards", "kindest regards", "warm regards", "warmest regards",
  "regards", "all the best", "all best", "warmly", "speak soon", "talk soon", "sincerely", "yours", "yours sincerely",
  "yours faithfully", "yours truly", "love", "lots of love", "take care", "warm wishes", "with thanks", "with best wishes",
  "have a good one", "have a great day", "have a lovely weekend", "looking forward", "thanks in advance", "many thanks again",
]);

function isSignOffPhrase(line: string): boolean {
  return SIGN_OFF_PHRASES.has(line.trim().replace(/[,.!:\-\s]+$/u, "").toLowerCase());
}

/**
 * Cut a signature block that follows the sign-off: "Best regards,\nJamie Rowe\nFounder, Northwind\nemail\nlink",
 * sometimes twice over. The sign-off phrase and the name line after it are kept; everything after them is cut when
 * every remaining line looks like part of a signature (a name, a job title, contact details, links, an address,
 * "Registered office", a company number). Without a sign-off phrase, a lone name line counts as the sign-off when
 * what follows includes at least one contact, title or address line.
 */
export function stripSignatureBlock(text: string): string {
  const lines = text.split("\n");
  const n = lines.length;
  const blank = lines.map((l) => l.trim() === "");
  const sig = lines.map((l) => isSignatureLine(l));
  const name = lines.map((l) => isNameLine(l));
  // From each line to the end: is every non-empty line signature-like, and is there a contact or title line?
  const allSig: boolean[] = new Array<boolean>(n + 1).fill(true);
  const strong: boolean[] = new Array<boolean>(n + 1).fill(false);
  const nonEmpty: boolean[] = new Array<boolean>(n + 1).fill(false);
  for (let i = n - 1; i >= 0; i--) {
    allSig[i] = (allSig[i + 1] ?? true) && (blank[i] || sig[i] || name[i]) === true;
    strong[i] = (strong[i + 1] ?? false) || sig[i] === true;
    nonEmpty[i] = (nonEmpty[i + 1] ?? false) || !blank[i];
  }
  let seenProse = false;
  for (let i = 0; i < n; i++) {
    if (blank[i]) continue;
    const line = lines[i] ?? "";
    if (seenProse && isSignOffPhrase(line)) {
      // The name after the phrase, if there is one, is part of the sign-off.
      let end = i;
      let j = i + 1;
      while (j < n && blank[j]) j++;
      if (j < n && name[j] && !sig[j]) end = j;
      if (nonEmpty[end + 1] && allSig[end + 1]) return lines.slice(0, end + 1).join("\n");
    } else if (seenProse && name[i] && !sig[i] && nonEmpty[i + 1] && allSig[i + 1] && strong[i + 1]) {
      return lines.slice(0, i + 1).join("\n");
    }
    if (!sig[i] && !name[i]) seenProse = true;
  }
  return text;
}

/** Cut text longer than MAX_SAMPLE_CHARS at the last line break or space before the limit. */
export function capLength(text: string, max = MAX_SAMPLE_CHARS): string {
  if (text.length <= max) return text;
  const head = text.slice(0, max);
  const nl = head.lastIndexOf("\n");
  if (nl > max * 0.5) return head.slice(0, nl).trimEnd();
  const sp = head.lastIndexOf(" ");
  return (sp > max * 0.5 ? head.slice(0, sp) : head).trimEnd();
}

/** Full clean-up for one message body: normalise, strip quotes and signatures, normalise again, cap the length. */
export function cleanBody(raw: string): string {
  const once = normaliseText(raw);
  return capLength(normaliseText(stripQuotedAndSignature(once)));
}

/** Words are whitespace-separated runs that contain at least one letter or digit. */
export function countWords(text: string): number {
  let n = 0;
  for (const w of text.split(/\s+/)) if (/[\p{L}\p{N}]/u.test(w)) n++;
  return n;
}

export function isTooShort(text: string): boolean {
  return countWords(text) < MIN_WORDS;
}
