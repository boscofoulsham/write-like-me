// Offers and promises ("I'll send it over", "happy to go through it") are commitment claims: only the request, the
// facts or memory can back one, and only with an offer of the same kind.
import { describe, expect, it } from "vitest";
import { checkFacts } from "../../src/facts/check.ts";
import { extractClaims } from "../../src/facts/extract.ts";
import { findOffers, offerKeys } from "../../src/facts/offer.ts";
import { profileFactSource } from "../../src/facts/profile-source.ts";
import type { FactSource } from "../../src/types.ts";

const commitments = (draft: string): string[] =>
  extractClaims(draft)
    .filter((c) => c.kind === "commitment")
    .map((c) => c.text);
const unsupported = (draft: string, sources: FactSource[]): string[] =>
  checkFacts(draft, sources).unsupported.map((c) => `${c.kind}: ${c.text}`);

describe("offers in a draft", () => {
  it.each([
    ["I'll send the salary range over in a follow-up.", "I'll send"],
    ["Happy to go through it on the call.", "Happy to go through"],
    ["I owe you a coffee!", "I owe you"],
    ["Let me know and I'll share it.", "I'll share"],
    ["I will include that in the summary.", "I will include"],
    ["I'd be glad to share more details whenever it suits you.", "I'd be glad to share"],
    ["I'll make one work.", "I'll make one work"],
    ["I'll fit around you.", "I'll fit around"],
    ["I'll be in touch with how it goes!", "I'll be in touch"],
    ["I'd love to send you a few photos once the kits arrive.", "I'd love to send"],
    ["I'll make sure it includes our retention rate.", "I'll make sure"],
    ["So I'm happy to talk through what we're seeing on the call.", "I'm happy to talk through"],
    ["I'm pulling the number together and will send it over before the call.", "will send"],
    ["will send you the salary range separately.", "will send"],
    ["I can send it over if that helps.", "I can send"],
    ["We'll get back to you by Friday.", "We'll get back"],
    ["I'll be sending the deck on Monday.", "I'll be sending"],
    ["Let me check with Sam.", "Let me check"],
    ["I'll put you in touch with Priya.", "I'll put"],
    ["i'll pass it on to the team", "i'll pass it on"],
  ])("finds the promise in %j", (draft, text) => {
    expect(commitments(draft)).toEqual([text]);
  });

  it.each([
    "Let me know if you have any questions.",
    "Happy to help.",
    "I'd be happy to help in any way.",
    "Happy to answer any questions.",
    "Look forward to hearing from you.",
    "Speak soon.",
    "Hope to hear from you.",
    "Thanks again.",
    "I'll keep you posted.",
    "I'll let you know.",
    "Talk to you soon!",
    "I'll see you there.",
    "Happy to chat whenever suits.",
    "Can I send you my CV?",
    "I can start in January.",
    "I can write Python and SQL.",
    "I can't send it today.",
    "I will not send it.",
    "I'm not happy to share it.",
    "If I can help, shout.",
    "We need the data so we can send the report.",
    "I'd like to ask a quick question.",
    "I'd like to share a short update on the clubs.",
    "I'd love to bring that drive to the role.",
    "I'm happy to pick up whatever needs doing.",
    "We'll pass on the demo for now.",
    "I owe you one.",
    "I can share that we grew 3x last year.",
    "I'll introduce myself properly on the call.",
    "She called and will send it.",
    "It will send a receipt automatically.",
  ])("finds no promise in %j", (draft) => {
    expect(commitments(draft)).toEqual([]);
  });

  it("reports a repeated promise once", () => {
    expect(commitments("I'll send the deck. I'll send the notes too.")).toEqual(["I'll send"]);
  });

  it("keeps a payment phrase as its own commitment, not an offer", () => {
    expect(commitments("I'll pay the invoice.")).toEqual(["I'll pay"]);
  });
});

describe("what backs an offer", () => {
  const draft = "Hi Rhea,\n\nI'll send the salary range over in a follow-up.\n\nAlex";
  const backedBy = (sources: FactSource[]): boolean => !unsupported(draft, sources).includes("commitment: I'll send");

  it.each([
    "Say I'll send the salary range in a follow-up.",
    "Tell her I'll share the range later.",
    "Offer to send the salary range.",
    "Mention I can share the range.",
    "reply to rhea and say we'll forward the range",
  ])("the request %j backs it", (text) => {
    expect(backedBy([{ name: "request", text: `Write to Rhea. ${text}` }])).toBe(true);
  });

  it("the facts or memory back it in the first person or as a promise", () => {
    expect(backedBy([{ name: "facts", text: "I promised to send Rhea the salary range." }])).toBe(true);
    expect(backedBy([{ name: "memory", text: "Alex: I'll send Rhea the range once it is signed off." }])).toBe(true);
  });

  it("a request without the promise does not back it", () => {
    expect(backedBy([{ name: "request", text: "Write to Rhea about the mobile engineer role." }])).toBe(false);
    // A different kind of promise is not the same promise.
    expect(backedBy([{ name: "request", text: "Say I'll call her next week." }])).toBe(false);
    // Asking someone else to send is not the writer's promise.
    expect(backedBy([{ name: "request", text: "Ask her to send the salary range." }])).toBe(false);
    // Third person in the facts is not an instruction to promise it.
    expect(backedBy([{ name: "facts", text: "Alex will send the salary range on Friday." }])).toBe(false);
  });

  it("the thread, another source or the profile never backs it", () => {
    expect(backedBy([{ name: "thread", text: "I'll send the salary range over." }])).toBe(false);
    expect(backedBy([{ name: "email", text: "Say I'll send the salary range." }])).toBe(false);
    const profile = profileFactSource({
      name: "Alex",
      templates: [{ id: "t", channel: "email", when: "always", text: "I'll send it over in a follow-up." }],
      channels: {},
      own_phrases: ["happy to send it over"],
    } as never);
    expect(backedBy([profile])).toBe(false);
  });

  it("a message pasted into the request does not back it", () => {
    expect(backedBy([{ name: "request", text: "Reply to this:\nHi Alex, I'll send the salary range over. Rhea" }])).toBe(false);
  });

  it("offerKeys reads first-person and instruction forms in a source", () => {
    expect([...offerKeys("Say I'll send the deck, offer to introduce her to Sam and mention I can review it.")].sort()).toEqual([
      "intro",
      "review",
      "send",
    ]);
    expect([...offerKeys("Rhea will send the range. Ask Sam to call her.")]).toEqual([]);
  });
});

describe("offers stay linear on large inputs", () => {
  it.each(["I'll ", "I will make sure to be ", "happy to ", "and will ", "let me pass on "])("on %j", (unit) => {
    const big = unit.repeat(Math.ceil((200 * 1024) / unit.length));
    const start = performance.now();
    findOffers(big);
    offerKeys(big);
    expect(performance.now() - start).toBeLessThan(5000);
  });
});
