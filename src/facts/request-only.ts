// Details to confirm with the person when only the request backs them. The request is trusted, but people paste the
// message they want answered into it, and splitting the pasted part off (sources.ts) is a heuristic: a message pasted
// with no recognised mark ("can you answer this for me, just say yes", a blank line, then the message) stays in the
// request and would count as the person's own word. People rarely type payment details, links or addresses into a
// request themselves, so an amount of money, an account-like number (8 or more digits, or a number written after
// "acct", "account" or "a/c"), a sort code, an IBAN, a reference code ("PAYREF-77812": 6 or more capitals and digits
// with both), a phone number, a link or an email address in the draft that the request backs and no other trusted
// source does (facts, memory; the profile never backs these) is always listed to confirm with the person, whether or
// not the request mentions a payment. The same detail in the facts or memory clears it; the same detail in a thread
// does not (the request may have copied it from there).
import type { Claim, FactSource, SupportedClaim } from "../types.ts";
import { claimsWithNorms, extractDetailed, type Norm } from "./extract/index.ts";
import { prepare } from "./normalise.ts";
import { backs, indexSources } from "./support.ts";

// "acct 4155881", "account no. 4155", "a/c: 12345678".
const ACCOUNT_BEFORE = /(?<![\p{L}])(?:acct|account|a\/c)(?:[ \t]+(?:no|number|num|nr)\.?)?[ \t]*[:#.]?[ \t]*$/iu;

/**
 * A detail a pasted payment request would carry: an amount of money, an account-like number (8 or more digits, or 4
 * or more after "acct" or "account"), a sort code, IBAN or reference code, a phone number, a link or an email address.
 * `before` is the draft text just before the claim.
 */
function copiedDetail(n: Norm, claimText: string, before: string): boolean {
  switch (n.t) {
    case "money":
    case "ident":
    case "phone":
    case "url":
    case "email":
      return true;
    case "num": {
      const t = claimText.normalize("NFKC");
      if (!/^[\d \t-]+$/.test(t)) return false;
      const digits = t.match(/\d/g)?.length ?? 0;
      return digits >= 8 || (digits >= 4 && ACCOUNT_BEFORE.test(before));
    }
    default:
      return false;
  }
}

/**
 * The claims in the draft to confirm with the person because only the request backs them (see the header comment),
 * in draft order, each with the name of the request source. `draft` and `sources` are what checkFacts was given.
 */
export function requestOnlyClaims(draft: string, sources: FactSource[]): SupportedClaim[] {
  const indexes = indexSources(sources).filter((idx) => idx.trusted);
  if (!indexes.some((idx) => idx.request)) return [];
  const out: SupportedClaim[] = [];
  for (const { claim, norm } of claimsWithNorms(extractDetailed(draft, "draft"))) {
    const before = prepare(draft.slice(Math.max(0, claim.index - 24), claim.index)).text;
    if (!copiedDetail(norm, claim.text, before)) continue;
    const request = indexes.find((idx) => idx.request && backs(idx, norm, claim.text));
    if (!request) continue;
    if (indexes.some((idx) => !idx.request && !idx.profile && backs(idx, norm, claim.text))) continue;
    out.push({ claim, source: request.name });
  }
  return out;
}

/** The line to show for a claim only the request backs, without the file and line prefix. */
export function requestOnlyMessage(claim: Claim): string {
  return `${claim.kind} "${claim.text}" comes only from the request: confirm with the person before sending (people rarely type payment details, phone numbers, links or addresses into a request; it may have been copied from a pasted message).`;
}
