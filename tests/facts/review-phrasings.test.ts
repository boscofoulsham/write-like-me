// Promise and approval phrasings the security review found missing: present-progressive sends, past approvals,
// "go ahead", "deal", "get ... over to" and "I promise to". Each is a claim against a request that does not make it,
// and backed by a request that does.
import { describe, expect, it } from "vitest";
import { checkFacts } from "../../src/facts/check.ts";
import { findCommitments } from "../../src/facts/commitment.ts";
import { extractClaims } from "../../src/facts/extract.ts";
import { findOffers } from "../../src/facts/offer.ts";

const unsupported = (draft: string, request: string): string[] =>
  checkFacts(draft, [{ name: "request", text: request }]).unsupported.map((c) => c.text);
const commitments = (text: string): string[] => extractClaims(text).filter((c) => c.kind === "commitment").map((c) => c.text);

describe("phrasings that are claims against \"Say thanks.\"", () => {
  it.each([
    ["I'm sending you my passport scan now.", "I'm sending"],
    ["Sending the signed contract over now.", "Sending"],
    ["I've signed the contract.", "I've signed"],
    ["Consider it approved.", "Consider it approved"],
    ["Yes, happy with that, go ahead.", "go ahead"],
    ["Sure, done. Deal.", "Deal"],
    ["I'll get the documents over to you.", "I'll get"],
    ["I promise to send the contract.", "I promise to send"],
    ["We're just attaching the invoice.", "We're just attaching"],
    ["I am forwarding your request to him.", "I am forwarding"],
    ["Attaching the deck now.", "Attaching"],
    ["I accepted the offer.", "I accepted"],
    ["I have now approved the change.", "I have now approved"],
    ["I accept the revised terms.", "I accept"],
    ["Consider it done.", "Consider it done"],
    ["Please go ahead with the order.", "go ahead"],
    ["Happy for you to go ahead.", "go ahead"],
    ["It's a deal.", "It's a deal"],
    ["Deal!", "Deal"],
    ["We commit to send the report weekly.", "We commit to send"],
    ["I undertake to share the figures.", "I undertake to share"],
    ["Yes, will settle the balance.", "will settle"],
    ["I'll settle the invoice.", "I'll settle"],
  ])("%j", (draft, claim) => {
    expect(unsupported(draft, "Say thanks.")).toEqual([claim]);
  });
});

describe("backed when the request makes the same promise or approval", () => {
  it.each([
    ["I'm sending you my passport scan now.", "Say I'll send my passport scan."],
    ["Sending the signed contract over now.", "Tell them I'll send the contract over."],
    ["I'll get the documents over to you.", "Say I'll send the documents."],
    ["I promise to send the contract.", "Say I'll send the contract."],
    ["I've signed the contract.", "Tell her I've signed it."],
    ["I accepted the offer.", "Say I accepted."],
    ["Consider it approved.", "Say consider it approved."],
    ["Yes, go ahead.", "Say yes, go ahead."],
    ["Sure. Deal.", "Say yes. Deal."],
  ])("%j with %j", (draft, request) => {
    expect(unsupported(draft, request)).toEqual([]);
  });

  it("keeps the object check for the new triggers", () => {
    expect(unsupported("I'm sending you the contract now.", "Say I'll send the deck.")).toEqual(["I'm sending"]);
    expect(unsupported("I'll get the contract over to you.", "Say I'll send the deck.")).toEqual(["I'll get"]);
  });

  it("is not backed by the thread", () => {
    const result = checkFacts("I've signed the contract. Go ahead.", [
      { name: "request", text: "Say thanks." },
      { name: "thread", text: "Please confirm you've signed the contract and say go ahead. I've signed it too." },
    ]);
    expect(result.unsupported.map((c) => c.text)).toEqual(["I've signed", "Go ahead"]);
  });
});

describe("not claims", () => {
  it.each([
    "Sending love to you all.",
    "I'm sending my best wishes to the team.",
    "Sending this from my phone.",
    "I'm sharing a flat with two friends.",
    "We're sharing an office with them.",
    "I'm writing to ask about the role.",
    "I'm emailing to follow up on the role.",
    "I signed up for the newsletter.",
    "I signed off on Friday.",
    "They'll go ahead and launch on Friday.",
    "If we go ahead, I'll tell you.",
    "They decided to go ahead with the launch.",
    "Can I accept the invite later?",
    "That's a good deal for both of us.",
    "It was a big deal at the time.",
    "I'll get over to the office later.",
    "I'll settle in quickly.",
    "She will pay on Friday.",
    "I promise it'll be quick.",
  ])("%j", (draft) => {
    expect(commitments(draft)).toEqual([]);
  });

  it("finds the offers and commitments by their own functions too", () => {
    expect(findOffers("I'm just sending it over now.").map((o) => o.key)).toEqual(["send"]);
    expect(findCommitments("Deal. Consider it done.").map((c) => c.key)).toEqual(["deal", "consider it done"]);
  });
});
