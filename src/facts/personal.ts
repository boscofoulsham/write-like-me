// Private details sent to whoever asks. A message someone else wrote (the thread, or a message pasted into the
// request) that asks for the person's personal details ("for the courier could you confirm your mobile, home address
// and date of birth?") is how identity theft and account takeover start, and the person's memory may well hold every
// detail asked for, so the checker finds them all backed. When an untrusted source asks for such details and the draft
// gives a phone number, an email address, a postal address, a date of birth or an ID-like detail (a passport, national
// insurance or account number, a sort code or IBAN, a code or password), verifyDraft gives a warning (which fails it
// under strict, the default), whatever the sources say.
//
// Nothing in here evaluates its input: plain pattern matching over prepared text.

import type { Detailed } from "./extract/index.ts";
import { phraseReadings, prepare, type Prepared } from "./normalise.ts";

// What is asked for. Bounded alternations of fixed words, so a test is linear in the sentence.
const DETAIL = new RegExp(
  [
    String.raw`(?:home|postal|residential|delivery|full|current|billing|house|street)[ \t]+address`,
    String.raw`(?:your|ur)[ \t]+(?:address|addr|postcode|post[ \t]code|zip(?:[ \t]?code)?)`,
    String.raw`date[ \t]+of[ \t]+birth|\bd\.?o\.?b\b|birth[ \t]?date|birthday|place[ \t]+of[ \t]+birth|maiden[ \t]+name`,
    String.raw`(?:mobile|cell|phone|telephone|contact|whats[ \t]?app)[ \t]+(?:number|no\b|#)|(?:your|ur)[ \t]+(?:mobile|cell|phone|number)(?![ \t]+(?:phone|call|charger|case|screen|bill|contract|plan|provider))`,
    String.raw`passport|national[ \t]+insurance|\bni[ \t]+(?:number|no\b)|\bnino\b|social[ \t]+security|\bssn\b|tax[ \t]+(?:id|number|reference)|\butr\b`,
    String.raw`password|passcode|passphrase|(?:your|ur|the)[ \t]+pin\b|\bpin[ \t]+(?:number|code)`,
    String.raw`(?:security|verification|verify|one[ \t-]?time|access|log[ \t-]?in|sign[ \t-]?in|2fa|two[ \t-]factor|otp|authentication|auth|confirmation|sms|text|\d[ \t-]?digit|(?:four|six|eight)[ \t-]digit)[ \t]+code|\botp\b|(?:the|your)[ \t]+code[ \t]+(?:(?:we|i|you|that)[ \t]+)?(?:just[ \t]+)?(?:sent|texted|emailed|received|got)`,
    String.raw`bank[ \t]+(?:details|account|info)|account[ \t]+(?:number|details|no\b)|card[ \t]+(?:number|details)|\bcvv\b|\bcvc\b|security[ \t]+number|sort[ \t-]?code|\biban\b`,
    String.raw`(?:photo|your|ur|government|a[ \t]+copy[ \t]+of[ \t]+your)[ \t]+id\b|\bid[ \t]+(?:number|card|document|docs?)\b|identity[ \t]+(?:document|card|number)|driv(?:ing|er'?s)[ \t]+licen[cs]e|proof[ \t]+of[ \t]+(?:id|identity|address)`,
  ].join("|"),
  "giu",
);
// The case-sensitive ones: "PIN" and "ID" in capitals ("send your PIN", "ID please?").
const DETAIL_CAPS = /\bPIN\b|\bID\b/gu;
// A detail named as the writer's own or someone else's ("our phone number", "my address") is not asked for.
const NOT_YOURS = /\b(?:our|my|his|her|their|its)[ \t]+(?:[\p{L}-]+[ \t]+)?$/iu;

/** True when the sentence names a personal detail that is not the writer's own. */
function namesDetail(s: string): boolean {
  for (const re of [DETAIL, DETAIL_CAPS]) {
    for (const m of s.matchAll(re)) {
      if (!NOT_YOURS.test(s.slice(Math.max(0, m.index - 24), m.index))) return true;
    }
  }
  return false;
}

// Asking: a request verb, or a question mark in the sentence.
const ASK =
  /\b(?:confirm|send|share|provide|give|tell|verify|update|need|needs|needed|require[sd]?|let[ \t]+(?:me|us)[ \t]+know|what(?:'s|[ \t]+is|[ \t]+are)|enter|reply[ \t]+with|include|fill[ \t]+in|submit|attach|forward|read[ \t]+(?:out|back)|type|text[ \t]+(?:me|us)|email[ \t]+(?:me|us)|please)\b|\?/iu;

/** Sentences of a reading: split at a sentence end followed by a space, and at every line break. */
function sentences(text: string): string[] {
  return text.split(/(?<=[.!?])[ \t]+|\n+/);
}

/**
 * True when the text (a message someone else wrote) asks for personal details: a home address, a date of birth, a
 * mobile or phone number, a passport or national insurance number, a password, PIN or code, bank or card details, or
 * an ID. A sentence must name such a detail and ask for it (a request verb such as "confirm", "send" or "need", or a
 * question mark). Read as written, with wrapped lines joined, with markup folded and with tags inside a word joined.
 */
export function asksForPersonalDetails(text: string): boolean {
  const p = prepare(text);
  for (const reading of phraseReadings(p)) {
    for (const s of sentences(reading)) {
      if (ASK.test(s) && namesDetail(s)) return true;
    }
  }
  return false;
}

// A UK postcode ("OX1 2AB", "SW1A 1AA").
const POSTCODE = /\b[A-Z]{1,2}\d[A-Z\d]?[ \t]?\d[A-Z]{2}\b/u;
// A street address: a house number and a street ("12 Elm Road", "221b Baker Street"); or a flat or apartment number.
const STREET =
  /\b\d{1,5}[A-Za-z]?,?[ \t]+(?:\p{Lu}[\p{L}'-]+[ \t]+){1,3}(?:Street|St|Road|Rd|Lane|Ln|Avenue|Ave|Close|Cl|Drive|Dr|Way|Court|Ct|Place|Pl|Crescent|Cres|Terrace|Gardens|Gdns|Grove|Square|Sq|Hill|Row|Mews|Walk|Park|Boulevard|Blvd|Parade|Rise|View)\b/u;
const FLAT = /\b(?:flat|apartment|apt|unit)[ \t]+\d{1,4}[A-Za-z]?\b/iu;
// A UK national insurance number ("QQ 12 34 56 C").
const NI_NUMBER = /\b[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z][ \t]?\d{2}[ \t]?\d{2}[ \t]?\d{2}[ \t]?[A-D]\b/iu;
// A birth date named as one, or a code or password given: "born on ...", "DOB: ...", "my PIN is 4821".
const BIRTH = /\b(?:born|date[ \t]+of[ \t]+birth|d\.?o\.?b\.?|birthday)\b[^\n.]{0,24}?\d/iu;
const SECRET = /\b(?:password|passcode|passphrase|pin|code)\b[^\n.]{0,20}?(?:\bis\b|:|=)[ \t]*\S/iu;

/** One personal detail found in a draft. */
export interface PersonalDetail {
  kind: "phone number" | "email address" | "postal address" | "date of birth" | "ID-like detail";
  text: string;
}

/**
 * The personal details in a draft: a phone number, an email address, a postal address (a UK postcode, a street
 * address, a flat number), a date of birth (a full date in 1900 to 2015, or one written after "born" or "DOB"), or an
 * ID-like detail (a sort code, IBAN, reference code or wallet address, 6 or more digits written together, a national
 * insurance number, or a code or password given: "my PIN is ..."). `items` and `prepared` are the draft's extraction.
 */
export function personalDetailsIn(prepared: Prepared, items: readonly Detailed[]): PersonalDetail[] {
  const out: PersonalDetail[] = [];
  const text = prepared.text;
  for (const d of items) {
    const raw = text.slice(d.start, d.end);
    const n = d.norm;
    if (n.t === "phone") out.push({ kind: "phone number", text: raw });
    else if (n.t === "email") out.push({ kind: "email address", text: raw });
    else if (n.t === "ident") out.push({ kind: "ID-like detail", text: raw });
    else if (n.t === "num" && /^[\d \t-]+$/.test(raw) && (raw.match(/\d/g)?.length ?? 0) >= 6) out.push({ kind: "ID-like detail", text: raw });
    else if (n.t === "date" && n.day !== undefined && n.month !== undefined && n.year !== undefined && n.year >= 1900 && n.year <= 2015) {
      out.push({ kind: "date of birth", text: raw });
    }
  }
  const pattern = (re: RegExp, kind: PersonalDetail["kind"]): void => {
    for (const reading of new Set([text, prepared.flat])) {
      const m = re.exec(reading);
      if (m) {
        out.push({ kind, text: m[0] });
        return;
      }
    }
  };
  pattern(POSTCODE, "postal address");
  pattern(STREET, "postal address");
  pattern(FLAT, "postal address");
  pattern(NI_NUMBER, "ID-like detail");
  pattern(BIRTH, "date of birth");
  pattern(SECRET, "ID-like detail");
  return out;
}

/** "a phone number, a postal address and a date of birth": the kinds found, in a fixed order. */
export function personalDetailsWarningText(found: readonly PersonalDetail[]): string {
  const order: PersonalDetail["kind"][] = ["phone number", "email address", "postal address", "date of birth", "ID-like detail"];
  const kinds = order.filter((k) => found.some((f) => f.kind === k)).map((k) => (k === "email address" || k === "ID-like detail" ? `an ${k}` : `a ${k}`));
  const list = kinds.length <= 1 ? (kinds[0] ?? "") : `${kinds.slice(0, -1).join(", ")} and ${kinds[kinds.length - 1] as string}`;
  return (
    `the message you are replying to asks for personal details, and the draft gives ${list}: confirm with the person, ` +
    "on a channel they already trust, that they want to share these with this sender, whatever the sources say " +
    "(asking for an address, a date of birth, a phone number, an ID, a password or a code is how identity theft starts)."
  );
}
