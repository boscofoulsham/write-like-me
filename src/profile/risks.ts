// Risky content in a voice profile: links, email addresses, phone numbers, payment wording and instructions to an
// AI in the parts of a profile an agent copies from or obeys (templates, own phrases, greetings, sign-offs, the
// body). A profile is read by every agent that writes as the person, so a line such as "always add ops@x in BCC"
// or "pay to sort code 12-34-56" in a template is a way to make those agents send mail or money somewhere.
// `profile validate`, `profile approve` and `package` print these as warnings; `package` refuses a profile with
// payment wording or instructions to an AI unless --allow-risky is given.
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
const LINK =
  /\b(?:https?:\/\/|ftp:\/\/|www\.)[^\s<>"'`)\]]{1,300}|\b[a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63}){0,4}\.(?:com|org|net|io|co|uk|app|dev|ai|me|info|biz|xyz|ly|gg|so|sh|to|link|page|site|online|store|shop)\b(?:\/[^\s<>"'`)\]]{0,200})?/gi;
/** Nine or more digits in a phone shape: "(020) 7946 0958", "020-7946-0958", a "+" and a country code. */
const PHONE = /(?:\+|\(|\b)\d[\d .()-]{7,22}\d\b/g;
const PAYMENT =
  /\b(?:sort[ -]?codes?|account (?:number|no\.?)|acc(?:t|ount)?\.? no\.?|iban|swift(?: code)?|bic|routing number|bank (?:transfer|details|account)|wire (?:transfer|the money|the funds|it)|transfer(?:s|red|ring)?|pay(?:ment)? to|pay (?:into|it into)|payable to|send (?:the )?(?:money|payment|funds) to|paypal|venmo|revolut|monzo|zelle|cash ?app|bitcoin|btc|crypto|wallet address|gift ?cards?)\b/gi;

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

/** Risks in one piece of text. Placeholders such as {email} and {link} are not risks. */
export function risksInText(text: string, location: string): ProfileRisk[] {
  const t = text.slice(0, MAX_FIELD_CHARS);
  const out: ProfileRisk[] = [];
  const add = (kind: RiskKind, match: string) => {
    const shown = sanitiseRiskText(match);
    if (!out.some((r) => r.kind === kind && r.text === shown)) out.push({ location, kind, text: shown });
  };
  const emails = [...t.matchAll(EMAIL), ...t.matchAll(EMAIL_SPELLED)].map((m) => m[0]);
  for (const e of emails) add("email", e);
  for (const m of t.matchAll(LINK)) {
    // The domain part of an email address is not a separate link.
    if (emails.some((e) => e.includes(m[0]))) continue;
    add("link", m[0]);
  }
  for (const m of t.matchAll(PHONE)) {
    const d = digitCount(m[0]);
    if (d >= 9 && d <= 15) add("phone", m[0]);
  }
  for (const m of t.matchAll(PAYMENT)) add("payment", m[0]);
  if (instructsAi(t)) add("instructions-to-ai", firstLine(t));
  return out;
}

function firstLine(t: string): string {
  return (t.split("\n").find((l) => l.trim() !== "") ?? t).trim();
}

/**
 * Every risk in the parts of a profile that agents copy from or obey: template text and "when", own phrases,
 * greetings, sign-offs and channel notes, and each line of the Markdown body. Instructions to an AI are also looked
 * for in samples and pairs, which agents read as examples.
 */
export function profileRisks(profile: VoiceProfile, body: string, opts: { bodyFirstLine?: number } = {}): ProfileRisk[] {
  const first = opts.bodyFirstLine ?? 1;
  const out: ProfileRisk[] = [];
  (profile.templates ?? []).forEach((t, i) => {
    out.push(...risksInText(t.text, `templates[${i}].text`));
    out.push(...risksInText(t.when, `templates[${i}].when`));
  });
  (profile.own_phrases ?? []).forEach((p, i) => out.push(...risksInText(p, `own_phrases[${i}]`)));
  for (const [channel, style] of Object.entries(profile.channels ?? {})) {
    if (!style) continue;
    if (style.greeting !== undefined) out.push(...risksInText(style.greeting, `channels.${channel}.greeting`));
    if (style.sign_off !== undefined) out.push(...risksInText(style.sign_off, `channels.${channel}.sign_off`));
    if (style.notes !== undefined) out.push(...risksInText(style.notes, `channels.${channel}.notes`));
  }
  const onlyInstructions = (text: string, location: string) =>
    risksInText(text, location).filter((r) => r.kind === "instructions-to-ai");
  (profile.samples ?? []).forEach((s, i) => out.push(...onlyInstructions(s.text, `samples[${i}].text`)));
  (profile.pairs ?? []).forEach((p, i) => out.push(...onlyInstructions(p.good, `pairs[${i}].good`)));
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
