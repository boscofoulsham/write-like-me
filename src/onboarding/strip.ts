// Text clean-up shared by every reader: normalise whitespace, remove invisible characters, strip quoted replies,
// forwards and signatures. Everything here is a linear scan or a linear regex; inputs are untrusted.

/** Samples under this many words are dropped as too short to show a style. */
export const MIN_WORDS = 5;
/** Longer samples are cut at a line or word boundary: style shows in the first few thousand characters. */
export const MAX_SAMPLE_CHARS = 20_000;

// Zero-width, bidi controls, soft hyphen, word joiners, BOM.
const INVISIBLE = /[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF]/g;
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

/** Remove invisible characters only (used by the anonymiser and the classifier on text that may not be normalised). */
export function removeInvisible(s: string): string {
  return s.replace(INVISIBLE, "");
}

/** Normalise line endings and whitespace, drop invisible and control characters, trim lines, squeeze blank lines. */
export function normaliseText(input: string): string {
  let t = input.replace(/\r\n?/g, "\n").replace(/[\u2028\u2029]/g, "\n");
  t = t.replace(INVISIBLE, "").replace(ODD_SPACES, " ");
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

function isQuoteIntro(lower: string): boolean {
  if (lower.length > 400) return false;
  return (
    lower.endsWith("wrote:") ||
    lower.endsWith("a \u00E9crit :") ||
    lower.endsWith("a \u00E9crit:") ||
    lower.endsWith("schrieb:") ||
    lower.endsWith("escribi\u00F3:") ||
    (lower.startsWith("am ") && lower.includes(" schrieb ") && lower.endsWith(":"))
  );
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
    if (isQuoteIntro(lower)) break;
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
