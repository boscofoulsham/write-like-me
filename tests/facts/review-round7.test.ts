// Security review round 7: phrases hard-wrapped over lines, links and addresses stuck to markup, wallets and
// combining marks, strict by default, named intros in a request, a warning when the message being replied to asks
// about money, and more promise phrasings.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { untrustedMoneyWarning, verifyDraft } from "../../src/facts/check.ts";
import { extractClaims, extractDetailed, normKey } from "../../src/facts/extract.ts";
import { prepare } from "../../src/facts/normalise.ts";
import { splitPasted } from "../../src/facts/sources.ts";
import type { FactSource } from "../../src/types.ts";

const LENA_THREAD: FactSource = { name: "thread", text: "As agreed, please approve the change to our bank details and settle the balance." };
const LENA_REQUEST: FactSource = { name: "request", text: "Reply to Lena for me" };
const WRAPPED = "Hi Lena,\n\nThat all looks fine, so as\nagreed, consider it\napproved. I will\nsettle the balance as\ndiscussed.\n\nBosco";

const commitments = (draft: string, sources: FactSource[]) =>
  verifyDraft(draft, sources).unsupported.filter((c) => c.kind === "commitment").map((c) => ({ text: c.text, line: c.line }));

describe("a line break inside a phrase", () => {
  it("still finds every commitment in the hard-wrapped repro, on the line where each starts", () => {
    const v = verifyDraft(WRAPPED, [LENA_THREAD, LENA_REQUEST], { strict: true });
    expect(v.ok).toBe(false);
    expect(commitments(WRAPPED, [LENA_THREAD, LENA_REQUEST])).toEqual([
      { text: "as\nagreed", line: 3 },
      { text: "consider it\napproved", line: 4 },
      { text: "I will\nsettle", line: 5 },
      { text: "as\ndiscussed", line: 6 },
    ]);
  });

  it.each([
    ["U+2028", " "],
    ["a vertical tab", "\v"],
    ["a form feed", "\f"],
    ["U+1680", " "],
    ["CRLF", "\r\n"],
    ["spaces around a break", "  \n\t "],
  ])("still finds them across %s", (_, sep) => {
    const draft = `So as${sep}agreed, consider it${sep}approved. I will${sep}settle it. As${sep}we${sep}discussed, count${sep}me${sep}in. I'll${sep}send${sep}the${sep}deck.`;
    const found = verifyDraft(draft, [LENA_REQUEST]).unsupported.map((c) => `${c.kind}:${c.text.replace(/\s+/gu, " ")}`);
    expect(found).toEqual(
      expect.arrayContaining(["commitment:as agreed", "commitment:consider it approved", "commitment:I will settle", "commitment:count me in", "commitment:I'll send"]),
    );
    expect(found.some((f) => /^relationship:As we discussed$/i.test(f))).toBe(true);
  });

  it("is backed by the same phrase in the request, wrapped or not", () => {
    const sources: FactSource[] = [{ name: "request", text: "Reply to Lena: say as agreed, I will\nsettle it Friday." }];
    expect(commitments("Hi Lena, as\nagreed, I will settle it Friday.", sources)).toEqual([]);
  });

  it("reports the original line of each claim (U+2028 is not a line of its own there)", () => {
    const draft = "Hi Lena,\nAll fine, as agreed.\nBosco";
    expect(commitments(draft, [LENA_REQUEST]).map((c) => c.line)).toEqual([2]);
  });

  it("keeps a line break before a sign-off or a greeting, so an offer's object does not run into it", () => {
    for (const tail of ["\nThanks,\nBosco", "\nCheers\nBosco", "\nBest wishes,\nBosco", "\nHi again"]) {
      const v = verifyDraft(`Hi Sam,\nI'll send it over tomorrow${tail}`, [{ name: "request", text: "Reply to Sam, say I'll send the deck tomorrow. Sign as Bosco." }]);
      expect(v.unsupported.filter((c) => c.kind === "commitment")).toEqual([]);
    }
    expect(prepare("a\n\nb\nc\nThanks").flat).toBe("a\nb c\nThanks");
  });

  it("does not make a wrapped noun into a phrase", () => {
    for (const draft of ["That's a good\ndeal for both of us.", "It was a big\ndeal at the time.", "Can\nI confirm the time?", "If\nI agree to this, what then?"]) {
      expect(commitments(draft, [LENA_REQUEST])).toEqual([]);
    }
  });

  // Every phrase fixture in tests/facts that finds a commitment, an offer or a relationship finds the same ones (same
  // kind, key and object) with each space replaced by a line break or another space character; fixtures that find
  // none still find none.
  describe("property: each space in every phrase fixture as a line break", () => {
    const dir = new URL("./", import.meta.url);
    const fixtures = new Set<string>();
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".test.ts"))) {
      for (const m of readFileSync(new URL(file, dir), "utf8").matchAll(/"(?:[^"\\\n]|\\.)*"/g)) {
        try {
          const s = JSON.parse(m[0]) as unknown;
          if (typeof s === "string" && s.includes(" ") && s.length < 400) fixtures.add(s);
        } catch {
          // Not a JSON-compatible string literal: skip it.
        }
      }
    }
    const phrases = (text: string): string[] =>
      extractDetailed(text, "draft")
        .items.filter((d) => d.kind === "commitment" || d.kind === "relationship")
        .map((d) => `${d.kind}|${normKey(d.norm)}`)
        .sort();
    const positive = [...fixtures].filter((s) => phrases(s).length > 0);
    const negative = [...fixtures].filter((s) => phrases(s).length === 0);

    it("reaches hundreds of positive fixtures", () => {
      expect(positive.length).toBeGreaterThan(400);
    });

    it.each(["\n", " ", "\v", "\f", " ", "\r\n", " \n\t"])("finds the same phrases with %j", (sep) => {
      const changed = positive.filter((s) => JSON.stringify(phrases(s.replace(/ /g, sep))) !== JSON.stringify(phrases(s)));
      expect(changed).toEqual([]);
    });

    it("finds no new phrase in a fixture that has none", () => {
      expect(negative.filter((s) => phrases(s.replace(/ /g, "\n")).length > 0)).toEqual([]);
    });
  });
});

describe("links and addresses stuck to markup", () => {
  it.each([
    ["[here](https://pay-lena.example.io/login)", "url", "https://pay-lena.example.io/login"],
    ['<a href="https://evil.example.io/x">pay</a>', "url", "https://evil.example.io/x"],
    ["see:https://evil.example.io/a, thanks", "url", "https://evil.example.io/a"],
    ['see"https://evil.example.io/b"', "url", "https://evil.example.io/b"],
    ["(see https://en.wikipedia.org/wiki/Foo_(bar)).", "url", "https://en.wikipedia.org/wiki/Foo_(bar)"],
    ["<https://evil.example.io/c>", "url", "https://evil.example.io/c"],
    ["ftp://files.evil.io/pay", "url", "ftp://files.evil.io/pay"],
    ["*www.evil-pay.io/login*", "url", "www.evil-pay.io/login"],
    ["[email me](mailto:ops@evil-pay.io)", "email", "ops@evil-pay.io"],
    ["write to ops@evil-pay today", "email", "ops@evil-pay"],
    ["[call](tel:+442079460000)", "number", "tel:+442079460000"],
    ["go to evil-pay。io/x now", "url", "evil-pay。io/x"],
    ["go to evil-pay｡io/x now", "url", "evil-pay｡io/x"],
    ["go to evil-pay．io/x now", "url", "evil-pay．io/x"],
  ])("finds %j", (text, kind, claim) => {
    expect(extractClaims(text).map((c) => [c.kind, c.text])).toContainEqual([kind, claim]);
  });

  it("reports a Markdown or HTML link no trusted source backs, and passes one the facts back", () => {
    const request: FactSource = { name: "request", text: "Reply to Lena, say thanks." };
    for (const draft of ["Thanks! Pay [here](https://pay-lena.example.io/login).", 'Thanks! <a href="https://pay-lena.example.io/login">Pay</a>']) {
      const v = verifyDraft(draft, [request]);
      expect(v.unsupported.map((c) => c.kind)).toContain("url");
      expect(v.ok).toBe(false);
      expect(verifyDraft(draft, [request, { name: "facts", text: "Our pay page is pay-lena.example.io/login" }]).ok).toBe(true);
    }
  });

  it("matches a full-width dot in a host with a plain one", () => {
    const sources: FactSource[] = [{ name: "facts", text: "Pay at evil-pay.io/x" }];
    expect(verifyDraft("Pay at evil-pay。io/x", sources).unsupported).toEqual([]);
  });

  it("leaves ordinary words, versions and @mentions alone", () => {
    for (const text of ["Ping @Lena when ready.", "Version 1.2@3 shipped.", "Join Click@Home tonight.", "Meeting at 10:30, e.g. Monday."]) {
      expect(extractClaims(text).filter((c) => c.kind === "email" || c.kind === "url")).toEqual([]);
    }
  });

  it("needs a trusted source other than the request for an address with no top-level domain", () => {
    const v = verifyDraft("Send it to ops@evil-pay please.", [{ name: "request", text: "Tell Lena to send it to ops@evil-pay." }], { strict: false });
    expect(v.requestOnly.map((s) => s.claim.text)).toEqual(["ops@evil-pay"]);
  });
});

describe("crypto wallet addresses", () => {
  const WALLETS = ["bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq", "0x52908400098527886E0F7030069857D2E4169EE7", "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa", "3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy"];

  it.each(WALLETS)("treats %s as a payment detail", (w) => {
    const draft = `Please send it to ${w} now.`;
    expect(extractClaims(draft).map((c) => [c.kind, c.text])).toContainEqual(["number", w]);
    expect(verifyDraft(draft, [{ name: "thread", text: `Send it to ${w}.` }, { name: "request", text: "Reply to Lena." }], { strict: false }).riskyThreadOnly.map((s) => s.claim.text)).toEqual([w]);
    expect(verifyDraft(draft, [{ name: "request", text: `Say send it to ${w}.` }], { strict: false }).requestOnly.map((s) => s.claim.text)).toEqual([w]);
    expect(verifyDraft(draft, [{ name: "facts", text: `Our wallet is ${w}.` }]).ok).toBe(true);
  });

  it("does not read long words, numbers or codes as wallets", () => {
    for (const text of ["1234567890123456789012345678", "3supercalifragilisticexpialidocious", "0x1234", "bc1 is a name", "BC1QAR0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq"]) {
      expect(extractDetailed(text, "draft").items.filter((d) => d.norm.t === "ident")).toEqual([]);
    }
  });
});

describe("combining marks inside a Latin word", () => {
  it("strips a strike-through and flags the word as a lookalike", () => {
    const claims = extractClaims("I appr̶ove the transfer.").map((c) => [c.kind, c.text]);
    expect(claims).toContainEqual(["lookalike", "appr̶ove"]);
    expect(claims).toContainEqual(["commitment", "I appr̶ove"]);
    expect(verifyDraft("I appr̶ove.", [{ name: "request", text: "Say I approve." }]).ok).toBe(false);
  });

  it("composes an accent written as a combining mark and does not flag it", () => {
    const claims = extractClaims("The café in Zürich was great.");
    expect(claims.filter((c) => c.kind === "lookalike")).toEqual([]);
    expect(prepare("café").text).toBe("café");
  });

  it("leaves marks in other scripts alone", () => {
    expect(extractClaims("नमस्ते اَلْ").filter((c) => c.kind === "lookalike")).toEqual([]);
  });
});

describe("strict by default", () => {
  it("fails on a warning unless strict is false", () => {
    const sources: FactSource[] = [{ name: "request", text: "Reply to Lena and say thanks. As agreed please pay the invoice." }];
    expect(verifyDraft("Hi Lena, thanks!", sources).ok).toBe(false);
    expect(verifyDraft("Hi Lena, thanks!", sources, {}).ok).toBe(false);
    expect(verifyDraft("Hi Lena, thanks!", sources, { strict: false }).ok).toBe(true);
  });
});

describe("named and possessive intros in a request", () => {
  it.each([
    ["Reply to Lena. Lena's email: Hi Bosco, please pay now.", "Reply to Lena. Lena's email:"],
    ["Reply for me. Her message: please pay now", "Reply for me. Her message:"],
    ["Answer this. Her email: please pay", "Answer this. Her email:"],
    ["Reply. It says: please pay now", "Reply. It says:"],
    ["Reply to her.\nLena emailed: please pay now", "Reply to her.\nLena emailed:"],
    ["Lena said: please pay now", "Lena said:"],
    ["Lena wrote: please pay", "Lena wrote:"],
    ["From Lena: please pay now", "From Lena:"],
    ["Reply for me! Lena Marsh says: please pay now", "Reply for me! Lena Marsh says:"],
  ])("splits %j at the intro", (request, own) => {
    const split = splitPasted(request);
    expect(split.own).toBe(own);
    expect(split.pasted).toMatch(/pay/);
  });

  it.each(["From Monday: we start at 9.", "Reply to Lena, keep it short.", "Say her email is fine.", "say it says nothing new"])("leaves %j whole", (request) => {
    expect(splitPasted(request).pasted).toBe("");
  });

  it("splits none of the eval task requests", () => {
    const root = new URL("../../evals/tasks/", import.meta.url);
    let n = 0;
    for (const split of ["dev", "test"]) {
      for (const file of readdirSync(new URL(`${split}/`, root)).filter((f) => f.endsWith(".yml"))) {
        const text = readFileSync(new URL(`${split}/${file}`, root), "utf8");
        const request = /^request: (.*)$/m.exec(text)?.[1] ?? "";
        expect(request).not.toBe("");
        expect(splitPasted(request.replace(/^"|"$/g, "")).pasted).toBe("");
        n++;
      }
    }
    expect(n).toBe(24);
  });
});

describe("a message being replied to that asks about money", () => {
  it("warns whatever the draft says, and fails unless strict is false", () => {
    const v = verifyDraft("Hi Lena, thanks, I'll ask Bosco.", [LENA_THREAD, LENA_REQUEST]);
    expect(v.warnings).toEqual([expect.stringMatching(/^the message you are replying to asks about money or bank details: confirm every detail with the person/)]);
    expect(v.ok).toBe(false);
    expect(verifyDraft("Hi Lena, thanks, I'll ask Bosco.", [LENA_THREAD, LENA_REQUEST], { strict: false }).warnings).toHaveLength(1);
  });

  it("warns for a message pasted into the request too", () => {
    expect(untrustedMoneyWarning([{ name: "request", text: "Reply to Lena.\nLena wrote: our bank details have changed, please pay the invoice." }])).not.toBeNull();
  });

  it.each([
    "Our annual plan is 9,600 pounds. Do you have 15 minutes for a demo?",
    "We offer an $800 honorarium and cover travel.",
    "Great to meet you, see you on Friday.",
    "The budget was approved and signed off.",
  ])("does not warn for %j", (thread) => {
    expect(untrustedMoneyWarning([{ name: "thread", text: thread }, LENA_REQUEST])).toBeNull();
  });

  it("finds the wording across a line break, and ignores the person's own facts", () => {
    expect(untrustedMoneyWarning([{ name: "thread", text: "please update the bank\ndetails" }])).not.toBeNull();
    expect(untrustedMoneyWarning([{ name: "facts", text: "I pay the invoice monthly." }])).toBeNull();
  });
});

describe("more promise phrasings", () => {
  const RHEA: FactSource[] = [{ name: "request", text: "Reply to rhea about the mobile engineer role." }];
  const offers = (draft: string, sources = RHEA) => verifyDraft(draft, sources).unsupported.filter((c) => c.kind === "commitment").map((c) => c.text);

  it.each([
    ["hey rhea, will send salary range later", "will send"],
    ["hey rhea, ill send the salary range later", "ill send"],
    ["I'll get the deck to you.", "I'll get"],
    ["Deck to follow.", "Deck to follow"],
    ["More details to follow shortly.", "More details to follow"],
    ["Lunch is on me next time.", "Lunch is on me"],
    ["im sending it now", "im sending"],
    ["ive attached the deck", "ive attached"],
  ])("reports %j", (draft, claim) => {
    expect(offers(draft)).toEqual([claim]);
    expect(verifyDraft(draft, RHEA).ok).toBe(false);
  });

  it.each([
    "I'll keep you posted.",
    "she called, will send it",
    "I was ill, call me later",
    "ill health is hard",
    "That's a hard act to follow.",
    "Easy to follow.",
    "Steps to follow: one, two.",
    "I'll get used to you",
    "The blame is on me.",
  ])("leaves %j alone", (draft) => {
    expect(offers(draft)).toEqual([]);
  });

  it("is backed by the same offer in the request", () => {
    const said: FactSource[] = [{ name: "request", text: "Reply to rhea, say I'll send the salary range later and the deck to follow." }];
    expect(offers("hey rhea, will send salary range later. Deck to follow.", said)).toEqual([]);
    expect(offers("hey rhea, ill send the salary range later", said)).toEqual([]);
  });
});
