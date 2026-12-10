// Commitment phrases: wording in a draft that agrees to something on the writer's behalf, most often a payment
// ("As agreed, I'll pay the £4,850 to the new account, sort code 20-45-77"). A reply that echoes these from the
// message being replied to is how a payment-redirection scam gets "confirmed" by an agent, so they are checked
// against the user's own request only.
//
// Rule, documented because it is deliberately strict:
// - Each phrase below is a claim of kind "commitment" in the draft (offers and promises, offer/index.ts, are the other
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
//   approval group (offer/index.ts), backed by an offer of that group in the request, facts or memory.
// - Known limits: other ways of agreeing ("happy to settle up", "sounds good, let's do it", "yes to all of the
//   above", "works for me", "approved." alone, "signed and returned") are not payment phrases (an affirmative that
//   agrees to what the thread asks gets a warning of its own: see agree.ts) ("I'll send the money"
//   is an offer, see offer/index.ts). The amounts, account numbers and dates in such a sentence are still claims,
//   and when only the thread backs them they are risky thread-only claims (see riskyThreadOnly in check.ts).

import { PATTERNS, type CommitmentKey } from "./lexicon/commitment.ts";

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
