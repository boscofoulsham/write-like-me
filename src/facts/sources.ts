// Which sources the fact checker trusts.
//
// Trust is by name, and the list is short: "request" (what the person asked for), "facts" and "memory" (the
// person's own facts), each alone or followed by a separator or a number ("facts-2", "memory_old"), and "profile"
// (built by profileFactSource, with its own limits). Every other name ("thread", "email", "message", "reply",
// "notes", ...) is untrusted and treated like the thread: someone else may have written it, so a claim only it
// backs is thread-only, and the risky ones are confirmed with the person before sending (see check.ts).
//
// The request is trusted, but people paste the message they want answered into it. A pasted part is untrusted:
// lines quoted with ">", and everything from an "On <date> ... wrote:" line, a "From:" / "Sent:" / "Subject:" header
// block, a "-----Original Message-----" line or a "reply to this:" style line onwards.

import type { FactSource } from "../types.ts";
import { PROFILE_SOURCE_NAME } from "./profile-source.ts";

/** The source names (and their numbered or suffixed forms) the checker trusts, besides the profile. */
export const TRUSTED_SOURCE_NAMES = ["request", "facts", "memory"] as const;

const TRUSTED_RE = /^(?:request|facts|memory)(?:$|[-_.:]|\d)/i;

/** True for the person's own sources: request, facts or memory (also "facts-2", "memory_old"), and the profile. */
export function isTrustedSource(name: string): boolean {
  const n = name.trim();
  return n.toLowerCase() === PROFILE_SOURCE_NAME || TRUSTED_RE.test(n);
}

/** True for a source that holds the person's request ("request", "request-2"). */
export function isRequestSource(name: string): boolean {
  return /^request(?:$|[-_.:]|\d)/i.test(name.trim());
}

// ---------------------------------------------------------------------------------------------------------------
// Pasted messages
// ---------------------------------------------------------------------------------------------------------------

const QUOTED = /^[ \t]*>/;
const ORIGINAL = /^[ \t]*(?:-{2,}[ \t]*(?:original|forwarded)[ \t]+message[ \t]*-{2,}|begin[ \t]+forwarded[ \t]+message[ \t]*:)/i;
// "On Mon, 8 Dec 2026 at 10:02, Lena <lena@example.com> wrote:", or "Lena wrote:" on its own line.
const WROTE = /^[ \t]*(?:on\b[^\n]{0,300}?)?\bwrote[ \t]*:[ \t]*$/i;
const ON_LINE = /^[ \t]*on\b/i;
const HEADER = /^[ \t]*(?:from|sent|date|to|cc|subject)[ \t]*:/i;
const FROM_WITH_ADDRESS = /^[ \t]*from[ \t]*:[^\n]*(?:@|<)/i;
// "Reply to this:", "respond to her email below:", "here's the message:", "her email:", "pasted below:", "she wrote:".
const INTRO = new RegExp(
  String.raw`\b(?:(?:reply|respond|answer)(?:ing)?[ \t]+to[ \t]+(?:this|that|the[ \t]+(?:following|below)|(?:the|his|her|their|this|that)[ \t]+(?:message|email|e-mail|note|dm|text|thread|reply|post|comment))(?:[ \t]+(?:message|email|e-mail|note|dm|text|below|from[ \t]+[\p{L} .'-]{1,40}))?|here(?:'s|[ \t]+is)[ \t]+(?:the|her|his|their|my|a|what)(?:[ \t]+[\p{L}'-]+){0,3}?[ \t]+(?:message|email|e-mail|note|dm|text|thread|reply|post|comment|wrote|said|sent)|(?:message|email|e-mail|thread|dm|text|note|reply)[ \t]+(?:below|pasted|follows)|pasted[ \t]+(?:below|message|email|text)|(?:she|he|they)[ \t]+(?:wrote|said|says|sent))[ \t]*:`,
  "iu",
);

// "Her email:", "Message from Lena:" at the start of a line.
const INTRO_START = /^[ \t]*(?:(?:his|her|their|the)[ \t]+)?(?:message|email|e-mail|dm|text|note|reply|thread)(?:[ \t]+from[ \t]+[\p{L} .'-]{1,40})?[ \t]*:/iu;

export interface SplitText {
  /** The person's own words. Pasted lines are left as empty lines. */
  own: string;
  /** The pasted message, or "" when there is none. */
  pasted: string;
}

/** Splits a request into the person's own words and any message pasted into it. */
export function splitPasted(text: string): SplitText {
  const lines = text.split("\n");
  const own: string[] = [];
  const pasted: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] as string;
    const rest = (fromLine: number, firstLineOwn = ""): SplitText => {
      if (firstLineOwn) own.push(firstLineOwn);
      pasted.push(...lines.slice(fromLine));
      return { own: own.join("\n"), pasted: pasted.join("\n") };
    };
    if (QUOTED.test(line)) {
      pasted.push(line.replace(/^[ \t]*>+[ \t]?/, ""));
      own.push("");
      continue;
    }
    if (ORIGINAL.test(line) || WROTE.test(line)) return rest(i);
    // An "On ... at 10:02, Lena <lena@example.com>" line wrapped before "wrote:".
    if (ON_LINE.test(line) && /^[ \t]*wrote[ \t]*:/i.test(lines[i + 1] ?? "")) return rest(i);
    if (HEADER.test(line)) {
      const near = lines.slice(i, i + 4).filter((l) => HEADER.test(l)).length;
      if (near >= 2 || FROM_WITH_ADDRESS.test(line)) return rest(i);
    }
    const m = INTRO.exec(line) ?? INTRO_START.exec(line);
    if (m) {
      const cut = m.index + m[0].length;
      const tail = line.slice(cut);
      pasted.push(tail);
      return rest(i + 1, line.slice(0, cut));
    }
    own.push(line);
  }
  return { own: own.join("\n"), pasted: pasted.join("\n") };
}

// ---------------------------------------------------------------------------------------------------------------
// Warning
// ---------------------------------------------------------------------------------------------------------------

const PAYMENT_WORDING =
  /\b(?:as[ \t]+(?:previously[ \t]+|already[ \t]+)?agreed|transfer(?:s|red|ring)?|sort[ \t-]?codes?|account[ \t]+(?:number|no\b)|iban|bank(?:ing)?[ \t]+details|invoices?|pay|paid|paying|payments?|payable)\b/i;

/**
 * A warning to print when no untrusted source was given but the request's own words (outside any pasted part it
 * recognised) hold commitment or payment wording ("as agreed", "transfer", "sort code", "account number",
 * "invoice", "pay"): the request may hold a pasted message, which then counts as the person's own word. Null
 * otherwise.
 */
export function pastedMessageWarning(sources: readonly FactSource[]): string | null {
  if (sources.some((s) => !isTrustedSource(s.name))) return null;
  const hit = sources.some((s) => isRequestSource(s.name) && PAYMENT_WORDING.test(splitPasted(s.text).own));
  if (!hit) return null;
  return (
    "the request mentions a payment or an agreement (as agreed, transfer, sort code, account number, invoice, pay) " +
    "and there is no thread source. If it holds a pasted message, put that message in its own source " +
    "(--source thread=<file>) so it counts as the sender's words, not the person's."
  );
}
