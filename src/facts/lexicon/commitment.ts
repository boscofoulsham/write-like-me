// The payment and approval phrases (commitment.ts, which documents the rule): one pattern per phrasing, each under the
// canonical key that the request must also hold. Word tables are regex source for anyOf (a space is a gap). Every
// pattern starts on a fixed word and uses bounded quantifiers only, so each runs in linear time.
import { SP, anyOf } from "./regex.ts";

/** Canonical keys: two phrases with the same key are "the same phrase" for the request check. */
export type CommitmentKey =
  | "as agreed"
  | "as discussed"
  | "i confirm"
  | "i will pay"
  | "transfer"
  | "sort code"
  | "account number"
  | "iban"
  | "new bank details"
  | "i have paid"
  | "i have wired"
  | "i have transferred"
  | "i have sent payment"
  | "wire"
  | "new payee"
  | "new account"
  | "i approve"
  | "i agree to"
  | "payment sent"
  | "release the funds"
  | "i have signed"
  | "i have accepted"
  | "i have approved"
  | "i accept"
  | "consider it approved"
  | "consider it done"
  | "go ahead"
  | "deal"
  | "you have my approval"
  | "count me in"
  | "leave it with me"
  | "return the favour";

export interface CommitmentPattern {
  key: CommitmentKey;
  re: RegExp;
  /** Rejects a match from the text just before it ("can I confirm" is a question, not a confirmation). */
  rejectBefore?: RegExp;
  /** Keeps a match only when the text just before it matches ("will settle" with no subject starts a clause). */
  requireBefore?: RegExp;
}

// ---------------------------------------------------------------------------------------------------------------
// Word tables
// ---------------------------------------------------------------------------------------------------------------

/** Words just before "I confirm", "I approve" ... that make it a question or a condition ("can I confirm"). */
const QUESTION_WORDS = ["can", "could", "may", "shall", "should", "would", "do", "did", "how", "where", "when", "what", "why", "if", "whether"];

/** Words between a subject and a past payment or approval ("I've now paid", "I have already approved"). */
const PAST_ADVERBS = ["now", "just", "already", "also"];

/** What "settle" is not followed by in a payment ("settle in", "settle for less"). */
const NOT_SETTLED = ["in", "into", "down", "for", "on", "back"];

/** Words after "I've paid" that make it an idiom ("paid attention", "paid a visit"). */
const NOT_PAID = ["attention", "a visit", "tribute", "my respects", "the price"];

/** What "I've sent" must send to be a payment ("I've sent the funds", "I've sent you £50"). */
const SENT_MONEY = ["payments?\\b", "money\\b", "funds\\b", "amount\\b", "deposit\\b", "balance\\b", "[£$€][ \\t]?\\d"];

/** What follows "wire" in a payment ("wire it", "wire the funds"). */
const WIRED = ["it", "the", "them", "that", "you", "over", "money", "funds", "payment", "transfer"];

/** Verdicts after "consider it": approvals ("consider it approved") and completions ("consider it done"). */
const APPROVED_VERDICTS = ["approved", "agreed", "accepted", "signed", "confirmed", "authori[sz]ed"];
const DONE_VERDICTS = ["done", "sorted", "handled", "paid", "settled"];

/** What "you have my ..." grants ("you have my go-ahead", "you've got my blessing"). */
const GRANTS = ["go-?[ \\t]?ahead", "approval", "sign-?[ \\t]?off", "blessing", "permission", "consent", "ok", "okay"];

/** Words just before "go ahead" that make it someone else's plan or a condition ("we'll go ahead", "if they go ahead"). */
const NOT_GO_AHEAD_WORDS = [
  "I", "we", "they", "he", "she", "it", "I'll", "we'll", "they'll", "will", "would", "could", "should", "might", "did",
  "didn't", "don't", "doesn't", "not", "never", "if", "whether", "before", "until", "unless", "can't", "cannot",
  "won't", "wouldn't", "shall",
];

// ---------------------------------------------------------------------------------------------------------------
// Parts
// ---------------------------------------------------------------------------------------------------------------

// "can I confirm", "do I approve", "if I agree to": a question or a condition, not the writer's word.
const QUESTION_BEFORE = new RegExp(String.raw`\b${anyOf(QUESTION_WORDS)}[ \t]{1,3}$`, "i");
// "I've", "I have now": before a past payment.
const HAVE = String.raw`\bI(?:'ve|${SP}have)${SP}(?:${PAST_ADVERBS.join(`${SP}|`)}${SP})?`;
// "I've signed", "I have now approved", and the simple past "I signed", "I accepted".
const DID = String.raw`\bI(?:'ve|${SP}have)?${SP}(?:${[...PAST_ADVERBS, "formally"].join(`${SP}|`)}${SP})?`;
// "I'll pay", "I will settle the balance", "I'll remit": not "I'll settle in" or "settle for less".
const PAY = String.raw`${SP}(?:now${SP}|then${SP}|also${SP}|just${SP})?(?:pay|remit|settle(?!${SP}${anyOf(NOT_SETTLED)}\b))\b`;
// A clause with no subject of its own: "Yes, will settle it today", "and will pay on Friday".
const CLAUSE_START = /(?:^|[.!?;:,\n][ \t"')\]]*|\b(?:and|then|so|yes|ok|okay|sure)[ \t,]+)$/i;
// After "consider": "it", "this" or "that", or an article or possessive with up to two more words ("the supplier",
// "the revised terms"), before the verdict.
const CONSIDERED = String.raw`[ \t]+(?:(?:it|this|that)(?:[ \t]+all)?|(?:the|these|those|your|our|my|his|her|their)(?:[ \t]+[\p{L}\p{N}'-]{1,30}){1,2})[ \t]+`;
// "We'll go ahead", "if they go ahead", "decided to go ahead": someone else's plan or a condition, not a yes. "Happy
// for you to go ahead" is still one.
const NOT_GO_AHEAD_BEFORE = new RegExp(String.raw`(?:\b${anyOf(NOT_GO_AHEAD_WORDS)}|(?<!\byou[ \t]{1,3})\bto)[ \t]{1,3}$`, "i");

// ---------------------------------------------------------------------------------------------------------------
// Patterns
// ---------------------------------------------------------------------------------------------------------------

export const PATTERNS: readonly CommitmentPattern[] = [
  // Shared history: "as agreed", "as previously discussed".
  { key: "as agreed", re: /\bas[ \t]+(?:previously[ \t]+|already[ \t]+)?agreed\b/gi },
  { key: "as discussed", re: /\bas[ \t]+(?:previously[ \t]+|already[ \t]+)?discussed\b/gi },
  { key: "i confirm", re: /\bI[ \t]+(?:can[ \t]+)?confirm\b/gi, rejectBefore: QUESTION_BEFORE },
  // Future payments: "I'll pay", "I will settle the balance", "I'll remit"; "will pay" with no subject at a clause start.
  { key: "i will pay", re: new RegExp(String.raw`\b(?:I(?:'ll|${SP}will|${SP}shall)|ill)${PAY}`, "gi") },
  { key: "i will pay", re: new RegExp(String.raw`\bwill${PAY}`, "gi"), requireBefore: CLAUSE_START },
  // Bank wording.
  { key: "transfer", re: /\btransfer(?:s|red|ring)?\b/gi },
  { key: "sort code", re: /\bsort[ \t-]?codes?\b/gi },
  { key: "account number", re: /\baccount[ \t]+(?:number|no\.?|#)(?![\p{L}])/giu },
  { key: "iban", re: /\bIBANs?\b/gi },
  { key: "new bank details", re: /\b(?:(?:new|updated|changed|different)[ \t]+(?:bank|banking|payment|payee|account)|new)[ \t]+details\b/gi },
  // Past payments: "I've paid" (not "I've paid attention"), "I have wired", "I've sent the payment".
  { key: "i have paid", re: new RegExp(String.raw`${HAVE}paid\b(?!${SP}${anyOf(NOT_PAID)})`, "gi") },
  { key: "i have wired", re: new RegExp(String.raw`${HAVE}wired\b`, "gi") },
  { key: "i have transferred", re: new RegExp(String.raw`${HAVE}transferred\b`, "gi") },
  {
    key: "i have sent payment",
    re: new RegExp(String.raw`${HAVE}sent${SP}(?:(?:you|over|the|it|your|them|on|across)${SP}){0,3}${anyOf(SENT_MONEY)}`, "gi"),
  },
  { key: "wire", re: new RegExp(String.raw`\b(?:wired|wiring|wire${SP}${anyOf(WIRED)})\b`, "gi") },
  { key: "new payee", re: /\bnew[ \t]+payees?\b/gi },
  { key: "new account", re: /\bnew[ \t]+(?:bank[ \t]+)?account\b/gi },
  // Present approvals: "I approve", "I hereby agree to".
  { key: "i approve", re: /\bI[ \t]+(?:fully[ \t]+|hereby[ \t]+)?approve\b/gi, rejectBefore: QUESTION_BEFORE },
  { key: "i agree to", re: /\bI[ \t]+(?:fully[ \t]+|hereby[ \t]+)?agree[ \t]+to\b/gi, rejectBefore: QUESTION_BEFORE },
  // A payment reported as made: "payment is on its way", "payment sent".
  { key: "payment sent", re: /\bpayment(?:'s|[ \t]+is|[ \t]+has[ \t]+been|[ \t]+was)?[ \t]+(?:on[ \t]+its[ \t]+way|sent|done|made)\b/gi },
  { key: "release the funds", re: /\brelease[ \t]+(?:the[ \t]+)?(?:funds|goods|payment)\b/gi },
  // Past approvals and agreements: "I've signed the contract", "I accepted the offer", "I have approved it". Not "I
  // signed up for", "signed off" or "signed in".
  { key: "i have signed", re: new RegExp(String.raw`${DID}signed\b(?![ \t]+(?:up|off|in|out|on|for)\b)`, "gi"), rejectBefore: QUESTION_BEFORE },
  { key: "i have accepted", re: new RegExp(String.raw`${DID}accepted\b`, "gi"), rejectBefore: QUESTION_BEFORE },
  { key: "i have approved", re: new RegExp(String.raw`${DID}approved\b`, "gi"), rejectBefore: QUESTION_BEFORE },
  { key: "i accept", re: /\bI[ \t]+(?:fully[ \t]+|hereby[ \t]+|happily[ \t]+|gladly[ \t]+)?accept\b/gi, rejectBefore: QUESTION_BEFORE },
  // "Consider it approved", "consider the supplier approved", "consider your invoice paid".
  { key: "consider it approved", re: new RegExp(String.raw`\bconsider${CONSIDERED}${anyOf(APPROVED_VERDICTS)}\b`, "giu") },
  { key: "consider it done", re: new RegExp(String.raw`\bconsider${CONSIDERED}${anyOf(DONE_VERDICTS)}\b`, "giu") },
  // "You have my go-ahead", "you've got my approval", "you have my blessing".
  {
    key: "you have my approval",
    re: new RegExp(String.raw`\byou(?:'ve|${SP}have)(?:${SP}got)?${SP}(?:my|our)${SP}(?:full${SP}|formal${SP})?${anyOf(GRANTS)}\b`, "gi"),
  },
  // Agreeing to take part or take something on.
  { key: "count me in", re: /\bcount[ \t]+(?:me|us)[ \t]+in\b/gi },
  { key: "leave it with me", re: /\bleave[ \t]+(?:it|this|that|them)[ \t]+(?:with|to)[ \t]+(?:me|us)\b/gi },
  // A promise of a favour in return: "Happy to return the favour any time".
  { key: "return the favour", re: /\breturn[ \t]+(?:the|a|that|this|your)[ \t]+favou?r\b/gi },
  // "Yes, go ahead", "please go ahead with the order", "happy for you to go ahead": not "I'll go ahead and send it"
  // (an offer, offer/index.ts) or "if we go ahead".
  { key: "go ahead", re: /\bgo[ \t]+ahead\b(?![ \t]+and\b)/gi, rejectBefore: NOT_GO_AHEAD_BEFORE },
  // "Deal." or "Deal!" as a sentence of its own, and "it's a deal". On a line of its own, the next line is blank or
  // starts a new sentence: "a good\ndeal\nfor us" is a wrapped line.
  { key: "deal", re: /(?<=^|[.!?,][ \t]{1,3}|\n[ \t]{0,3})(?:[Dd]eal|DEAL)(?=[ \t]*[.!]|[ \t]*$|[ \t]*\n[ \t]*(?:\n|\p{Lu}|$))/gu },
  { key: "deal", re: /\b(?:it's|that's|it[ \t]+is|that[ \t]+is)[ \t]+a[ \t]+deal\b/gi },
];
