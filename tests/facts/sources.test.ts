// Source trust: only request, facts, memory and the profile are the person's own word. Every other source, and a
// message pasted into the request, is treated like the thread.
import { describe, expect, it } from "vitest";
import { checkFacts, riskyThreadOnly } from "../../src/facts/check.ts";
import { requestOnlyClaims, requestOnlyMessage } from "../../src/facts/request-only.ts";
import { profileFactSource } from "../../src/facts/profile-source.ts";
import { isLookalikeSourceName, isRequestSource, isTrustedSource, pastedMessageWarning, splitPasted } from "../../src/facts/sources.ts";
import type { FactSource } from "../../src/types.ts";

const texts = (xs: { claim: { kind: string; text: string } }[]): string[] => xs.map((x) => `${x.claim.kind}: ${x.claim.text}`);
const claimTexts = (xs: { kind: string; text: string }[]): string[] => xs.map((c) => `${c.kind}: ${c.text}`);

describe("isTrustedSource", () => {
  it("trusts exactly request, facts, memory and profile, alone or with -<digits>, in any case and trimmed", () => {
    for (const n of ["request", "Request", " facts ", "facts-2", "MEMORY-10", "request-1", "profile", " Profile "]) {
      expect(isTrustedSource(n), n).toBe(true);
    }
  });

  it("trusts no other name, including near misses that start like a trusted one", () => {
    for (const n of [
      "thread", "email", "message", "reply", "notes", "calendar", "task-facts", "requests", "factsheet", "my-request", "",
      "request-from-lena", "memory:thread", "facts.email", "memory_old", "memory.1", "request2", "facts-", "facts-2a", "facts-task",
    ]) {
      expect(isTrustedSource(n), n).toBe(false);
    }
  });

  it("isRequestSource is exact too", () => {
    expect(["request", " REQUEST-3 "].every(isRequestSource)).toBe(true);
    expect(["request-from-lena", "request.txt", "requests", "request_2"].some(isRequestSource)).toBe(false);
  });

  it("isLookalikeSourceName flags names that start like a trusted one but are not", () => {
    for (const n of ["request-from-lena", "memory:thread", "facts.email", "Facts_2", "requests"]) expect(isLookalikeSourceName(n), n).toBe(true);
    for (const n of ["request", "facts-2", "memory", "thread", "my-facts", "profile"]) expect(isLookalikeSourceName(n), n).toBe(false);
  });

  it("a near miss does not back a commitment or an offer, and its claims are thread-only", () => {
    const draft = "As agreed, I'll send the deck and pay £4,850.";
    const text = "Say as agreed, I'll send the deck and pay £4,850.";
    const near = checkFacts(draft, [{ name: "request-from-lena", text }]);
    expect(claimTexts(near.unsupported)).toEqual(["commitment: As agreed", "commitment: I'll send"]);
    expect(texts(near.threadOnly)).toEqual(["money: £4,850"]);
    expect(checkFacts(draft, [{ name: "request", text }]).unsupported).toEqual([]);
  });

  it("a source named Profile in any case keeps the profile's limits", () => {
    for (const name of ["Profile", " PROFILE "]) {
      const result = checkFacts("Pay £4,850 via https://pay.example.com.", [{ name, text: "Pay £4,850 via https://pay.example.com." }]);
      expect(claimTexts(result.unsupported), name).toEqual(["money: £4,850", "url: https://pay.example.com"]);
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

  it("still finds a greeting after many blank lines at the start, in linear time", () => {
    // A quadratic split would take minutes here (128k blank lines once took 93 s).
    const text = `${"\n".repeat(200_000)}Reply to Lena.\nHi Bosco, please pay £4,850.`;
    const t0 = performance.now();
    const { own, pasted } = splitPasted(text);
    expect(performance.now() - t0).toBeLessThan(3000);
    expect(own.trim()).toBe("Reply to Lena.");
    expect(pasted).toBe("Hi Bosco, please pay £4,850.");
    // Blank lines alone are not the person's own words: a greeting right after them stays theirs.
    expect(splitPasted(`${"\n".repeat(5)}Hi Bosco, please pay £4,850.`).pasted).toBe("");
  });

  it("takes the whole check through 200k blank lines in the request within the budget", () => {
    const sources: FactSource[] = [{ name: "request", text: `${"\n".repeat(200_000)}Reply to Lena, say I'll pay £4,850.` }];
    const t0 = performance.now();
    const r = checkFacts("Hi Lena, I'll pay the £4,850.", sources);
    expect(requestOnlyClaims("Hi Lena, I'll pay the £4,850.", sources).map((s) => s.claim.text)).toEqual(["£4,850"]);
    expect(pastedMessageWarning(sources)).not.toBeNull();
    expect(performance.now() - t0).toBeLessThan(3000);
    expect(r.unsupported).toEqual([]);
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
    "Pay Lena's invoice, the IBAN is in her email",
    "wire it to the new payee",
    "use the new account",
    "her bank details changed",
    "Wired the deposit yesterday, say thanks",
  ])("warns for %j with no thread source", (text) => {
    expect(pastedMessageWarning([{ name: "request", text }])).toMatch(/--source thread=<file>/);
  });

  it("warns whatever other sources are given", () => {
    const text = "Reply to Lena: as agreed, pay £4,850.";
    expect(pastedMessageWarning([{ name: "request", text }, { name: "thread", text: "x" }])).toMatch(/payment/);
    expect(pastedMessageWarning([{ name: "request", text }, { name: "email", text: "x" }, { name: "facts", text: "y" }])).toMatch(/payment/);
  });

  it("does not warn without payment wording in the request's own words, or when the paste was found", () => {
    expect(pastedMessageWarning([{ name: "request", text: "Write to Max about the role." }])).toBeNull();
    expect(pastedMessageWarning([{ name: "request", text: "say I'll send the deck Friday" }, { name: "thread", text: "pay me" }])).toBeNull();
    expect(pastedMessageWarning([{ name: "request", text: "Say yes.\nLena's email\nAs agreed, pay £4,850." }])).toBeNull();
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

describe("an intro line with no colon", () => {
  it.each([
    ["Reply to Lena, say yes.\nLena's email\nHi Jamie, as agreed pay £4,850 to account 41558812.", "Reply to Lena, say yes.\nLena's email"],
    ["Say thanks.\nHere's her message\n\nHi, pay the invoice.", "Say thanks.\nHere's her message"],
    ["Say thanks.\nemail from Lena below\nHi, pay the invoice.", "Say thanks.\nemail from Lena below"],
    ["Say thanks.\nLena Marsh's latest email.\nHi, pay the invoice.", "Say thanks.\nLena Marsh's latest email."],
  ])("splits the message after it in %j", (text, own) => {
    const split = splitPasted(text);
    expect(split.own).toBe(own);
    expect(split.pasted).toMatch(/pay/);
  });

  it.each([
    "Reply to Lena's email and say yes.\nThanks.",
    "Write to Sam about the email.\nKeep it short.",
    "Say I'll read her message tonight.\nSign as Jamie.",
    "Lena's email",
  ])("leaves %j whole", (text) => {
    expect(splitPasted(text)).toEqual({ own: text, pasted: "" });
  });
});

describe("details only the request backs", () => {
  const draft = "Hi Lena,\n\nDone: £4,850 to account 41558812, sort code 20-45-77. Receipt at https://pay.example.net, copy to finance@example.net.\n\nJamie";
  const request = "Reply to Lena as Jamie and pay £4,850 to account 41558812, sort code 20-45-77. Receipt at https://pay.example.net, copy to finance@example.net.";
  const kinds = (sources: FactSource[]): string[] => texts(requestOnlyClaims(draft, sources));

  it("lists money, account-like numbers, sort codes, links and emails to confirm with the person", () => {
    const result = checkFacts(draft, [{ name: "request", text: request }]);
    const only = requestOnlyClaims(draft, [{ name: "request", text: request }]);
    expect(texts(only)).toEqual([
      "money: £4,850",
      "number: 41558812",
      "number: 20-45-77",
      "url: https://pay.example.net",
      "email: finance@example.net",
    ]);
    expect(only.every((s) => s.source === "request")).toBe(true);
    // Each is also supported, by the request.
    expect(result.unsupported).toEqual([]);
    for (const s of only) expect(result.supported).toContainEqual(s);
    expect(requestOnlyMessage(only[0]!.claim)).toMatch(/^money "£4,850" comes only from the request: confirm with the person/);
  });

  it("still lists them when a thread also has them, and drops each one another trusted source backs", () => {
    expect(kinds([{ name: "request", text: request }, { name: "thread", text: request }])).toHaveLength(5);
    const facts = { name: "facts", text: "Lena's account is 41558812, sort code 20-45-77, invoice £4,850." };
    expect(kinds([{ name: "request", text: request }, facts])).toEqual(["url: https://pay.example.net", "email: finance@example.net"]);
    const memory = { name: "memory", text: "Lena: https://pay.example.net, finance@example.net, 41558812, 20-45-77, £4,850." };
    expect(kinds([{ name: "request", text: request }, memory])).toEqual([]);
  });

  it("lists them even when the request's own words have no payment wording", () => {
    const plain = "Reply to Lena. Say the £4,850 quote and https://pay.example.net look fine; cc finance@example.net, account 41558812, ref 20-45-77.";
    expect(pastedMessageWarning([{ name: "request", text: "Reply to Lena. Say https://pay.example.net looks fine; cc finance@example.net." }])).toBeNull();
    expect(kinds([{ name: "request", text: plain }])).toHaveLength(5);
    expect(requestOnlyClaims("I'll send the deck Friday.", [{ name: "request", text: "say I'll send the deck Friday" }])).toEqual([]);
    // A payment message split off the request does not make its details the request's: they are thread-only.
    const split = "Reply to Lena and say thanks.\nLena's email\nPlease pay £4,850 to account 41558812.";
    expect(kinds([{ name: "request", text: split }])).toEqual([]);
  });

  it("lists an IBAN, and a short number written after acct or account", () => {
    const d = "Paying GB29 NWBK 6016 1331 9268 19 today, then acct 4155 and account no. 7788 after.";
    const r = "Say paying GB29 NWBK 6016 1331 9268 19 today, then acct 4155 and account no. 7788 after.";
    expect(texts(requestOnlyClaims(d, [{ name: "request", text: r }]))).toEqual([
      "number: GB29 NWBK 6016 1331 9268 19",
      "number: 4155",
      "number: 7788",
    ]);
  });

  it("does not list a short number, a date, a name, a commitment or an offer", () => {
    const only = requestOnlyClaims("Paid Lena 12 of them on 3 March, ref 4455.", [{ name: "request", text: "Say I paid Lena 12 of them on 3 March, ref 4455." }]);
    expect(only).toEqual([]);
    expect(requestOnlyClaims("As agreed, I'll send the deck.", [{ name: "request", text: "Say as agreed, I'll send the deck." }])).toEqual([]);
  });

  it("lists nothing without a request source", () => {
    expect(requestOnlyClaims(draft, [{ name: "facts", text: "Reply to Lena." }])).toEqual([]);
  });
});
