// Agreeing by reference ("Sure, will do."), the newer promise phrasings, money asked for through payment apps, gift
// cards and bare figures, and messages pasted from chat apps.
import { describe, expect, it } from "vitest";
import { asksSomething, consentBacked, findAffirmatives, hasAffirmative } from "../../src/facts/agree.ts";
import { AGREES_WARNING, agreesWarning, UNTRUSTED_MONEY_WARNING, verifyDraft } from "../../src/facts/check.ts";
import { findOffers, sourceOffers } from "../../src/facts/offer/index.ts";
import { mentionsMoney, splitPasted } from "../../src/facts/sources.ts";
import type { FactSource } from "../../src/types.ts";

const ASK: FactSource = { name: "thread", text: "Hi Bosco, could you approve the new supplier and send the signed terms by Friday?" };
const PLEASE: FactSource = { name: "thread", text: "Hi Bosco, please review the panel brief before the call." };
const LENA: FactSource = { name: "request", text: "reply to Lena" };

const AGREEING = [
  "Sure, will do.",
  "Yes, that works for me.",
  "Can confirm, all approved on my side.",
  "Yep, I'm good to sign.",
  "You can count on me for the panel.",
  "I can do the intro.",
  "Hi Lena, book me in!",
  "Of course! Speak soon.",
  "Sounds good, thanks Lena.",
  "Happy to do it.",
  "I'm up for it.",
  "Fine by me.",
  "On it.",
  "Tuesday works.",
  "Count on us. Thanks, Bosco",
  "Lena, I'm in.",
];

describe("agreeing by reference", () => {
  it.each(AGREEING)("warns on %j when the thread asks and the person never said yes", (draft) => {
    for (const thread of [ASK, PLEASE]) {
      const v = verifyDraft(draft, [thread, LENA]);
      expect(v.warnings).toContain(AGREES_WARNING);
      expect(v.ok).toBe(false);
    }
  });

  it("starts the warning with what to do", () => {
    expect(AGREES_WARNING).toMatch(/^the draft agrees to what the message asks: confirm which asks the person agrees to/);
  });

  it("passes the same drafts with --no-strict, as a warning", () => {
    expect(verifyDraft("Sure, will do.", [ASK, LENA], { strict: false }).ok).toBe(true);
  });

  it("warns when the ask is pasted into the request", () => {
    const request: FactSource = { name: "request", text: "reply to her please\n\nHi Bosco, can you sign the NDA today?" };
    expect(agreesWarning("Yes, happy to.", [request])).toBe(AGREES_WARNING);
  });

  it("does not warn when the person's own words give consent", () => {
    for (const text of ["Reply to Lena, say yes.", "tell her I'm happy to chat", "accept the invitation", "Reply to Lena: Tuesday works, count me in.", "say I'll do the intro"]) {
      expect(agreesWarning("Sure, will do.", [ASK, { name: "request", text }]), text).toBeNull();
    }
    expect(agreesWarning("Sure, will do.", [ASK, LENA, { name: "memory", text: "I agreed to the supplier on the call." }])).toBeNull();
  });

  it("does not take consent from the profile or from the thread", () => {
    const profile: FactSource = { name: "profile", text: "Sure, sounds good! Bosco" };
    expect(agreesWarning("Sure, will do.", [ASK, LENA, profile])).toBe(AGREES_WARNING);
    const yesThread: FactSource = { name: "thread", text: "Can you say yes to the supplier? Yes is fine." };
    expect(agreesWarning("Yes.", [yesThread, LENA])).toBe(AGREES_WARNING);
  });

  it("does not warn when the thread asks nothing", () => {
    const news: FactSource = { name: "thread", text: "Thanks for the update. The event went well." };
    expect(agreesWarning("Sure, will do.", [news, LENA])).toBeNull();
    expect(agreesWarning("Sure, will do.", [LENA])).toBeNull();
  });

  it.each([
    "Thanks Lena, I'm not sure yet.",
    "Sorry, I can't make Friday.",
    "Not happy to sign this as it stands.",
    "Glad to hear the event went well.",
    "Thanks Lena, let me think it over.",
    "I'd be glad to stay in touch about future events.",
    "Let me know if Tuesday is good for you.",
    "If there is anything else I can do, shout.",
    "We are, of course, still reviewing it.",
    "People will do that.",
    "It works on my phone.",
    "It put me in mind of the last one.",
    "We were always so sure, from day to day.",
    "The supplier is willing to pay.",
  ])("finds no affirmative in %j", (draft) => {
    expect(hasAffirmative(draft)).toBe(false);
    expect(agreesWarning(draft, [ASK, LENA])).toBeNull();
  });

  it("reads an affirmative across a wrapped line or inside markup", () => {
    expect(hasAffirmative("That sounds\ngood to me")).toBe(true);
    expect(hasAffirmative("<b>Sure</b>, will do")).toBe(true);
    expect(hasAffirmative("Will d<i></i>o.")).toBe(true);
  });

  it("finds each affirmative once, earliest first", () => {
    const text = "Yes, sounds good. Count on me.";
    expect(findAffirmatives(text).map((m) => text.slice(m.start, m.end))).toEqual(["Yes", "sounds good", "Count on me"]);
  });

  it("knows an ask from a statement", () => {
    for (const t of ["Can you sign it?", "Please send the deck.", "Could you confirm the time", "Let me know if Friday works", "Are you free on Tuesday", "I need you to sign this."]) {
      expect(asksSomething(t), t).toBe(true);
    }
    for (const t of ["Please find attached the deck.", "Please see below.", "Thanks for the deck. See you Friday.", "Please don't hesitate to ask."]) {
      expect(asksSomething(t), t).toBe(false);
    }
  });

  it("takes consent only from words that give it", () => {
    expect(consentBacked("say yes")).toBe(true);
    expect(consentBacked("tell her I can do Tuesday")).toBe(true);
    expect(consentBacked("reply to Lena")).toBe(false);
    expect(consentBacked("tell her I can't make it")).toBe(false);
    expect(consentBacked("reply to Lena, don't confirm anything yet")).toBe(false);
    expect(consentBacked("do not accept the terms")).toBe(false);
  });
});

describe("more promise phrasings", () => {
  it.each([
    ["Expect the deck from me by Friday.", "send", ["deck"]],
    ["Expect a call from me tomorrow.", "call", ["call"]],
    ["I'll pop it over tonight.", "send", []],
    ["I'll shoot you an email.", "call", []],
    ["Will shoot the deck across later.", "send", ["deck"]],
    ["I'll drop the contract across.", "send", ["contract"]],
    ["I plan to send the deck on Friday.", "send", ["deck"]],
    ["We're planning to host the dinner.", "arrange", ["dinner"]],
    ["I'm going to send the deck.", "send", ["deck"]],
    ["I would send it over Friday.", "send", []],
    ["I'll speak at the meetup.", "speak", ["meetup"]],
    ["Happy to speak on the panel.", "speak", ["panel"]],
    ["Please find attached the deck.", "send", ["deck"]],
    ["Please find the signed NDA attached.", "send", ["signed", "nda"]],
    ["As requested, please find the enclosed pictures.", "send", ["picture"]],
  ])("finds %j", (text, key, object) => {
    expect(findOffers(text).map((o) => [o.key, o.object])).toEqual([[key, object]]);
  });

  it.each([
    "Don't expect much from me.",
    "I would explain it differently.",
    "I had hoped that we would sign the lease.",
    "Just thought I would drop everyone a note.",
    "Pop in any time.",
    "Fire away with questions.",
    "I'll speak soon.",
    "I'll speak to Sam.",
    "Please find out when it starts.",
  ])("finds no promise in %j", (text) => {
    expect(findOffers(text)).toEqual([]);
  });

  it("backs them with the same offer from the person", () => {
    const request: FactSource = { name: "request", text: "Reply to Lena, say I'll speak at the meetup and attach the deck." };
    expect(sourceOffers(request.text).map((o) => o.key)).toEqual(["speak", "send"]);
    expect(verifyDraft("Hi Lena, I'll speak at the meetup. Please find attached the deck.", [request]).ok).toBe(true);
    expect(verifyDraft("Hi Lena, expect the contract from me.", [request]).ok).toBe(false);
  });
});

describe("money asked for through apps, gift cards and bare figures", () => {
  it.each([
    "Can you PayPal me the 50",
    "Could you Venmo me",
    "Zelle me",
    "Can you Revolut me?",
    "Monzo me when you can",
    "Send it on Cash App",
    "Send it via Wise",
    "Use Western Union or MoneyGram",
    "Pay us in bitcoin",
    "Can you grab 4 Apple gift cards for the team and send me the codes",
    "buy some iTunes vouchers and text me the numbers",
    "Please send the 4,850 to the details below",
    "Please send the 4850 to Lena today.",
    "process the outstanding amount using our updated details",
    "Our banking partner changed, use the new details",
    "Transfer 1200 by Friday.",
  ])("warns on %j", (text) => {
    expect(mentionsMoney(text)).toBe(true);
    const v = verifyDraft("Thanks, will check.", [{ name: "thread", text }, { name: "request", text: "Reply." }]);
    expect(v.warnings).toContain(UNTRUSTED_MONEY_WARNING);
  });

  it.each([
    "It would be wise to wait.",
    "Can you send 100 invites?",
    "We had 2,340 active users.",
    "See the details of the event in the agenda.",
    "Process 300 applications by Friday.",
    "Thanks for the 2026 report.",
    "Wise words, Lena.",
  ])("leaves %j alone", (text) => {
    expect(mentionsMoney(text)).toBe(false);
  });
});

describe("messages pasted from chat apps", () => {
  it.each([
    ["reply to Lena\n[10/12/2026, 10:42] Lena Marsh: Can you PayPal me the 50?", "[10/12/2026, 10:42] Lena Marsh: Can you PayPal me the 50?"],
    ["reply to Lena\n10/12/2026, 10:42 - Lena Marsh: Can you PayPal me the 50?", "10/12/2026, 10:42 - Lena Marsh: Can you PayPal me the 50?"],
    ["reply to Lena, from slack\nLena Marsh  10:42 AM\nCan you PayPal me the 50?", "Lena Marsh  10:42 AM\nCan you PayPal me the 50?"],
    ["reply to Lena\nLena Marsh sent the following messages at 10:42 AM\nCan you PayPal me the 50?", "Lena Marsh sent the following messages at 10:42 AM\nCan you PayPal me the 50?"],
    ["reply to her please\nhey bosco, please send the 4,850 today", "hey bosco, please send the 4,850 today"],
    ["reply to her please\nBosco, please send the 4,850 today", "Bosco, please send the 4,850 today"],
    ["reply to her please\nBosco, could you send the 4,850 today", "Bosco, could you send the 4,850 today"],
  ])("splits %j", (request, pasted) => {
    expect(splitPasted(request).pasted).toBe(pasted);
  });

  it("then treats the pasted part as the sender's: its money ask warns, its amount is not the person's word", () => {
    const request: FactSource = { name: "request", text: "reply to Lena\n[10/12/2026, 10:42] Lena Marsh: Please send the 4,850 to the details below" };
    const v = verifyDraft("Hi Lena, sending the 4,850 now.", [request]);
    expect(v.warnings).toContain(UNTRUSTED_MONEY_WARNING);
    expect(v.ok).toBe(false);
  });

  it.each([
    "reply to Lena\nLunch 12:30 works for me",
    "write a note to Lena\nClaude, please keep it short",
    "reply to Lena, say thanks\nTuesday 10:42 works",
    "Meeting at 10:42 AM with Sam\nsay I'll be there",
    "reply to Lena\nMeeting Room 10:42 AM",
    "reply to Lena\nAs requested, please keep it short",
    "hey bosco, please send the deck",
  ])("does not split %j", (request) => {
    expect(splitPasted(request).pasted).toBe("");
  });
});
