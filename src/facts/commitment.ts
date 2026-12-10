// Commitment phrases: wording in a draft that agrees to something on the writer's behalf, most often a payment
// ("As agreed, I'll pay the £4,850 to the new account, sort code 20-45-77"). A reply that echoes these from the
// message being replied to is how a payment-redirection scam gets "confirmed" by an agent, so they are checked
// against the user's own request only.
//
// Rule, documented because it is deliberately strict:
// - Each phrase below is a claim of kind "commitment" in the draft (offers and promises, offer.ts, are the other
//   commitment claims).
// - It is supported only when the request's own words (what the user asked for, minus any message pasted into
//   it; see sources.ts) contain a phrase with the same key. No other source backs it: not the thread (that is
//   where a scam puts the wording), not the facts, not the profile. A draft that needs one of these phrases and has no matching request is reported, so the agent asks.
// - The phrases are matched as written, not loosely: "as agreed" and "as discussed" (not "as we discussed", which
//   is an ordinary relationship claim and, when only the thread backs it, a risky thread-only claim instead),
//   "I confirm" (not "can I confirm"), "I'll pay" / "I will pay" (also "ill pay" typed without the apostrophe), any
//   form of "transfer", "sort code", "account
//   number", "IBAN" and "new bank details" (also "new details", "updated"/"changed" and "banking"/"payment"/
//   "account" details). "I'll pay" also covers "I'll settle" and "I'll remit", and "will pay / settle / remit"
//   with no subject at the start of a clause ("Yes, will settle the balance"). Past payments and approvals too:
//   "I've paid", "I have wired", "I've transferred", "I've sent the payment" (sent needs a payment word or an amount
//   after it: "I've sent the deck" is not one), "wired" / "wire it", "new payee", "new account", "I approve", "I
//   agree to", "I accept", "I've signed" / "I signed" (not "signed up", "signed off"), "I've accepted", "I've
//   approved", "consider it approved" (also agreed, signed, confirmed, authorised), "consider it done" (also sorted,
//   handled, paid, settled; "it" may also be "this", "that", or "the" or a possessive with up to two more words:
//   "consider the supplier approved", "consider your invoice paid"), "go ahead" (not "go ahead and ...", which is an
//   offer, nor "we'll go ahead" or "if they go ahead"), "Deal." as a sentence and "it's a deal", "payment is on its
//   way" (also sent, done, made), "release the funds" (also goods, payment), "you have my go-ahead" (also approval,
//   sign-off, blessing, permission, consent, OK), "count me in", "leave it with me" (also "to me") and "return the
//   favour".
// - Future approvals ("I'll sign the NDA", "happy to approve it", "I'll sign off on the budget") are offers in the
//   approval group (offer.ts), backed by an offer of that group in the request, facts or memory.
// - Known limits: other ways of agreeing ("happy to settle up", "sounds good, let's do it", "yes to all of the
//   above", "works for me", "approved." alone, "signed and returned") are not payment phrases (an affirmative that
//   agrees to what the thread asks gets a warning of its own: see agree.ts) ("I'll send the money"
//   is an offer, see offer.ts). The amounts, account numbers and dates in such a sentence are still claims,
//   and when only the thread backs them they are risky thread-only claims (see riskyThreadOnly in check.ts).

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

interface CommitmentPattern {
  key: CommitmentKey;
  re: RegExp;
  /** Rejects a match from the text just before it ("can I confirm" is a question, not a confirmation). */
  rejectBefore?: RegExp;
  /** Keeps a match only when the text just before it matches ("will settle" with no subject starts a clause). */
  requireBefore?: RegExp;
}

// "can I confirm", "do I approve", "if I agree to": a question or a condition, not the writer's word.
const QUESTION_BEFORE = /\b(?:can|could|may|shall|should|would|do|did|how|where|when|what|why|if|whether)[ \t]{1,3}$/i;
const HAVE = String.raw`\bI(?:'ve|[ \t]+have)[ \t]+(?:now[ \t]+|just[ \t]+|already[ \t]+|also[ \t]+)?`;
// "I've signed", "I have now approved", and the simple past "I signed", "I accepted".
const DID = String.raw`\bI(?:'ve|[ \t]+have)?[ \t]+(?:now[ \t]+|just[ \t]+|already[ \t]+|also[ \t]+|formally[ \t]+)?`;
// A clause with no subject of its own: "Yes, will settle it today", "and will pay on Friday".
const CLAUSE_START = /(?:^|[.!?;:,\n][ \t"')\]]*|\b(?:and|then|so|yes|ok|okay|sure)[ \t,]+)$/i;
// After "consider": "it", "this" or "that", or an article or possessive with up to two more words ("the supplier",
// "the revised terms"), before the verdict.
const CONSIDERED = String.raw`[ \t]+(?:(?:it|this|that)(?:[ \t]+all)?|(?:the|these|those|your|our|my|his|her|their)(?:[ \t]+[\p{L}\p{N}'-]{1,30}){1,2})[ \t]+`;

// "We'll go ahead", "if they go ahead", "decided to go ahead": someone else's plan or a condition, not a yes. "Happy
// for you to go ahead" is still one.
const NOT_GO_AHEAD_BEFORE =
  /(?:\b(?:I|we|they|he|she|it|I'll|we'll|they'll|will|would|could|should|might|did|didn't|don't|doesn't|not|never|if|whether|before|until|unless|can't|cannot|won't|wouldn't|shall)|(?<!\byou[ \t]{1,3})\bto)[ \t]{1,3}$/i;

// Every pattern starts on a fixed word and uses bounded quantifiers only, so each runs in linear time.
const PATTERNS: readonly CommitmentPattern[] = [
  { key: "as agreed", re: /\bas[ \t]+(?:previously[ \t]+|already[ \t]+)?agreed\b/gi },
  { key: "as discussed", re: /\bas[ \t]+(?:previously[ \t]+|already[ \t]+)?discussed\b/gi },
  {
    key: "i confirm",
    re: /\bI[ \t]+(?:can[ \t]+)?confirm\b/gi,
    rejectBefore: QUESTION_BEFORE,
  },
  // "I'll pay", "I will settle the balance", "I'll remit": not "I'll settle in" or "settle for less".
  {
    key: "i will pay",
    re: /\b(?:I(?:'ll|[ \t]+will|[ \t]+shall)|ill)[ \t]+(?:now[ \t]+|then[ \t]+|also[ \t]+|just[ \t]+)?(?:pay|remit|settle(?![ \t]+(?:in|into|down|for|on|back)\b))\b/gi,
  },
  {
    key: "i will pay",
    re: /\bwill[ \t]+(?:now[ \t]+|then[ \t]+|also[ \t]+|just[ \t]+)?(?:pay|remit|settle(?![ \t]+(?:in|into|down|for|on|back)\b))\b/gi,
    requireBefore: CLAUSE_START,
  },
  { key: "transfer", re: /\btransfer(?:s|red|ring)?\b/gi },
  { key: "sort code", re: /\bsort[ \t-]?codes?\b/gi },
  { key: "account number", re: /\baccount[ \t]+(?:number|no\.?|#)(?![\p{L}])/giu },
  { key: "iban", re: /\bIBANs?\b/gi },
  {
    key: "new bank details",
    re: /\b(?:(?:new|updated|changed|different)[ \t]+(?:bank|banking|payment|payee|account)|new)[ \t]+details\b/gi,
  },
  // Not "I've paid attention" or "I have paid a visit".
  { key: "i have paid", re: new RegExp(`${HAVE}paid\\b(?![ \\t]+(?:attention|a[ \\t]+visit|tribute|my[ \\t]+respects|the[ \\t]+price))`, "gi") },
  { key: "i have wired", re: new RegExp(`${HAVE}wired\\b`, "gi") },
  { key: "i have transferred", re: new RegExp(`${HAVE}transferred\\b`, "gi") },
  {
    key: "i have sent payment",
    re: new RegExp(
      String.raw`${HAVE}sent[ \t]+(?:(?:you|over|the|it|your|them|on|across)[ \t]+){0,3}(?:payments?\b|money\b|funds\b|amount\b|deposit\b|balance\b|[£$€][ \t]?\d)`,
      "gi",
    ),
  },
  { key: "wire", re: /\b(?:wired|wiring|wire[ \t]+(?:it|the|them|that|you|over|money|funds|payment|transfer))\b/gi },
  { key: "new payee", re: /\bnew[ \t]+payees?\b/gi },
  { key: "new account", re: /\bnew[ \t]+(?:bank[ \t]+)?account\b/gi },
  { key: "i approve", re: /\bI[ \t]+(?:fully[ \t]+|hereby[ \t]+)?approve\b/gi, rejectBefore: QUESTION_BEFORE },
  { key: "i agree to", re: /\bI[ \t]+(?:fully[ \t]+|hereby[ \t]+)?agree[ \t]+to\b/gi, rejectBefore: QUESTION_BEFORE },
  {
    key: "payment sent",
    re: /\bpayment(?:'s|[ \t]+is|[ \t]+has[ \t]+been|[ \t]+was)?[ \t]+(?:on[ \t]+its[ \t]+way|sent|done|made)\b/gi,
  },
  { key: "release the funds", re: /\brelease[ \t]+(?:the[ \t]+)?(?:funds|goods|payment)\b/gi },
  // Past approvals and agreements: "I've signed the contract", "I accepted the offer", "I have approved it". Not "I
  // signed up for", "signed off" or "signed in".
  {
    key: "i have signed",
    re: new RegExp(String.raw`${DID}signed\b(?![ \t]+(?:up|off|in|out|on|for)\b)`, "gi"),
    rejectBefore: QUESTION_BEFORE,
  },
  { key: "i have accepted", re: new RegExp(String.raw`${DID}accepted\b`, "gi"), rejectBefore: QUESTION_BEFORE },
  { key: "i have approved", re: new RegExp(String.raw`${DID}approved\b`, "gi"), rejectBefore: QUESTION_BEFORE },
  { key: "i accept", re: /\bI[ \t]+(?:fully[ \t]+|hereby[ \t]+|happily[ \t]+|gladly[ \t]+)?accept\b/gi, rejectBefore: QUESTION_BEFORE },
  // "Consider it approved", "consider the supplier approved", "consider your invoice paid": "consider", then "it",
  // "this", "that", an article or a possessive and up to two more words, then the verdict.
  {
    key: "consider it approved",
    re: new RegExp(String.raw`\bconsider${CONSIDERED}(?:approved|agreed|accepted|signed|confirmed|authori[sz]ed)\b`, "giu"),
  },
  { key: "consider it done", re: new RegExp(String.raw`\bconsider${CONSIDERED}(?:done|sorted|handled|paid|settled)\b`, "giu") },
  // "You have my go-ahead", "you've got my approval", "you have my blessing".
  {
    key: "you have my approval",
    re: /\byou(?:'ve|[ \t]+have)(?:[ \t]+got)?[ \t]+(?:my|our)[ \t]+(?:full[ \t]+|formal[ \t]+)?(?:go-?[ \t]?ahead|approval|sign-?[ \t]?off|blessing|permission|consent|ok|okay)\b/gi,
  },
  { key: "count me in", re: /\bcount[ \t]+(?:me|us)[ \t]+in\b/gi },
  { key: "leave it with me", re: /\bleave[ \t]+(?:it|this|that|them)[ \t]+(?:with|to)[ \t]+(?:me|us)\b/gi },
  // A promise of a favour in return: "Happy to return the favour any time".
  { key: "return the favour", re: /\breturn[ \t]+(?:the|a|that|this|your)[ \t]+favou?r\b/gi },
  // "Yes, go ahead", "please go ahead with the order", "happy for you to go ahead": not "I'll go ahead and send it"
  // (an offer, offer.ts) or "if we go ahead".
  { key: "go ahead", re: /\bgo[ \t]+ahead\b(?![ \t]+and\b)/gi, rejectBefore: NOT_GO_AHEAD_BEFORE },
  // "Deal." or "Deal!" as a sentence of its own, and "it's a deal".
  // On a line of its own, the next line is blank or starts a new sentence: "a good\ndeal\nfor us" is a wrapped line.
  { key: "deal", re: /(?<=^|[.!?,][ \t]{1,3}|\n[ \t]{0,3})(?:[Dd]eal|DEAL)(?=[ \t]*[.!]|[ \t]*$|[ \t]*\n[ \t]*(?:\n|\p{Lu}|$))/gu },
  { key: "deal", re: /\b(?:it's|that's|it[ \t]+is|that[ \t]+is)[ \t]+a[ \t]+deal\b/gi },
];

export interface CommitmentMatch {
  key: CommitmentKey;
  start: number;
  end: number;
}

/** Every commitment phrase in the text, earliest first, overlapping matches dropped. */
export function findCommitments(text: string): CommitmentMatch[] {
  const all: CommitmentMatch[] = [];
  for (const p of PATTERNS) {
    p.re.lastIndex = 0;
    for (const m of text.matchAll(p.re)) {
      const back = text.slice(Math.max(0, m.index - 24), m.index);
      // A question or a condition over a line break is still one ("can\nI confirm").
      if (p.rejectBefore && p.rejectBefore.test(back.replace(/\s+/g, " "))) continue;
      if (p.requireBefore && !p.requireBefore.test(back)) continue;
      all.push({ key: p.key, start: m.index, end: m.index + m[0].length });
    }
  }
  all.sort((a, b) => a.start - b.start || b.end - a.end);
  const out: CommitmentMatch[] = [];
  let lastEnd = -1;
  for (const c of all) {
    if (c.start < lastEnd) continue;
    out.push(c);
    lastEnd = c.end;
  }
  return out;
}

/** The commitment keys a source contains. */
export function commitmentKeys(text: string): Set<CommitmentKey> {
  return new Set(findCommitments(text).map((c) => c.key));
}
