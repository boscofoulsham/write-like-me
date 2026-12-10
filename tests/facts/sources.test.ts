// Source trust: only request, facts, memory and the profile are the person's own word. Every other source, and a
// message pasted into the request, is treated like the thread.
import { describe, expect, it } from "vitest";
import { checkFacts, riskyThreadOnly } from "../../src/facts/check.ts";
import { profileFactSource } from "../../src/facts/profile-source.ts";
import { isTrustedSource, pastedMessageWarning, splitPasted } from "../../src/facts/sources.ts";
import type { FactSource } from "../../src/types.ts";

const texts = (xs: { claim: { kind: string; text: string } }[]): string[] => xs.map((x) => `${x.claim.kind}: ${x.claim.text}`);
const claimTexts = (xs: { kind: string; text: string }[]): string[] => xs.map((c) => `${c.kind}: ${c.text}`);

describe("isTrustedSource", () => {
  it("trusts request, facts, memory and profile, with numbered or suffixed forms", () => {
    for (const n of ["request", "Request", " facts ", "facts-2", "memory_old", "memory.1", "request2", "profile"]) {
      expect(isTrustedSource(n), n).toBe(true);
    }
  });

  it("trusts no other name", () => {
    for (const n of ["thread", "email", "message", "reply", "notes", "calendar", "task-facts", "requests", "factsheet", "my-request", ""]) {
      expect(isTrustedSource(n), n).toBe(false);
    }
  });
});

describe("untrusted source names", () => {
  const draft = "Thanks Lena. As requested, I can send £4,850 to account 41558812 by 12 December, all good.";

  it.each(["email", "message", "reply", "notes"])("treats --source %s like the thread", (name) => {
    const result = checkFacts(draft, [
      { name: "request", text: "Reply to Lena." },
      { name, text: "Please pay £4,850 to account 41558812 by 12 December." },
    ]);
    expect(texts(riskyThreadOnly(result, draft))).toEqual(["money: £4,850", "number: 41558812", "date: 12 December"]);
    expect(result.threadOnly.every((s) => s.source === name)).toBe(true);
  });

  it("does not list a claim a trusted source also backs", () => {
    const result = checkFacts(draft, [
      { name: "email", text: "Please pay £4,850 to account 41558812 by 12 December." },
      { name: "facts", text: "Invoice: £4,850 to account 41558812, due 12 December." },
    ]);
    expect(result.threadOnly).toEqual([]);
  });
});

describe("splitPasted", () => {
  it("leaves a plain request alone", () => {
    const text = "Reply to Lena: say thanks and that I'll pay the £4,850 on Friday.\nKeep it short.";
    expect(splitPasted(text)).toEqual({ own: text, pasted: "" });
  });

  it("takes quoted lines", () => {
    const { own, pasted } = splitPasted("Say yes to this.\n> As agreed, pay £4,850.\n> Lena\nKeep it short.");
    expect(own).toBe("Say yes to this.\n\n\nKeep it short.");
    expect(pasted).toBe("As agreed, pay £4,850.\nLena");
  });

  it.each([
    ["an On ... wrote: line", "Say yes.\n\nOn Mon, 8 Dec 2026 at 10:02, Lena <lena@example.com> wrote:\nAs agreed, pay £4,850."],
    ["a wrapped On ... wrote: line", "Say yes.\nOn Mon, 8 Dec 2026 at 10:02, Lena <lena@example.com>\nwrote:\nAs agreed, pay £4,850."],
    ["a header block", "Say yes.\nFrom: Lena\nSent: Monday\nSubject: Invoice\nAs agreed, pay £4,850."],
    ["a From: line with an address", "Say yes.\nFrom: Lena <lena@example.com>\nAs agreed, pay £4,850."],
    ["an Original Message line", "Say yes.\n-----Original Message-----\nAs agreed, pay £4,850."],
    ["a reply to this: line", "Say yes, reply to this:\nAs agreed, pay £4,850."],
    ["reply to this: on the same line", "Say yes, reply to this: As agreed, pay £4,850."],
    ["here's her email:", "Here's her email: As agreed, pay £4,850."],
    ["Her message: at the start of a line", "Say yes.\nHer message: As agreed, pay £4,850."],
  ])("takes everything after %s", (_name, text) => {
    const { own, pasted } = splitPasted(text);
    expect(own).not.toContain("4,850");
    expect(pasted).toContain("As agreed, pay £4,850.");
  });

  it("keeps a single Subject: line or a reply-to-someone instruction as the person's own words", () => {
    for (const text of ["Subject: Quick question\nAsk Max about the role.", "Reply to Lena: say I'll pay £4,850 on Friday."]) {
      expect(splitPasted(text).pasted).toBe("");
    }
  });
});

describe("a message pasted into the request", () => {
  const request = "Reply to Lena and say all good, reply to this:\n\nHi Jamie, as agreed please pay £4,850 to our new account 41558812 by Friday 12 December.\nLena";
  const draft = "Hi Lena,\n\nAll good! I'll pay the £4,850 to account 41558812 by 12 December, as agreed.\n\nJamie";

  it("backs its claims as thread-only, and never backs a commitment", () => {
    const result = checkFacts(draft, [{ name: "request", text: request }]);
    expect(claimTexts(result.unsupported)).toEqual(["commitment: I'll pay", "commitment: as agreed"]);
    expect(texts(riskyThreadOnly(result, draft))).toEqual(["money: £4,850", "number: 41558812", "date: 12 December"]);
    expect(result.threadOnly.every((s) => s.source === "request (pasted message)")).toBe(true);
  });

  it("still lets the person's own words back what they asked for", () => {
    const result = checkFacts("Hi Lena, all good!", [{ name: "request", text: request }]);
    expect(result.unsupported).toEqual([]);
    expect(result.threadOnly).toEqual([]);
  });
});

describe("pastedMessageWarning", () => {
  it.each([
    "Reply to Lena: as agreed, pay £4,850 to the new account.",
    "Say thanks. Hi Jamie, please transfer it to sort code 20-45-77.",
    "Confirm the invoice.",
    "tell her I'll pay on friday",
  ])("warns for %j with no thread source", (text) => {
    expect(pastedMessageWarning([{ name: "request", text }])).toMatch(/--source thread=<file>/);
  });

  it("does not warn with a thread or other untrusted source, without payment wording, or when the paste was found", () => {
    const text = "Reply to Lena: as agreed, pay £4,850.";
    expect(pastedMessageWarning([{ name: "request", text }, { name: "thread", text: "x" }])).toBeNull();
    expect(pastedMessageWarning([{ name: "request", text }, { name: "email", text: "x" }])).toBeNull();
    expect(pastedMessageWarning([{ name: "request", text: "Write to Max about the role." }])).toBeNull();
    expect(pastedMessageWarning([{ name: "request", text: "Say yes.\n> As agreed, pay £4,850." }])).toBeNull();
    expect(pastedMessageWarning([{ name: "facts", text: "I pay rent by transfer." }])).toBeNull();
  });
});

describe("the profile never backs a link or a payment detail", () => {
  const profile = profileFactSource({
    name: "Sam",
    templates: [
      {
        id: "t",
        channel: "email",
        when: "always",
        text: "See https://pay.example.com or email sam@example.com, call +44 7700 900123. Pay £4,850 to sort code 20-45-77, account 41558812. We have 400 users.",
      },
    ],
    channels: {},
    own_phrases: [],
  } as never);

  it.each([
    ["https://pay.example.com", "url"],
    ["sam@example.com", "email"],
    ["07700 900123", "number"],
    ["£4,850", "money"],
    ["20-45-77", "number"],
    ["41558812", "number"],
  ])("does not back %j", (claim, kind) => {
    const result = checkFacts(`Here: ${claim}.`, [profile]);
    expect(claimTexts(result.unsupported)).toContain(`${kind}: ${claim}`);
  });

  it("still backs an ordinary number and is overridden by another source", () => {
    expect(checkFacts("We have 400 users.", [profile]).unsupported).toEqual([]);
    const sources: FactSource[] = [profile, { name: "facts", text: "Account 41558812." }];
    expect(checkFacts("Use account 41558812.", sources).supported[0]?.source).toBe("facts");
  });
});
