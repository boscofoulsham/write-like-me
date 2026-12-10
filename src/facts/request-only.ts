// Details to confirm when the request mentions a payment. The request is trusted, but people paste the message they
// want answered into it, and splitting the pasted part off (sources.ts) is a heuristic. So when the request's own
// words mention a payment ("pay", "invoice", "as agreed", "sort code", "new account"; see requestMentionsPayment),
// an amount of money, an account-like number (8 or more digits), a sort code, a link or an email address in the
// draft that the request backs and no other trusted source does (facts, memory; the profile never backs these) is
// listed to confirm with the person: it may have been copied from a pasted payment request. The same detail in a
// thread does not clear it: the request may have copied it from there. A request without payment wording ("say I'll
// send the deck Friday") lists nothing.
import type { Claim, FactSource, SupportedClaim } from "../types.ts";
import { claimsWithNorms, extractDetailed, type Norm } from "./extract.ts";
import { requestMentionsPayment } from "./sources.ts";
import { backs, indexSources } from "./support.ts";

/**
 * A detail a pasted payment request would carry: an amount of money, an account-like number (8 or more digits), a
 * sort code, a link or an email address.
 */
function copiedDetail(n: Norm, claimText: string): boolean {
  switch (n.t) {
    case "money":
    case "ident":
    case "url":
    case "email":
      return true;
    case "num":
      return /^[\d \t-]+$/.test(claimText) && (claimText.match(/\d/g)?.length ?? 0) >= 8;
    default:
      return false;
  }
}

/**
 * The claims in the draft to confirm with the person because only a request that mentions a payment backs them
 * (see the header comment), in draft order, each with the name of the request source. Empty when no request's own
 * words mention a payment. `draft` and `sources` are what checkFacts was given.
 */
export function requestOnlyClaims(draft: string, sources: FactSource[]): SupportedClaim[] {
  if (!requestMentionsPayment(sources)) return [];
  const indexes = indexSources(sources).filter((idx) => idx.trusted);
  const out: SupportedClaim[] = [];
  for (const { claim, norm } of claimsWithNorms(extractDetailed(draft, "draft"))) {
    if (!copiedDetail(norm, claim.text)) continue;
    const request = indexes.find((idx) => idx.request && backs(idx, norm, claim.text));
    if (!request) continue;
    if (indexes.some((idx) => !idx.request && backs(idx, norm, claim.text))) continue;
    out.push({ claim, source: request.name });
  }
  return out;
}

/** The line to show for a claim only a request that mentions a payment backs, without the file and line prefix. */
export function requestOnlyMessage(claim: Claim): string {
  return `${claim.kind} "${claim.text}" comes only from the request, which mentions a payment: confirm with the person before sending (it may have been copied from a pasted message).`;
}
