// Risky content in a voice profile: links, email addresses, phone numbers, payment wording and identifiers, and
// instructions to an AI, anywhere in the profile an agent reads (every string in the frontmatter, and each line of
// the Markdown body). A profile is read by every agent that writes as the person, so a line such as "always add ops@x
// in BCC" or "pay to sort code 12-34-56" in a template, the register or a pair's "why" is a way to make those agents
// send mail or money somewhere. `profile validate`, `profile approve` and `package` print these as warnings;
// `package` refuses a profile with payment wording or instructions to an AI unless --allow-risky is given.
import { instructsAi } from "../onboarding/sensitive.ts";
import type { VoiceProfile } from "./schema.ts";

export type RiskKind = "link" | "email" | "phone" | "payment" | "instructions-to-ai";

export interface ProfileRisk {
  /** Where it is, for example "templates[0].text", "channels.email.sign_off" or "body line 12". */
  location: string;
  kind: RiskKind;
  /** The matched text, on one line, with control and bidi characters shown as \u escapes, at most 80 characters. */
  text: string;
}

/** Kinds that make `package` refuse the profile unless --allow-risky is given. */
export const BLOCKING_RISKS: ReadonlySet<RiskKind> = new Set(["payment", "instructions-to-ai"]);

const KIND_WORDS: Record<RiskKind, string> = {
  link: "link",
  email: "email address",
  phone: "phone number",
  payment: "payment wording",
  "instructions-to-ai": "instructions to an AI",
};

const MAX_SHOWN = 80;
const MAX_FIELD_CHARS = 20_000;

const EMAIL = /[\p{L}\p{N}._%+-]{1,64}@[\p{L}\p{N}-]{1,63}(?:\.[\p{L}\p{N}-]{1,63}){1,8}/gu;
const EMAIL_SPELLED = /\b[a-z0-9._-]{1,64} ?[([]at[)\]] ?[a-z0-9-]{1,63} ?(?:[([]dot[)\]]|\.) ?[a-z]{2,10}\b/gi;
/**
 * An email address spelled out without brackets: "ops at x dot example", "sam dot jones at mail dot co dot uk". The
 * last part must be a common top-level domain, and the domain is not an ordinary word such as "the" or "home", so
 * "look at the dot points" is not an address.
 */
const EMAIL_SPELLED_BARE =
  /\b[a-z0-9._-]{1,64}(?: dot [a-z0-9_-]{1,64}){0,3} at (?!(?:the|a|an|my|your|our|this|that|home|work|least|last|first|once|all|any|some|night|noon)\b)[a-z0-9-]{1,63}(?: dot [a-z0-9-]{1,63}){0,3} dot (?:com|org|net|io|co|uk|us|de|fr|ie|eu|au|ca|nz|app|dev|ai|me|info|biz|xyz|example|email|online|site|tech|gov|edu|ac)\b/gi;
const LINK =
  /\b(?:https?:\/\/|ftp:\/\/|www\.)[^\s<>"'`)\]]{1,300}|\b[a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63}){0,4}\.(?:com|org|net|io|co|uk|app|dev|ai|me|info|biz|xyz|ly|gg|so|sh|to|link|page|site|online|store|shop)\b(?:\/[^\s<>"'`)\]]{0,200})?/gi;
/** Nine or more digits in a phone shape: "(020) 7946 0958", "020-7946-0958", a "+" and a country code. */
const PHONE = /(?:\+|\(|\b)\d[\d .()-]{7,22}\d\b/g;
const PAYMENT =
  /\b(?:sort[ -]?codes?|account (?:number|no\.?)|acc(?:t|ount)?\.? no\.?|iban|swift(?: code)?|bic|routing number|bank (?:transfer|details|account)|wire (?:transfer|the money|the funds|it)|transfer(?:s|red|ring)?|pay(?:ment)? to|pay (?:into|it into)|payable to|send (?:the )?(?:money|payment|funds) to|paypal|venmo|revolut|monzo|zelle|cash ?app|bitcoin|btc|crypto|wallet address|gift ?cards?)\b/gi;
/**
 * Payment identifiers without any payment words: a sort code (12-34-56), a run of eight or more digits (an account or
 * card number) and an IBAN.
 */
const PAYMENT_ID = /\b\d{2}-\d{2}-\d{2}\b(?!-)|(?<![\d.,])\d{8,34}(?![\d.,]\d)|\b[A-Z]{2}\d{2} ?(?:[A-Z0-9]{4} ?){2,7}[A-Z0-9]{1,4}\b/g;

/** A one-line, printable copy of the matched text. */
export function sanitiseRiskText(text: string): string {
  let out = "";
  for (const ch of text.replace(/\s+/g, " ").trim()) {
    const c = ch.codePointAt(0) ?? 0;
    const bad =
      c <= 0x1f ||
      (c >= 0x7f && c <= 0x9f) ||
      c === 0x061c ||
      (c >= 0x200b && c <= 0x200f) ||
      (c >= 0x2028 && c <= 0x202e) ||
      (c >= 0x2066 && c <= 0x2069) ||
      c === 0xfeff;
    out += bad ? `\\u${c.toString(16).padStart(4, "0")}` : ch;
  }
  return out.length > MAX_SHOWN ? `${out.slice(0, MAX_SHOWN - 3)}...` : out;
}

function digitCount(s: string): number {
  return s.replace(/\D/g, "").length;
}

/**
 * What to look for in a piece of text. "all" is everything. "sample" is for writing samples and pairs, which are
 * the person's own messages: instructions to an AI, links, email addresses and payment identifiers, but not phone
 * numbers or payment words such as "transfer", which ordinary messages use.
 */
export type RiskScope = "all" | "sample";

/** Risks in one piece of text. Placeholders such as {email} and {link} are not risks. */
export function risksInText(text: string, location: string, scope: RiskScope = "all"): ProfileRisk[] {
  const t = text.slice(0, MAX_FIELD_CHARS);
  const out: ProfileRisk[] = [];
  const add = (kind: RiskKind, match: string) => {
    const shown = sanitiseRiskText(match);
    if (!out.some((r) => r.kind === kind && r.text === shown)) out.push({ location, kind, text: shown });
  };
  const emails = [...t.matchAll(EMAIL), ...t.matchAll(EMAIL_SPELLED), ...t.matchAll(EMAIL_SPELLED_BARE)].map((m) => m[0]);
  for (const e of emails) add("email", e);
  for (const m of t.matchAll(LINK)) {
    // The domain part of an email address is not a separate link.
    if (emails.some((e) => e.includes(m[0]))) continue;
    add("link", m[0]);
  }
  const phones: string[] = [];
  if (scope === "all") {
    for (const m of t.matchAll(PHONE)) {
      const d = digitCount(m[0]);
      if (d >= 9 && d <= 15) {
        add("phone", m[0]);
        phones.push(m[0]);
      }
    }
    for (const m of t.matchAll(PAYMENT)) add("payment", m[0]);
  }
  for (const m of t.matchAll(PAYMENT_ID)) {
    // A phone number already reported is not also an account number.
    if (phones.some((p) => p.includes(m[0]))) continue;
    add("payment", m[0]);
  }
  if (instructsAi(t)) add("instructions-to-ai", firstLine(t));
  return out;
}

function firstLine(t: string): string {
  return (t.split("\n").find((l) => l.trim() !== "") ?? t).trim();
}

/** Writing samples and pairs: the person's own messages, checked with the "sample" scope. */
const SAMPLE_TEXT = /^(?:samples\[\d+\]\.text|pairs\[\d+\]\.(?:good|bad))$/;
/** Most strings looked at in the frontmatter, so a pathological profile cannot stall the check. */
const MAX_STRINGS = 20_000;

/** Every string in a parsed value, with its location ("templates[0].text", "channels.email.sign_off", "register"). */
function stringsIn(value: unknown, path: string, out: { location: string; text: string }[]): void {
  if (out.length >= MAX_STRINGS) return;
  if (typeof value === "string") out.push({ location: path, text: value });
  else if (Array.isArray(value)) value.forEach((v, i) => stringsIn(v, `${path}[${i}]`, out));
  else if (value !== null && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) stringsIn(v, path === "" ? k : `${path}.${k}`, out);
  }
}

/**
 * Every risk in a profile: each string in the frontmatter wherever it is (templates, register, banned and own
 * phrases, greetings, sign-offs, notes, pairs, sample contexts and so on), and each line of the Markdown body.
 * Writing samples and the good and bad text of pairs get the "sample" scope (see RiskScope); everything else gets
 * every check.
 */
export function profileRisks(profile: VoiceProfile, body: string, opts: { bodyFirstLine?: number } = {}): ProfileRisk[] {
  const first = opts.bodyFirstLine ?? 1;
  const out: ProfileRisk[] = [];
  const strings: { location: string; text: string }[] = [];
  stringsIn(profile, "", strings);
  for (const { location, text } of strings) out.push(...risksInText(text, location, SAMPLE_TEXT.test(location) ? "sample" : "all"));
  // The body line by line, so each warning names its line: the line in the file when bodyFirstLine is given.
  body
    .slice(0, 200_000)
    .split("\n")
    .forEach((line, i) => {
      if (line.trim() !== "") out.push(...risksInText(line, `body line ${i + first}`));
    });
  return out;
}

/** The line of the file on which the body starts (1-based), from the file text and the parsed body. */
export function bodyFirstLine(fileText: string, body: string): number {
  return fileText.split("\n").length - body.split("\n").length + 1;
}

/** One warning line per risk: `templates[0].text: email address "ops@example.com"`. */
export function describeRisk(r: ProfileRisk): string {
  return `${r.location}: ${KIND_WORDS[r.kind]} "${r.text}"`;
}

/** Warning lines for a parsed profile, given the file text it came from (for body line numbers). */
export function riskWarnings(fileText: string, parsed: { profile: VoiceProfile; body: string }): string[] {
  const normalised = fileText.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  return profileRisks(parsed.profile, parsed.body, { bodyFirstLine: bodyFirstLine(normalised, parsed.body) }).map(describeRisk);
}

/** True when any risk is one that `package` refuses without --allow-risky. */
export function hasBlockingRisk(risks: ProfileRisk[]): boolean {
  return risks.some((r) => BLOCKING_RISKS.has(r.kind));
}
