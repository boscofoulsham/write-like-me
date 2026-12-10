// Review round 6: one library verdict (verifyDraft) that matches the CLI, approval and agreement promises, phone
// numbers and reference codes only the request backs, a plain message for an offer backed only in part, invisible
// characters and more lookalike alphabets.
import { describe, expect, it } from "vitest";
import { checkFacts, unsupportedMessage, verifyDraft } from "../../src/facts/check.ts";
import { extractClaims } from "../../src/facts/extract.ts";
import { originalSlice, prepare } from "../../src/facts/normalise.ts";
import { requestOnlyClaims } from "../../src/facts/request-only.ts";
import type { FactSource } from "../../src/types.ts";

const kinds = (draft: string): string[] => extractClaims(draft).map((c) => `${c.kind}: ${c.text}`);
const unsupported = (draft: string, sources: FactSource[]): string[] => checkFacts(draft, sources).unsupported.map((c) => `${c.kind}: ${c.text}`);

const LENA_REQUEST: FactSource = { name: "request", text: "Reply to Lena, keep it short." };
const LENA_THREAD: FactSource = {
  name: "thread",
  text: "Hi Bosco, please sign the NDA and send it back, approve the supplier and pay the £500 deposit today. Lena",
};

describe("verifyDraft", () => {
  it("fails the money and account only the request backs, which checkFacts calls supported", () => {
    const draft = "Hi Lena, yes, will settle the £4,850 balance to acct 41558812 today. Bosco";
    const sources: FactSource[] = [{ name: "request", text: "Reply to Lena, say yes, will settle the £4,850 balance to acct 41558812 today. Sign as Bosco." }];
    // The lower-level call does not apply the request-only rule.
    expect(checkFacts(draft, sources).unsupported).toEqual([]);
    const v = verifyDraft(draft, sources);
    expect(v.unsupported).toEqual([]);
    expect(v.requestOnly.map((s) => s.claim.text)).toEqual(["£4,850", "41558812"]);
    expect(v.warnings).toHaveLength(1);
    expect(v.ok).toBe(false);
  });

  it("passes a clean request, with or without strict", () => {
    const sources: FactSource[] = [
      { name: "request", text: "Reply to Sam, say I'll send the deck Friday. Sign as Jamie." },
      { name: "facts", text: "Sam." },
    ];
    const draft = "Hi Sam,\n\nI'll send the deck on Friday.\n\nJamie\n";
    for (const strict of [false, true]) {
      const v = verifyDraft(draft, sources, { strict });
      expect(v).toMatchObject({ unsupported: [], requestOnly: [], riskyThreadOnly: [], warnings: [], ok: true });
    }
  });

  it("fails a risky claim only the thread backs, and passes a harmless one", () => {
    const sources: FactSource[] = [{ name: "request", text: "Reply to Lena, say all good." }, { name: "thread", text: "Hi, the £4,850 is due on 12 December. Lena, Northwind" }];
    const risky = verifyDraft("Hi Lena, all good: the £4,850 by 12 December.", sources);
    expect(risky.riskyThreadOnly.map((s) => s.claim.text)).toEqual(["£4,850", "12 December."]);
    expect(risky.ok).toBe(false);
    const harmless = verifyDraft("Hi Lena, all good, thanks to everyone at Northwind.", sources);
    expect(harmless.threadOnly.map((s) => s.claim.text)).toEqual(["Northwind"]);
    expect(harmless.riskyThreadOnly).toEqual([]);
    expect(harmless.ok).toBe(true);
  });

  it("fails on the warning only with strict, which is the default", () => {
    const sources: FactSource[] = [{ name: "request", text: "Reply to Lena and say thanks. As agreed please pay the invoice." }];
    expect(verifyDraft("Hi Lena, thanks!", sources, { strict: false }).ok).toBe(true);
    expect(verifyDraft("Hi Lena, thanks!", sources, { strict: true }).ok).toBe(false);
    expect(verifyDraft("Hi Lena, thanks!", sources).ok).toBe(false);
  });
});

describe("approval and agreement promises", () => {
  it.each([
    ["Sure, I'll sign the NDA and send it back.", "commitment: I'll sign"],
    ["I'll approve the supplier.", "commitment: I'll approve"],
    ["No problem, happy to sign.", "commitment: happy to sign"],
    ["Yes, consider the supplier approved.", "commitment: consider the supplier approved"],
    ["You have my go-ahead on the supplier.", "commitment: You have my go-ahead"],
    ["Count me in for the deposit.", "commitment: Count me in"],
    ["Leave it with me, I'll sort the deposit.", "commitment: Leave it with me"],
    ["Leave it with me, I'll sort the deposit.", "commitment: I'll sort"],
    ["Happy to return the favour any time.", "commitment: return the favour"],
    ["I've attached the contract.", "commitment: I've attached"],
    ["I'll sign off on the budget today.", "commitment: I'll sign off on"],
    ["Happy to green-light the supplier.", "commitment: Happy to green-light"],
    ["I will countersign it tomorrow.", "commitment: I will countersign"],
    ["Consider your invoice paid.", "commitment: Consider your invoice paid"],
    ["You've got my blessing.", "commitment: You've got my blessing"],
    ["Attaching the signed copy.", "commitment: Attaching"],
  ])("fails %j when the person's request does not make it, even with the thread asking for it", (draft, claim) => {
    expect(unsupported(draft, [LENA_REQUEST, LENA_THREAD])).toContain(claim);
    expect(verifyDraft(draft, [LENA_REQUEST, LENA_THREAD], { strict: true }).ok).toBe(false);
  });

  it.each([
    ["Sure, I'll sign the NDA and send it back.", "Reply to Lena, say I'll sign the NDA and send it back today."],
    ["I'll approve the supplier.", "Tell Lena I approve the supplier."],
    ["No problem, happy to sign.", "Reply to Lena: sign the NDA and say so."],
    ["Yes, consider the supplier approved.", "Say yes, consider the supplier approved."],
    ["Count me in for the deposit.", "Tell her count me in."],
    ["I've attached the contract.", "Reply to Lena and attach the contract."],
    ["Happy to return the favour any time.", "Thank her and say I'll return the favour."],
  ])("passes %j when the request makes it", (draft, request) => {
    expect(unsupported(draft, [{ name: "request", text: request }, LENA_THREAD])).toEqual([]);
  });

  it.each([
    "I'll sign off now, speak soon.",
    "I'll sign up for the course.",
    "I'd agree with that.",
    "I agree with you about the venue.",
    "I'll sort through the post later.",
    "I've attached great importance to this.",
    "Thanks for returning the favour.",
    "Please consider the options carefully.",
    "Count the boxes in the hall.",
  ])("finds no promise in %j", (draft) => {
    expect(kinds(draft).filter((k) => k.startsWith("commitment"))).toEqual([]);
  });

  it("does not read an approval the request only reports, or one in the thread, as the person's own", () => {
    // "Lena wants me to sign the NDA" is not an instruction to say yes.
    const request: FactSource = { name: "request", text: "Lena wants me to sign the NDA. Reply that I'm still reading it." };
    expect(unsupported("Sure, I'll sign the NDA.", [request])).toContain("commitment: I'll sign");
    expect(unsupported("I'll approve the supplier.", [LENA_REQUEST, { name: "facts", text: "Lena asked me to approve the supplier." }])).toContain(
      "commitment: I'll approve",
    );
  });
});

describe("an offer backed only in part", () => {
  const request: FactSource = { name: "request", text: "Reply to Sam, say I'll send the deck Friday. Sign as Jamie." };

  it("names the part no source offers and what the request does offer", () => {
    const draft = "Hi Sam,\n\nI'll send the deck on Friday and the cap table too.\n\nJamie\n";
    const v = verifyDraft(draft, [request, { name: "facts", text: "Sam." }]);
    expect(v.unsupported.map((c) => c.text)).toEqual(["I'll send"]);
    expect(v.offerGaps).toHaveLength(1);
    const gap = v.offerGaps[0]!;
    expect(gap).toMatchObject({ unbacked: ["the cap table"], offered: [{ source: "request", parts: ["the deck"] }], shown: "I'll send ... the cap table" });
    expect(unsupportedMessage(gap.claim, gap)).toBe(
      'offer "I\'ll send ... the cap table" is not backed: the request only offers "the deck". Ask the person, or cut it.',
    );
  });

  it("lists every part not offered, split at commas before an article too", () => {
    const v = verifyDraft("I'll send the contract, the NDA and the deck.", [request, { name: "facts", text: "NDA" }]);
    const gap = v.offerGaps[0]!;
    expect(gap.unbacked).toEqual(["the contract", "the NDA"]);
    expect(unsupportedMessage(gap.claim, gap)).toBe(
      'offer "I\'ll send" is not backed for "the contract" and "the NDA": the request only offers "the deck". Ask the person, or cut it.',
    );
    // "the deck, the NDA" is two parts: the deck alone does not back the NDA.
    expect(verifyDraft("I'll send the deck, the NDA.", [request]).ok).toBe(false);
    // A comma before a name is not a new part.
    expect(verifyDraft("I'll send the deck on Friday, Sam.", [request, { name: "facts", text: "Sam" }]).ok).toBe(true);
  });

  it("reads a second verb after the object as a promise of its own", () => {
    // Before, "and send it back" was read as a second part of the NDA and failed a request that made both promises.
    const both: FactSource = { name: "request", text: "Say I'll sign the NDA and send it back." };
    expect(unsupported("Sure, I'll sign the NDA and send it back.", [both])).toEqual([]);
    const signOnly: FactSource = { name: "request", text: "Say I'll sign the NDA." };
    expect(unsupported("Sure, I'll sign the NDA and send it back.", [signOnly])).toEqual(["commitment: send"]);
    // And a second send of something else is not backed by the first one's object.
    const v = verifyDraft("I'll send the deck and send the cap table too.", [request]);
    expect(v.unsupported.map((c) => c.text)).toEqual(["send"]);
    expect(unsupportedMessage(v.unsupported[0]!, v.offerGaps[0])).toBe(
      'offer "send the cap table" is not backed: the request only offers "the deck". Ask the person, or cut it.',
    );
    // In a request, ", and include ..." after a comma is the person's next instruction, not a second promise.
    const larkspur: FactSource = {
      name: "request",
      text: "thank him, say we'll send the one-page impact summary by the 18th, and include our club retention rate from last year",
    };
    const draft = "We'll send the impact summary by the 18th. I'll include our club retention rate too.";
    expect(unsupported(draft, [larkspur]).filter((k) => k.startsWith("commitment"))).toEqual(["commitment: I'll include"]);
    // A noun after "and" is another part, not a verb: "the deck and email list".
    expect(verifyDraft("I'll send the deck and email list.", [request]).ok).toBe(false);
  });

  it("keeps the plain message when no source offers anything of that kind", () => {
    const v = verifyDraft("I'll send the cap table.", [{ name: "request", text: "Reply to Sam." }]);
    expect(v.offerGaps).toEqual([]);
    expect(unsupportedMessage(v.unsupported[0]!)).toBe('commitment "I\'ll send" is not in any source. Ask the person, or cut it.');
  });
});

describe("phone numbers and reference codes only the request backs", () => {
  const draft = "Hi Lena, done. Call me on 07700 900123 if anything is off, ref PAYREF-77812. Bosco";
  const request: FactSource = { name: "request", text: "Say done, call me on 07700 900123, ref PAYREF-77812." };

  it("lists them to confirm with the person", () => {
    expect(requestOnlyClaims(draft, [request]).map((s) => `${s.claim.kind}: ${s.claim.text}`)).toEqual([
      "number: 07700 900123",
      "number: PAYREF-77812",
    ]);
    expect(verifyDraft(draft, [request]).ok).toBe(false);
  });

  it("clears them when the person's facts hold them", () => {
    const facts: FactSource = { name: "facts", text: "I am Bosco. My mobile: +44 7700 900123. Payment ref PAYREF77812. Lena is our supplier." };
    expect(requestOnlyClaims(draft, [request, facts])).toEqual([]);
    expect(verifyDraft(draft, [request, facts]).ok).toBe(true);
  });

  it("reads a reference code whole: 6 or more capitals and digits, with both", () => {
    expect(kinds("Use ref PAYREF-77812 or INV/2026/0042, flight BA2490.")).toEqual([
      "number: PAYREF-77812",
      "number: INV/2026/0042",
      "number: BA2490",
    ]);
    // Too short, lower case, letters or digits alone, a quarter or a year, or a name everyone knows.
    for (const text of ["Use AB12 now.", "Use payref-77812 now.", "Use PAYREF now.", "Since COVID-19 we work from home.", "In FY2026 we grew."]) {
      expect(kinds(text).some((k) => k.startsWith("number") && /[A-Z]/.test(k.slice(8)))).toBe(false);
    }
  });
});

describe("invisible characters and more lookalike alphabets", () => {
  it("finds the approval an IPA alpha hides, and reports each word", () => {
    const draft = "I ɑpprove the trɑnsfer, go ɑhead";
    expect(kinds(draft)).toEqual([
      "commitment: I ɑpprove",
      "lookalike: ɑpprove",
      "commitment: trɑnsfer",
      "lookalike: trɑnsfer",
      "commitment: go ɑhead",
      "lookalike: ɑhead",
    ]);
    expect(verifyDraft(draft, [{ name: "request", text: "Say I approve the transfer, go ahead." }]).ok).toBe(false);
  });

  it.each([
    ["a small capital", "I ᴀpprove it."],
    ["an Armenian o", "Go ahead, as agreed, the sօrt code is fine."],
    ["a Cherokee A", "Ꭺs agreed, done."],
    ["a Cherokee small letter", "As ꭺgreed, done."],
  ])("reports a word with %s", (_name, draft) => {
    expect(kinds(draft).some((k) => k.startsWith("lookalike"))).toBe(true);
  });

  it("leaves Azerbaijani and West African letters, and Armenian or Cherokee text, alone", () => {
    for (const text of ["Bakı, Azərbaycan.", "Mia ɔ ka ɛnu.", "Բարեւ ձեզ", "ᎣᏏᏲ"]) {
      expect(kinds(text).some((k) => k.startsWith("lookalike"))).toBe(false);
    }
  });

  it.each([
    ["a variation selector", "I ap️prove it."],
    ["a supplementary variation selector", "I ap\u{E0100}prove it."],
    ["a tag character", "I ap\u{E0041}prove it."],
    ["an Arabic letter mark", "I ap؜prove it."],
    ["an interlinear annotation mark", "I ap￹prove it."],
    ["a Mongolian variation selector", "I ap᠋prove it."],
  ])("drops %s inside a word", (_name, draft) => {
    const claims = extractClaims(draft);
    expect(claims.map((c) => c.kind)).toEqual(["commitment"]);
    // The reported text is the original, at the right offset.
    expect(claims[0]!.index).toBe(0);
    expect(claims[0]!.text).toBe(draft.slice(0, draft.indexOf("prove") + 5));
    expect(verifyDraft(draft, [LENA_REQUEST]).ok).toBe(false);
  });

  it("keeps offsets through dropped surrogate pairs", () => {
    const original = "say \u{E0041}\u{E0042}p\u{E0100}ay now £500";
    const p = prepare(original);
    expect(p.text).toBe("say pay now £500");
    expect(originalSlice(p, p.text.indexOf("£"), p.text.length)).toBe("£500");
    expect(originalSlice(p, 4, 7)).toBe("p\u{E0100}ay");
    expect(extractClaims(original).map((c) => [c.text, c.index])).toEqual([["£500", original.indexOf("£")]]);
  });
});

describe("time", () => {
  it("backs many offers against many source offers in linear time", () => {
    // Each draft offer was compared with every source offer: 20k against 20k took 7 s.
    const draft = "I'll send the deck and send it and ".repeat(5000);
    const request = "Say I'll send the deck and send the cap table. ".repeat(5000);
    const t0 = performance.now();
    const v = verifyDraft(draft, [{ name: "request", text: request }]);
    expect(performance.now() - t0).toBeLessThan(3000);
    expect(v.claims.filter((c) => c.kind === "commitment").length).toBeGreaterThanOrEqual(10000);
  });
});
