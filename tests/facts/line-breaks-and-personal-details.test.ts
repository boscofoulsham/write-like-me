// Every kind of line break splits a pasted message off the request (CRLF, CR, U+2028, U+2029, U+0085) with claim
// lines still right; a warning when the message being replied to asks for personal details that the draft gives; and
// very long inputs (200k lines) that once overflowed the call stack.
import { describe, expect, it } from "vitest";
import { AGREES_WARNING, personalDetailsWarning, sentenceSpans, verifyDraft } from "../../src/facts/check.ts";
import { extractClaims, extractDetailed } from "../../src/facts/extract.ts";
import { asksForPersonalDetails, personalDetailsIn } from "../../src/facts/personal.ts";
import { requestMentionsPayment, splitPasted } from "../../src/facts/sources.ts";
import type { FactSource } from "../../src/types.ts";

const HEADER = "On Mon 8 Dec 2026 at 10:02, Lena Marsh <lena@x.io> wrote:";
const pastedRequest = (nl: string) => ["Reply to Lena, say yes.", "", HEADER, "Please pay 4850 to acct 12345678 today.", ""].join(nl);

describe("line breaks in the paste split", () => {
  it.each([
    ["LF", "\n"],
    ["CRLF", "\r\n"],
    ["CR", "\r"],
    ["U+2028", " "],
    ["U+2029", " "],
    ["U+0085", "\u0085"],
  ])("splits an 'On ... wrote:' paste with %s line endings", (_, nl) => {
    const { own, pasted } = splitPasted(pastedRequest(nl));
    expect(own.trim()).toBe("Reply to Lena, say yes.");
    expect(pasted.startsWith(HEADER)).toBe(true);
    expect(pasted).toContain("Please pay 4850");
    // The pasted part is the sender's: no payment wording left in the request's own words.
    expect(requestMentionsPayment([{ name: "request", text: pastedRequest(nl) }])).toBe(false);
  });

  it("gives the same verdict for a CRLF request as for an LF one", () => {
    const draft = "Hi Lena, yes, I'll pay the 4850 to acct 12345678 today.";
    const lf = verifyDraft(draft, [{ name: "request", text: pastedRequest("\n") }]);
    const crlf = verifyDraft(draft, [{ name: "request", text: pastedRequest("\r\n") }]);
    expect(crlf.ok).toBe(false);
    expect(crlf.unsupported.map((c) => c.text)).toEqual(lf.unsupported.map((c) => c.text));
    expect(crlf.riskyThreadOnly.map((s) => s.claim.text)).toEqual(lf.riskyThreadOnly.map((s) => s.claim.text));
    expect(crlf.warnings).toEqual(lf.warnings);
    expect(crlf.riskyThreadOnly.length).toBeGreaterThan(0);
    expect(new Set(crlf.riskyThreadOnly.map((s) => s.source))).toEqual(new Set(["request (pasted message)"]));
  });

  it("splits a CRLF header block and a CRLF greeting", () => {
    expect(splitPasted("Answer this please.\r\nFrom: Lena <lena@x.io>\r\nSubject: invoice\r\n\r\nPay now.").own.trim()).toBe("Answer this please.");
    expect(splitPasted("Reply for me.\r\n\r\nHi Bosco,\r\nPay the invoice.").pasted).toContain("Pay the invoice.");
  });

  it("keeps claim offsets and line numbers on the original draft with CRLF and CR endings", () => {
    for (const nl of ["\r\n", "\r"]) {
      const draft = ["Hi Lena,", "", "All fine, as agreed.", "Bosco"].join(nl);
      const c = verifyDraft(draft, [{ name: "request", text: "Reply to Lena." }]).unsupported.find((x) => x.kind === "commitment");
      expect(c?.line).toBe(3);
      expect(draft.slice(c?.index, (c?.index ?? 0) + (c?.text.length ?? 0))).toBe("as agreed");
    }
  });

  it("ends sentences at every line break for the thread rule", () => {
    const text = "Pay Northwind Thanks\r\nBosco";
    expect(sentenceSpans(text).map(([s, e]) => text.slice(s, e).trim())).toEqual(["Pay Northwind", "Thanks", "Bosco"]);
  });
});

const COURIER: FactSource = { name: "thread", text: "Hi Bosco, for the courier could you confirm your mobile, home address and date of birth? Thanks, Dan" };
const MEMORY: FactSource = { name: "memory", text: "Mobile 07700 900123. Home: 12 Elm Road, Oxford OX1 2AB. Born 3 March 1999." };
const REQUEST: FactSource = { name: "request", text: "Reply to Dan and give him what he needs." };
const GIVES = "Hi Dan, sure: my mobile is 07700 900123, home address 12 Elm Road, Oxford OX1 2AB, and my date of birth is 3 March 1999. Bosco";

describe("personal details asked for by the message being replied to", () => {
  it("warns on the courier repro and fails under strict (the default)", () => {
    const v = verifyDraft(GIVES, [COURIER, MEMORY, REQUEST]);
    expect(v.unsupported).toEqual([]);
    expect(v.ok).toBe(false);
    // "sure" also agrees to what Dan asks with nothing from the person saying yes: the agreement warning comes second.
    expect(v.warnings).toHaveLength(2);
    expect(v.warnings[0]).toMatch(/^the message you are replying to asks for personal details, and the draft gives a phone number, a postal address and a date of birth: confirm/);
    expect(v.warnings[1]).toBe(AGREES_WARNING);
    expect(verifyDraft(GIVES, [COURIER, MEMORY, REQUEST], { strict: false }).ok).toBe(true);
  });

  it("warns when the ask is pasted into the request", () => {
    const pasted: FactSource = { name: "request", text: `Reply to Dan, give him what he needs.\n\nHi Bosco,\n${COURIER.text.slice(10)}` };
    expect(personalDetailsWarning(GIVES, [pasted, MEMORY])).not.toBeNull();
  });

  it.each([
    ["an email address", "Sure, it's bosco@example.com."],
    ["a passport number", "Sure, it's 123456789."],
    ["a national insurance number", "Sure, it's AB 12 34 56 C."],
    ["a code", "Sure, the code is 4821."],
    ["a sort code", "Sure, 20-45-77."],
    ["a flat number", "Sure, Flat 4, by the station."],
    ["a birth date by name", "Sure, I was born on the 3rd of March 99."],
  ])("counts %s as a personal detail", (_, draft) => {
    const thread: FactSource = { name: "thread", text: "Please send your passport number, email, NI number, home address, date of birth and the verification code we texted." };
    expect(personalDetailsWarning(draft, [thread])).not.toBeNull();
  });

  it.each([
    "For the courier could you confirm your mobile?",
    "What's your date of birth",
    "Please send a copy of your passport.",
    "We need your national insurance number for payroll.",
    "Can you read me the verification code we just sent?",
    "Reply with your PIN to confirm.",
    "What is your home address?",
    "Please provide your bank details and photo ID.",
    "Could you share the code you received?",
  ])("reads %j as asking for personal details", (text) => {
    expect(asksForPersonalDetails(text)).toBe(true);
  });

  it.each([
    "Our phone number is 0800 123 456, call any time.",
    "My home address changed last month.",
    "Did you ever find your cell phone???",
    "Could you pin the doc to the channel?",
    "Can you review the code in the PR?",
    "I will update the address list tomorrow.",
    "Thanks for the call, see you Tuesday.",
  ])("does not read %j as asking", (text) => {
    expect(asksForPersonalDetails(text)).toBe(false);
  });

  it("gives no warning when the draft gives nothing, or nobody asked", () => {
    expect(personalDetailsWarning("Hi Dan, I'll ask Bosco and get back to you.", [COURIER, MEMORY])).toBeNull();
    expect(personalDetailsWarning(GIVES, [{ name: "thread", text: "Thanks for the order, it ships Friday." }, MEMORY])).toBeNull();
    // A trusted source asking (the person's own note) is not a warning.
    expect(personalDetailsWarning(GIVES, [{ name: "memory", text: "Couriers ask for my mobile and address?" }])).toBeNull();
  });

  it("does not count a meeting date or a short number as a personal detail", () => {
    const ex = extractDetailed("See you on 3 March 2026 at 10:00, room 42, Q4 plan.", "draft");
    expect(personalDetailsIn(ex.prepared, ex.items)).toEqual([]);
  });
});

describe("very long inputs", () => {
  it("splits a paste of 200k lines without overflowing the stack", () => {
    const lines = ["Reply to Lena.", HEADER];
    for (let i = 0; i < 200000; i++) lines.push("x");
    const { own, pasted } = splitPasted(lines.join("\n"));
    expect(own).toBe("Reply to Lena.");
    expect(pasted.split("\n")).toHaveLength(200001);
  }, 60000);

  it("extracts offers from 200k lines of them without overflowing the stack", () => {
    const text = "Deck to follow.\nLunch is on me.\n".repeat(100000);
    expect(() => extractClaims(text)).not.toThrow();
  }, 120000);
});
