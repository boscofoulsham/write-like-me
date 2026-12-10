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
//   "I confirm" (not "can I confirm"), "I'll pay" / "I will pay", any form of "transfer", "sort code", "account
//   number", "IBAN" and "new bank details" (also "new details", "updated"/"changed" and "banking"/"payment"/
//   "account" details). Past payments and approvals too: "I've paid", "I have wired", "I've transferred", "I've
//   sent the payment" (sent needs a payment word or an amount after it: "I've sent the deck" is not one), "wired" /
//   "wire it", "new payee", "new account", "I approve", "I agree to", "payment is on its way" (also sent, done,
//   made) and "release the funds" (also goods, payment).
// - Known limits: other ways of agreeing to pay ("happy to settle up") are not payment phrases ("I'll send the
//   money" is an offer, see offer.ts). The amounts, account numbers and dates in such a sentence are still claims,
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
  | "release the funds";

interface CommitmentPattern {
  key: CommitmentKey;
  re: RegExp;
  /** Rejects a match from the text just before it ("can I confirm" is a question, not a confirmation). */
  rejectBefore?: RegExp;
}

// "can I confirm", "do I approve", "if I agree to": a question or a condition, not the writer's word.
const QUESTION_BEFORE = /\b(?:can|could|may|shall|should|would|do|did|how|where|when|what|why|if|whether)[ \t]{1,3}$/i;
const HAVE = String.raw`\bI(?:'ve|[ \t]+have)[ \t]+(?:now[ \t]+|just[ \t]+|already[ \t]+|also[ \t]+)?`;

// Every pattern starts on a fixed word and uses bounded quantifiers only, so each runs in linear time.
const PATTERNS: readonly CommitmentPattern[] = [
  { key: "as agreed", re: /\bas[ \t]+(?:previously[ \t]+|already[ \t]+)?agreed\b/gi },
  { key: "as discussed", re: /\bas[ \t]+(?:previously[ \t]+|already[ \t]+)?discussed\b/gi },
  {
    key: "i confirm",
    re: /\bI[ \t]+(?:can[ \t]+)?confirm\b/gi,
    rejectBefore: QUESTION_BEFORE,
  },
  { key: "i will pay", re: /\bI(?:'ll|[ \t]+will|[ \t]+shall)[ \t]+(?:now[ \t]+|then[ \t]+|also[ \t]+)?pay\b/gi },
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
      if (p.rejectBefore && p.rejectBefore.test(text.slice(Math.max(0, m.index - 20), m.index))) continue;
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
