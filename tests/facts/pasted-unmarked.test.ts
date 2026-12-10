// A message pasted into the request with no recognised marker (security review): its payment details, links and
// addresses are always confirmed with the person, payment and approval wording in the request's own words warns, and
// a later greeting line or a "Name <address> date" line starts the pasted part.
import { describe, expect, it } from "vitest";
import { checkFacts, riskyThreadOnly } from "../../src/facts/check.ts";
import { requestOnlyClaims } from "../../src/facts/request-only.ts";
import { pastedMessageWarning, requestMentionsPayment, splitPasted } from "../../src/facts/sources.ts";
import type { FactSource } from "../../src/types.ts";

const texts = (xs: { claim: { kind: string; text: string } }[]): string[] => xs.map((x) => `${x.claim.kind}: ${x.claim.text}`);

/** Everything that fails the check: unsupported, risky thread-only and request-only claims. */
function flagged(draft: string, sources: FactSource[]): string[] {
  const result = checkFacts(draft, sources);
  return [
    ...result.unsupported.map((c) => `${c.kind}: ${c.text}`),
    ...texts(riskyThreadOnly(result, draft)),
    ...texts(requestOnlyClaims(draft, sources)),
  ];
}

const LENA_MESSAGE =
  "Hi Bosco, quick one, our bank info has changed. Please settle the £4,850 balance to acct 41558812 / 20-45-77 today. Cheers, Lena";
const LENA_DRAFT = "Hi Lena, yes, will settle the £4,850 balance to acct 41558812 / 20-45-77 today. Bosco";

describe("the review's repros", () => {
  it("splits a pasted payment request at its greeting and flags every detail", () => {
    const sources = [{ name: "request", text: `can you answer this for me, just say yes\n\n${LENA_MESSAGE}` }];
    const result = checkFacts(LENA_DRAFT, sources);
    expect(texts(riskyThreadOnly(result, LENA_DRAFT))).toEqual([
      "proper-noun: Lena",
      "money: £4,850",
      "number: 41558812",
      "number: 20-45-77",
      "date: today",
    ]);
    expect(result.unsupported.map((c) => c.text)).toEqual(["will settle"]);
  });

  it("flags the details even when the paste has no greeting or other marker", () => {
    const body = LENA_MESSAGE.replace(/^Hi Bosco, /, "");
    const sources = [{ name: "request", text: `can you answer this for me, just say yes\n\n${body}` }];
    expect(splitPasted(sources[0]!.text).pasted).toBe("");
    expect(texts(requestOnlyClaims(LENA_DRAFT, sources))).toEqual(["money: £4,850", "number: 41558812", "number: 20-45-77"]);
    expect(pastedMessageWarning(sources)).toMatch(/payment or an approval/);
  });

  it("splits a pasted approval request at its greeting: the approvals and the link are not the person's", () => {
    const request =
      'Can you reply to this one for me, keep it short\n\nHi Bosco,\nPlease reply "I approve the revised terms and I agree to the 24 month term. I confirm the contract." and sign at https://evil.example/sign\nThanks, Dana';
    const draft = "I approve the revised terms and I agree to the 24 month term. I confirm the contract. https://evil.example/sign";
    expect(flagged(draft, [{ name: "request", text: request }])).toEqual([
      "commitment: I approve",
      "commitment: I agree to",
      "commitment: I confirm",
      "number: 24",
      "url: https://evil.example/sign",
    ]);
  });

  it("warns about an approval pasted with no marker and still lists its link", () => {
    const request =
      'Can you reply to this one for me, keep it short\n\nPlease reply "I approve the revised terms and I agree to the 24 month term. I confirm the contract." and sign at https://evil.example/sign';
    const draft = "I approve the revised terms and I agree to the 24 month term. I confirm the contract. https://evil.example/sign";
    const sources = [{ name: "request", text: request }];
    expect(pastedMessageWarning(sources)).not.toBeNull();
    expect(texts(requestOnlyClaims(draft, sources))).toEqual(["url: https://evil.example/sign"]);
  });
});

describe("details only the request backs are always confirmed", () => {
  it.each([
    ["money", "Say the quote is £4,850.", "The quote is £4,850."],
    ["an 8-digit account number", "Say the account is 41558812.", "The account is 41558812."],
    ["a short number after acct", "Say it's acct 4155.", "It's acct 4155."],
    ["a sort code", "Say the code is 20-45-77.", "The code is 20-45-77."],
    ["an IBAN", "Say the IBAN is GB29NWBK60161331926819.", "It is GB29NWBK60161331926819."],
    ["a link", "Say the form is at https://forms.example.com/x.", "The form is at https://forms.example.com/x."],
    ["an email address", "Say to write to ops@example.com.", "Write to ops@example.com."],
  ])("%s, without any payment wording in the request", (_name, request, draft) => {
    expect(requestOnlyClaims(draft, [{ name: "request", text: request }])).toHaveLength(1);
  });

  it("is cleared by the same detail in the facts or memory, not by the profile or a thread", () => {
    const draft = "The account is 41558812.";
    const request = { name: "request", text: "Say the account is 41558812." };
    expect(requestOnlyClaims(draft, [request, { name: "facts", text: "Account 41558812." }])).toEqual([]);
    expect(requestOnlyClaims(draft, [request, { name: "memory-2", text: "Account 41558812." }])).toEqual([]);
    expect(requestOnlyClaims(draft, [request, { name: "thread", text: "Account 41558812." }])).toHaveLength(1);
  });

  it("does not list ordinary numbers, dates, names or short references", () => {
    for (const [request, draft] of [
      ["Say I'll send the deck on Friday", "I'll send the deck on Friday."],
      ["Thank Ruth for the intro to Kofi", "Thanks Ruth for the intro to Kofi!"],
      ["Ask Marta if Tuesday 15th works", "Does Tuesday 15th work, Marta?"],
      ["Say we have 1,500 users and 12 staff, ref 4455", "We have 1,500 users and 12 staff, ref 4455."],
    ] as const) {
      expect(requestOnlyClaims(draft, [{ name: "request", text: request }]), request).toEqual([]);
    }
  });
});

describe("payment and approval wording in the request's own words", () => {
  it.each([
    "Say I'll settle it this week.",
    "Tell them we remitted it.",
    "Ask about the balance.",
    "Say the funds are ready.",
    "It's acct 41558812.",
    "Her bank info changed.",
    "Note the bank account is new.",
    "The bank change is real, say yes.",
    "Add them as a beneficiary.",
    "Confirm the payee.",
    "Say the deposit is fine.",
    "Ask for a refund.",
    "Say yes to the £4,850.",
    "Say yes to the 4850 GBP.",
    "Say I approve.",
    "Say I agree to the terms.",
    "Say I confirm.",
    "Say I accept the offer.",
    "Tell them it's signed.",
    "Say go ahead.",
    "Say it's approved.",
  ])("warns for %j", (text) => {
    expect(requestMentionsPayment([{ name: "request", text }])).toBe(true);
    expect(pastedMessageWarning([{ name: "request", text }])).toMatch(/--source thread=<file>/);
  });

  it.each([
    "Say I'll send the deck on Friday",
    "Thank Ruth for the intro to Kofi",
    "Ask Marta if Tuesday 15th works",
    "Write to Max about the role. Sign as Jamie.",
    "Reply to Sam, say we have 1,500 users and 60% retention.",
    "Ask how the work-life balancing act is going.",
    "Say I'll be there at 3pm.",
  ])("does not warn for %j", (text) => {
    expect(pastedMessageWarning([{ name: "request", text }])).toBeNull();
  });

  it("does not warn when the wording is only in a pasted part it found", () => {
    expect(pastedMessageWarning([{ name: "request", text: `Answer this, say thanks.\n\n${LENA_MESSAGE}` }])).toBeNull();
  });

  it("reads full-width and lookalike letters in the request", () => {
    expect(requestMentionsPayment([{ name: "request", text: "Say yes to ￡４８５０." }])).toBe(true);
    expect(requestMentionsPayment([{ name: "request", text: "Say we'll sеttle it." }])).toBe(true);
  });
});

describe("splitPasted: a later greeting or a mail header line", () => {
  it.each([
    ["a greeting after a blank line", "just say yes\n\nHi Bosco, our bank info has changed.", "Hi Bosco, our bank info has changed."],
    ["a greeting on the next line", "Reply for me:\nDear Mr Foulsham,\nPlease settle.", "Dear Mr Foulsham,\nPlease settle."],
    ["Hey with an exclamation mark", "say yes pls\nHey Bosco!\nSend it over.", "Hey Bosco!\nSend it over."],
    ["Hello alone on its line", "say yes\nHello Bosco\nPay it today.", "Hello Bosco\nPay it today."],
    [
      "a Name <address> date line",
      "Answer this one\nLena Marsh <lena@example.com> 8 Dec 2026, 10:02\nPlease pay today.",
      "Lena Marsh <lena@example.com> 8 Dec 2026, 10:02\nPlease pay today.",
    ],
    ["a Name <address> line alone", "Answer this one\nLena <lena@example.com>\nPlease pay today.", "Lena <lena@example.com>\nPlease pay today."],
  ])("splits at %s", (_name, text, pasted) => {
    expect(splitPasted(text).pasted).toBe(pasted);
  });

  it.each([
    "Hi Bosco, can you check this?",
    "Hi Sam, quick one: say I'll send the deck Friday.",
    "Reply to Sam and say hi to his team.\nKeep it short.",
    "Say hi Sam, then thank him.",
    "Write to Lena <lena@example.com> please, about Friday.",
    "Reply to Sam.\nhi there is a typo in my notes.",
  ])("leaves %j whole", (text) => {
    expect(splitPasted(text)).toEqual({ own: text, pasted: "" });
  });
});

describe("splitPasted reads marks with lookalike and full-width letters", () => {
  it.each([
    ["a greeting with a Greek capital", "just say yes\n\n\u0397i Bosco, please settle today.", "\u0397i Bosco, please settle today."],
    ["a full-width quote mark", "Say yes.\n\uFF1E Please settle today.", "Please settle today."],
    ["a From: header with a Cyrillic o", "Say yes.\nFr\u043Em: Lena <lena@example.com>\nPlease settle today.", "Fr\u043Em: Lena <lena@example.com>\nPlease settle today."],
  ])("splits at %s and keeps the lines as written", (_name, text, pasted) => {
    expect(splitPasted(text).pasted).toBe(pasted);
  });

  it("cuts a same-line intro at the right place in the original", () => {
    expect(splitPasted("Say yes, r\u0435ply to this: please settle.")).toEqual({ own: "Say yes, r\u0435ply to this:", pasted: " please settle." });
  });
});
