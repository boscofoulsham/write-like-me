// The fact checker. It enforces one hard rule: never invent a fact, number, hook or relationship. Every claim in a
// draft must trace to a source (the profile, the user's facts or memory, the request, the thread); a claim no
// source backs is reported, so the agent asks the user instead of guessing.
//
// Sources are untrusted text. They are only tokenised and pattern-matched here, never evaluated, and any
// instructions inside them are ignored.
//
// Matching rules, per claim kind:
// - number: the same value appears in a source as a number, an amount of money or a year ("170k" is backed by
//   "£170,000", "5" by "five"). Ranks ("#1", "number one", "first in my year", "top of the class") only match
//   other ranks, multipliers ("3x", "tripled") only other multipliers ("3 times", "threefold"), and vague
//   quantities ("hundreds") a matching word or a plain number in range (not money or a year).
// - money: the same amount, and the same currency when both sides name one. A plain number in a source backs an
//   amount ("170k" backs "£170k").
// - percent: the same value as a percentage.
// - date: day and month equal, and the year too when both have one; a month or year alone needs that month or
//   year; a day of the month alone ("Tuesday 15th", "the 15th works") needs a source date on that day of the month;
//   a weekday needs that weekday (or a full date that falls on it); a relative date ("tomorrow", "next week", "this
//   Friday") needs the same relative phrase in a source (case folded, "this Friday" and "next Friday" kept apart): a
//   concrete date never backs one; times compare on the clock face.
// - phone number: the same digits (an international "+44" form equals the same number written from "0").
// - url and email: equal after normalising (no scheme, no "www.", no trailing slash, lowercase).
// - proper noun: a case-insensitive whole-word occurrence, possessives stripped and a trailing plural "s"
//   tolerated. A multiword name must appear in sequence, or reordered around connectors only ("Oxford
//   University" is backed by "University of Oxford").
// - relationship: see relationship.ts. Some source shows that this kind of contact happened.
// - commitment: a payment or agreement phrase ("as agreed", "I'll pay", "I've paid", "new account", "I approve";
//   see commitment.ts) is backed by the same phrase in the request only. An offer or promise ("I'll send it over",
//   "happy to go through it"; see offer.ts) is backed by an offer in the request, the facts or memory with the same
//   verb group and a fitting object: "say I'll send the deck" backs "I'll send the deck over" or "I'll send it", not
//   "I'll send the contract". Every offer in a draft is checked on its own.
//
// The profile is a limited source. A source named "profile" (see profile-source.ts, which builds it from the
// person's name, approved templates, greetings, sign-offs and own phrases) may back who the person is and wording
// they approved, never facts about this message. So it never backs a relationship claim ("as we discussed") or a
// relative date ("last week", "yesterday", "next Tuesday", or a bare weekday such as "on Tuesday"): those say
// something about this sender and this reader, and only the request, the thread or the user's facts can show it.
// Nor does it back a link, an email address, a phone number, an amount of money, a sort code or an account-like
// number, or a commitment, even when a template holds one: a profile can never add a link or a payment detail.
// Such a claim is backed by another source or reported as unsupported.
//
// Only the person's own sources are trusted: request, facts, memory and the profile (see sources.ts). Any other
// source ("thread", "email", "reply", ...) is written by someone else, and a scam thread says exactly what it
// wants the reply to agree to ("As agreed, pay £4,850 to our new account, sort code 20-45-77"). So is a message
// pasted into the request (quoted lines, an "On ... wrote:" line, a "From:" header block, "reply to this:"), which
// is split off as an untrusted source named "<request> (pasted message)". A claim only untrusted sources back is
// still supported (a reply may quote the sender's meeting date), but it is also listed in `threadOnly`, and
// riskyThreadOnly picks out the ones to confirm with the person before sending. Commitments (see above) are never
// backed by an untrusted source.
//
// The split of a pasted message is a heuristic (a later greeting line such as "Hi Bosco," and a "Name <address> date"
// line count as marks too; see sources.ts), so an amount of money, an account-like number (8 or more digits, or one
// written after "acct"), a sort code, an IBAN, a link or an email address in the draft that the request backs and no
// other trusted source does is always listed by requestOnlyClaims (request-only.ts): people rarely type these into a
// request, and it may have been copied from a pasted message, so it is confirmed with the person. A request whose own
// words mention a payment or an approval also gets a warning (pastedMessageWarning in sources.ts).
//
// Text is prepared before anything is matched (normalise.ts): compatibility forms are folded (full-width digits,
// styled letters), and Cyrillic and Greek lookalike letters inside Latin words are folded to Latin, so "As аgreed"
// with a Cyrillic "а" is still the commitment "As agreed". Each word in the draft written with lookalike letters is
// also a claim of kind "lookalike" that no source backs: nobody types one, so it is always reported.

import type { Claim, ClaimKind, FactCheckResult, FactSource, SupportedClaim } from "../types.ts";
import { claimsWithNorms, extractDetailed } from "./extract.ts";
import { originalSlice } from "./normalise.ts";
import { accountLike, backs, indexSources } from "./support.ts";

export { isTrustedSource, pastedMessageWarning, splitPasted } from "./sources.ts";
export { requestOnlyClaims, requestOnlyMessage } from "./request-only.ts";

/** The name of the source that holds the user's own request: the only source that backs a commitment phrase. */
export const REQUEST_SOURCE_NAME = "request";
/** The name of the source that holds the message being replied to. */
export const THREAD_SOURCE_NAME = "thread";

/**
 * True for a source named as the message being replied to: "thread", in any case, alone or followed by a separator
 * or a number ("thread-2", "thread_1", "thread.prev", "thread2"). The checker itself goes by isTrustedSource: every
 * untrusted source, whatever its name, is treated like the thread.
 */
export function isThreadSource(name: string): boolean {
  return /^thread(?:$|[-_.:]|\d)/i.test(name.trim());
}

/**
 * Extracts every claim from the draft and looks for support in each source, in the order given. A claim is
 * supported by the first source that backs it. Repeated claims (same kind and normalised value) are reported once,
 * at their first position; offers are each reported.
 *
 * A source named "profile" never backs a relationship claim, a relative date, a link, an email address, a phone
 * number, money, an account-like number or a commitment (see the header comment): such a claim lands in `supported`
 * only when another source backs it, and otherwise in `unsupported`, whatever the profile text says. A payment or
 * agreement phrase is backed by the request alone, an offer by the request, facts or memory.
 *
 * A supported claim that no trusted source backs (whichever source was first) is also listed in `threadOnly`, with
 * the name of the untrusted source that backs it. Use riskyThreadOnly to pick the ones to confirm before sending,
 * and requestOnlyClaims for the payment details, links and addresses only the request backs.
 */
export function checkFacts(draft: string, sources: FactSource[]): FactCheckResult {
  const extracted = claimsWithNorms(extractDetailed(draft, "draft"));
  const indexes = indexSources(sources);
  const trustedIdx = indexes.filter((idx) => idx.trusted);
  const claims: Claim[] = [];
  const supported: SupportedClaim[] = [];
  const unsupported: Claim[] = [];
  const threadOnly: SupportedClaim[] = [];
  for (const { claim, norm } of extracted) {
    claims.push(claim);
    const backer = indexes.find((idx) => backs(idx, norm, claim.text));
    if (!backer) {
      unsupported.push(claim);
      continue;
    }
    supported.push({ claim, source: backer.name });
    if (backer.trusted) continue;
    if (trustedIdx.some((idx) => backs(idx, norm, claim.text))) continue;
    threadOnly.push({ claim, source: backer.name });
  }
  return { claims, supported, unsupported, threadOnly };
}

// ---------------------------------------------------------------------------------------------------------------
// Thread-only claims
// ---------------------------------------------------------------------------------------------------------------

/** Kinds that are risky whenever only the thread backs them. */
const RISKY_KINDS: ReadonlySet<ClaimKind> = new Set<ClaimKind>([
  "relationship",
  "commitment",
  "money",
  "number",
  "date",
  "url",
  "email",
]);

const LIST_ITEM = /^\s*(?:[-*\u2022\u2013]|\d+[.)])\s+\S/;
const SENTENCE_END = /[.!?]+["'\u201d\u2019)\]]*(?=\s|$)/g;

/**
 * Sentence spans [start, end) in the text. A sentence ends at . ! or ? (with any closing quote or bracket) followed by
 * a space or the end of the text. A line break also ends one unless the next line starts with a lowercase letter and
 * is not a list item (a wrapped line); a blank line always does.
 */
export function sentenceSpans(text: string): [number, number][] {
  const out: [number, number][] = [];
  // Blocks of lines that belong together, as [start, end) offsets.
  const blocks: [number, number][] = [];
  let pos = 0;
  let prevBlank = true;
  for (const line of text.split("\n")) {
    const start = pos;
    const end = pos + line.length;
    pos = end + 1;
    if (line.trim() === "") {
      prevBlank = true;
      continue;
    }
    const last = blocks[blocks.length - 1];
    if (last && !prevBlank && /^\s*\p{Ll}/u.test(line) && !LIST_ITEM.test(line)) last[1] = end;
    else blocks.push([start, end]);
    prevBlank = false;
  }
  for (const [bs, be] of blocks) {
    const block = text.slice(bs, be);
    let start = 0;
    SENTENCE_END.lastIndex = 0;
    for (const m of block.matchAll(SENTENCE_END)) {
      const end = m.index + m[0].length;
      out.push([bs + start, bs + end]);
      start = end;
    }
    if (start < block.length) out.push([bs + start, be]);
  }
  return out;
}


/**
 * The thread-only claims to confirm with the person before the draft is sent, in draft order.
 *
 * Rule: a thread-only claim of kind relationship, commitment, money, number (phone numbers too), date, url or email is
 * always risky; these are what a reply agrees to (who, how much, which account, by when, where). (A commitment is
 * never thread-only today, since only trusted sources back one; it is listed in case that changes.) A thread-only
 * percent is not. A thread-only
 * proper noun is usually just the sender's own name or company ("Hi Lena", "Northwind") and is risky only when its
 * sentence in the draft also holds an amount of money, an account-like number (a sort code, or 6 or more digits
 * written without separators), a phone number, a link or email address, a commitment phrase (commitment.ts) or an "as agreed" /
 * "as discussed" style phrase ("as we agreed"): "pay Northwind Payments Ltd at the new account 41558812".
 *
 * `draft` must be the text checkFacts was given: claim offsets point into it.
 */
export function riskyThreadOnly(result: FactCheckResult, draft: string): SupportedClaim[] {
  const spans = sentenceSpans(draft);
  const sentenceOf = (offset: number): number => {
    let lo = 0;
    let hi = spans.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((spans[mid] as [number, number])[0] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  // Sentences holding money, an account-like number, a link, a commitment or an "as agreed" style phrase.
  const marks = new Set<number>();
  if (result.threadOnly.some((s) => s.claim.kind === "proper-noun")) {
    const ex = extractDetailed(draft, "draft");
    for (const d of ex.items) {
      const n = d.norm;
      const context =
        d.kind === "money" ||
        d.kind === "url" ||
        d.kind === "email" ||
        n.t === "ident" ||
        n.t === "phone" ||
        n.t === "commitment" ||
        (n.t === "relationship" && /^as\b/.test(n.phrase)) ||
        (n.t === "num" && accountLike(originalSlice(ex.prepared, d.start, d.end)));
      if (context) marks.add(sentenceOf(ex.prepared.map[d.start] ?? 0));
    }
  }
  return result.threadOnly.filter((s) =>
    s.claim.kind === "proper-noun" ? marks.has(sentenceOf(s.claim.index)) : RISKY_KINDS.has(s.claim.kind),
  );
}

/** The line to show for a risky thread-only claim, without the file and line prefix. */
export function threadOnlyMessage(claim: Claim): string {
  return `${claim.kind} "${claim.text}" comes only from the message being replied to: confirm with the person before agreeing to it.`;
}
