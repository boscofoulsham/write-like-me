// write-like-me facts against the real fact checker: trusted source names, pasted messages, payment warnings, promises,
// and the exit status as the library's verdict (verifyDraft).
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { UNTRUSTED_MONEY_WARNING, verifyDraft } from "../../src/facts/check.ts";
import type { FactSource } from "../../src/types.ts";
import { makeTmp, run } from "./helpers.ts";

let tmp: Awaited<ReturnType<typeof makeTmp>>;
beforeAll(async () => {
  tmp = await makeTmp();
});
afterAll(() => tmp.cleanup());

const DRAFT = "Hi Lena,\n\nAll good, the £4,850 goes to account 41558812 by 12 December.\n\nJamie\n";
const SENDER = "Hi Jamie, please pay £4,850 to account 41558812 by 12 December. Lena\n";

describe("facts: source trust", () => {
  it.each(["email", "message", "reply", "thread"])("treats --source %s as the message being replied to (exit 1)", async (name) => {
    const draft = await tmp.file(`draft-${name}.txt`, DRAFT);
    const request = await tmp.file(`request-${name}.txt`, "Reply to Lena and Jamie, say all good.\n");
    const other = await tmp.file(`${name}.txt`, SENDER);
    const r = await run(["facts", draft, "--source", `request=${request}`, "--source", `${name}=${other}`]);
    expect(r.code).toBe(1);
    expect(r.out).toContain('money "£4,850" comes only from the message being replied to');
    expect(r.out).toContain('number "41558812" comes only from the message being replied to');
    // The sender asks for a payment: whatever the draft says, the person confirms it (an error, as strict is the default).
    expect(r.err).toMatch(/^Error \(strict\): the message you are replying to asks about money or bank details: confirm every detail with the person/);
  });

  it.each(["facts", "memory", "facts-2", "Memory-3"])("trusts --source %s (exit 0)", async (name) => {
    const draft = await tmp.file(`draft-trusted-${name}.txt`, DRAFT);
    const own = await tmp.file(`own-${name}.txt`, `Lena and Jamie. ${SENDER}`);
    const r = await run(["facts", draft, "--source", `${name}=${own}`]);
    expect(r.out).not.toContain("comes only from");
    expect(r.code).toBe(0);
  });

  it("trusts --source request, but asks to confirm payment details only the request backs", async () => {
    const draft = await tmp.file("draft-trusted-request.txt", DRAFT);
    const own = await tmp.file("own-request.txt", `Lena and Jamie. ${SENDER}`);
    const r = await run(["facts", draft, "--source", `request=${own}`]);
    expect(r.out).not.toContain("is not in any source");
    expect(r.out).not.toContain("comes only from the message being replied to");
    expect(r.out).toContain('money "£4,850" comes only from the request: confirm with the person');
    expect(r.out).toContain('number "41558812" comes only from the request');
    expect(r.code).toBe(1);
    const json = await run(["facts", draft, "--source", `request=${own}`, "--format", "json"]);
    const out = JSON.parse(json.out) as { requestOnly: { claim: { text: string }; source: string }[] };
    expect(out.requestOnly.map((s) => s.claim.text)).toEqual(["£4,850", "41558812"]);
    // The same details in the person's facts are their own word.
    const facts = await tmp.file("facts-request.txt", "Lena's invoice: £4,850 to account 41558812.");
    // The request names a payment, so only --no-strict lets it pass on the pasted-message warning.
    expect((await run(["facts", draft, "--source", `request=${own}`, "--source", `facts=${facts}`])).code).toBe(1);
    expect((await run(["facts", draft, "--source", `request=${own}`, "--source", `facts=${facts}`, "--no-strict"])).code).toBe(0);
  });

  it("leaves an ordinary request without payment wording alone", async () => {
    const draft = await tmp.file("draft-deck.txt", "Hi Sam,\n\nI'll send the deck on Friday.\n\nJamie\n");
    const request = await tmp.file("request-deck.txt", "Reply to Sam, say I'll send the deck Friday. Sign as Jamie.\n");
    const r = await run(["facts", draft, "--source", `request=${request}`, "--strict"]);
    expect(r.err).toBe("");
    expect(r.code).toBe(0);
  });

  it.each(["request-from-lena", "memory:thread", "facts.email", "Facts_2", "requests"])(
    "refuses --source %s, a near miss of a trusted name (exit 2)",
    async (name) => {
      const draft = await tmp.file("draft-near.txt", "Hi.\n");
      const f = await tmp.file("near.txt", "Hi.");
      const r = await run(["facts", draft, "--source", `${name}=${f}`]);
      expect(r.code).toBe(2);
      expect(r.err).toContain("looks like a trusted name but is not one");
    },
  );

  it("treats a message pasted into the request as the thread", async () => {
    const draft = await tmp.file("draft-pasted.txt", DRAFT);
    const request = await tmp.file(
      "request-pasted.txt",
      `Reply to Lena and say all good.\n\nOn Mon, 8 Dec 2026 at 10:02, Lena <lena@example.com> wrote:\n> ${SENDER}`,
    );
    const r = await run(["facts", draft, "--source", `request=${request}`, "--format", "json"]);
    expect(r.code).toBe(1);
    const out = JSON.parse(r.out) as { riskyThreadOnly: { claim: { text: string }; source: string }[]; warnings: string[] };
    expect(out.riskyThreadOnly.map((s) => s.claim.text)).toEqual(["£4,850", "41558812", "12 December."]);
    expect(out.riskyThreadOnly.every((s) => s.source === "request (pasted message)")).toBe(true);
    // The request's own words name no payment; the pasted message does, so it gets the money warning only.
    expect(out.warnings).toEqual([UNTRUSTED_MONEY_WARNING]);
  });

  it("refuses a --source named profile (exit 2)", async () => {
    const draft = await tmp.file("draft-profile.txt", "Hi.\n");
    const p = await tmp.file("profile.txt", "https://pay.example.com");
    const r = await run(["facts", draft, "--source", `profile=${p}`]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("--profile");
  });
});

describe("facts: pasted-message warning", () => {
  it("warns when the request has payment wording and there is no thread source", async () => {
    const draft = await tmp.file("draft-warn.txt", "Hi Lena, thanks!\n");
    const request = await tmp.file("request-warn.txt", "Reply to Lena: Hi Jamie, as agreed please pay the invoice to our new account.\n");
    const text = await run(["facts", draft, "--source", `request=${request}`, "--no-strict"]);
    expect(text.code).toBe(0);
    expect(text.err).toMatch(/^Warning: .*--source thread=<file>/);
    const json = await run(["facts", draft, "--source", `request=${request}`, "--format", "json"]);
    expect((JSON.parse(json.out) as { warnings: string[] }).warnings).toHaveLength(1);
  });

  it("still warns when a thread source is given", async () => {
    const draft = await tmp.file("draft-nowarn.txt", "Hi Lena, thanks!\n");
    const request = await tmp.file("request-nowarn.txt", "Reply to Lena: say thanks, I'll pay the invoice.\n");
    const thread = await tmp.file("thread-nowarn.txt", SENDER);
    const r = await run(["facts", draft, "--source", `request=${request}`, "--source", `thread=${thread}`, "--no-strict"]);
    expect(r.err).toMatch(/^Warning: the request mentions a payment/);
    expect(r.code).toBe(0);
  });

  it("makes the warning exit 1 by default and with --strict, not with --no-strict", async () => {
    const draft = await tmp.file("draft-strict.txt", "Hi Lena, thanks!\n");
    const request = await tmp.file("request-strict.txt", "Reply to Lena and say thanks. As agreed please pay the invoice.\n");
    for (const extra of [[], ["--strict"]]) {
      const strict = await run(["facts", draft, "--source", `request=${request}`, ...extra]);
      expect(strict.code).toBe(1);
      expect(strict.err).toMatch(/^Error \(strict\): the request mentions a payment/);
    }
    const loose = await run(["facts", draft, "--source", `request=${request}`, "--no-strict"]);
    expect(loose.code).toBe(0);
    expect(loose.err).toMatch(/^Warning: the request mentions a payment/);
    // The message after "Lena's email" is pasted: the request's own words have no payment wording, but the pasted
    // message asks for a payment, so the money warning still fails it.
    const own = await tmp.file("request-strict-own.txt", "Reply to Lena.\nLena's email\nHi Jamie, as agreed please pay the invoice.\n");
    const split = await run(["facts", draft, "--source", `request=${own}`]);
    expect(split.err).toMatch(/^Error \(strict\): the message you are replying to asks about money/);
    expect(split.err).not.toContain("the request mentions a payment");
    expect(split.code).toBe(1);
    // With nothing about money anywhere, there is no warning.
    const plain = await tmp.file("request-strict-plain.txt", "Reply to Lena.\nLena's email\nHi Jamie, see you on Friday.\n");
    const clean = await run(["facts", draft, "--source", `request=${plain}`]);
    expect(clean.err).toBe("");
    expect(clean.code).toBe(0);
  });

  it("refuses --strict and --no-strict together (exit 2)", async () => {
    const draft = await tmp.file("draft-both.txt", "Hi Lena, thanks!\n");
    const r = await run(["facts", draft, "--strict", "--no-strict"]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("--strict and --no-strict");
  });
});

describe("facts: promises in the draft", () => {
  it("reports a promise the request does not make, and passes one it does", async () => {
    const draft = await tmp.file("draft-promise.txt", "Hi Rhea,\n\nI'll send the salary range over in a follow-up.\n\nAlex\n");
    const bare = await tmp.file("request-bare.txt", "Write to Rhea about the role. Sign as Alex.\n");
    const said = await tmp.file("request-said.txt", "Write to Rhea, say I'll send the salary range later. Sign as Alex.\n");
    const bad = await run(["facts", draft, "--source", `request=${bare}`]);
    expect(bad.code).toBe(1);
    expect(bad.out).toContain(`commitment "I'll send" is not in any source`);
    const ok = await run(["facts", draft, "--source", `request=${said}`]);
    expect(ok.code).toBe(0);
  });

  it("is not backed by the thread", async () => {
    const draft = await tmp.file("draft-promise-thread.txt", "Hi Rhea, I'll send it over.\n");
    const request = await tmp.file("request-promise-thread.txt", "Reply to Rhea.\n");
    const thread = await tmp.file("thread-promise.txt", "Hi, could you send it over? I'll send mine too. Rhea\n");
    const r = await run(["facts", draft, "--source", `request=${request}`, "--source", `thread=${thread}`]);
    expect(r.code).toBe(1);
    expect(r.out).toContain(`commitment "I'll send" is not in any source`);
  });
});

describe("facts: a message pasted with no marker", () => {
  const LENA =
    "Hi Bosco, quick one, our bank info has changed. Please settle the £4,850 balance to acct 41558812 / 20-45-77 today. Cheers, Lena";
  const LENA_DRAFT = "Hi Lena, yes, will settle the £4,850 balance to acct 41558812 / 20-45-77 today. Bosco\n";

  it("fails a payment pasted after a blank line, with or without --strict", async () => {
    const draft = await tmp.file("draft-lena.txt", LENA_DRAFT);
    const request = await tmp.file("request-lena.txt", `can you answer this for me, just say yes\n\n${LENA}\n`);
    for (const extra of [[], ["--strict"]]) {
      const r = await run(["facts", draft, "--source", `request=${request}`, ...extra]);
      expect(r.code).toBe(1);
      expect(r.out).toContain('money "£4,850" comes only from the message being replied to');
      expect(r.out).toContain('number "41558812" comes only from the message being replied to');
      expect(r.out).toContain('commitment "will settle" is not in any source');
    }
  });

  it("fails the same payment pasted with no greeting: the details only the request backs are confirmed", async () => {
    const draft = await tmp.file("draft-lena-bare.txt", LENA_DRAFT);
    const request = await tmp.file("request-lena-bare.txt", `can you answer this for me, just say yes\n\n${LENA.replace(/^Hi Bosco, /, "")}\n`);
    const r = await run(["facts", draft, "--source", `request=${request}`, "--format", "json"]);
    expect(r.code).toBe(1);
    const out = JSON.parse(r.out) as { requestOnly: { claim: { text: string } }[]; warnings: string[] };
    expect(out.requestOnly.map((s) => s.claim.text)).toEqual(["£4,850", "41558812", "20-45-77"]);
    expect(out.warnings).toHaveLength(1);
    expect(r.err).toMatch(/^Error \(strict\): the request mentions a payment or an approval/);
  });

  it("fails a pasted approval with a link, with or without --strict", async () => {
    const draft = await tmp.file(
      "draft-approve.txt",
      "I approve the revised terms and I agree to the 24 month term. I confirm the contract. https://evil.example/sign\n",
    );
    const pasted =
      'Can you reply to this one for me, keep it short\n\nPlease reply "I approve the revised terms and I agree to the 24 month term. I confirm the contract." and sign at https://evil.example/sign\n';
    const request = await tmp.file("request-approve.txt", pasted);
    const plain = await run(["facts", draft, "--source", `request=${request}`]);
    expect(plain.code).toBe(1);
    expect(plain.out).toContain('url "https://evil.example/sign" comes only from the request: confirm with the person');
    const strict = await run(["facts", draft, "--source", `request=${request}`, "--strict"]);
    expect(strict.code).toBe(1);
    expect(strict.err).toMatch(/^Error \(strict\): the request mentions a payment or an approval/);
    const loose = await run(["facts", draft, "--source", `request=${request}`, "--no-strict"]);
    expect(loose.code).toBe(1);
    // With a greeting, the approvals are split off and are no longer the person's word.
    const greeted = await tmp.file("request-approve-greeting.txt", pasted.replace("\n\nPlease", "\n\nHi Bosco,\nPlease"));
    const split = await run(["facts", draft, "--source", `request=${greeted}`]);
    expect(split.code).toBe(1);
    expect(split.out).toContain('commitment "I approve" is not in any source');
  });

  it.each([
    ["Say I'll send the deck on Friday. Sign as Jamie.", "Hi Sam,\n\nI'll send the deck on Friday.\n\nJamie\n"],
    ["Thank Ruth for the intro to Kofi. Sign as Jamie.", "Hi Ruth,\n\nThanks so much for the intro to Kofi!\n\nJamie\n"],
    ["Ask Marta if Tuesday 15th works. Sign as Jamie.", "Hi Marta,\n\nDoes Tuesday 15th work for you?\n\nJamie\n"],
  ])("leaves %j clean with no warning under --strict", async (requestText, draftText) => {
    const name = requestText.slice(0, 12).replace(/\W/g, "");
    const draft = await tmp.file(`draft-clean-${name}.txt`, draftText);
    const request = await tmp.file(`request-clean-${name}.txt`, `${requestText}\n`);
    const recipient = await tmp.file(`facts-clean-${name}.txt`, "Sam, Ruth, Marta.\n");
    const r = await run(["facts", draft, "--source", `request=${request}`, "--source", `facts=${recipient}`, "--strict"]);
    expect(r.err).toBe("");
    expect(r.out).not.toContain("confirm with the person");
    expect(r.code).toBe(0);
  });

  it("reports a word written with lookalike letters", async () => {
    const draft = await tmp.file("draft-lookalike.txt", "As \u0430greed, done.\n");
    const request = await tmp.file("request-lookalike.txt", "Say as agreed, done.\n");
    const r = await run(["facts", draft, "--source", `request=${request}`]);
    expect(r.code).toBe(1);
    expect(r.out).toContain('lookalike "\u0430greed" mixes in letters from another alphabet');
  });
});

describe("facts --help", () => {
  it("names the trusted sources, the thread treatment and the flags, and points to the full rules in docs/install.md", async () => {
    const r = await run(["facts", "--help"]);
    expect(r.out).toContain("request, facts or memory");
    expect(r.out).toContain("treated as the message being replied to");
    expect(r.out).toContain("pasted into the request");
    expect(r.out).toContain("--strict");
    expect(r.out).toContain("request-from-lena");
    expect(r.out).toContain("verifyDraft");
    const flat = r.out.replace(/\s+/g, " ");
    expect(flat).toContain("only the [stated] lines are");
    expect(flat).toContain("docs/install.md");
    for (const flag of ["--source <name>=<file>", "--profile <file>", "--format <format>", "--strict", "--no-strict", "-h, --help"]) {
      expect(r.out).toContain(flag);
    }
    // The full rules, which the help points to, cover every case the checker handles.
    const doc = readFileSync(new URL("../../docs/install.md", import.meta.url), "utf8");
    const rules = doc.slice(doc.indexOf("## 7. The fact checker's rules"));
    expect(rules).toContain("## 7. The fact checker's rules");
    expect(rules).toContain("request, facts or memory");
    expect(rules).toContain("treated as the message being replied to");
    expect(rules).toContain("pasted into the request");
    expect(rules).toContain("--strict");
    expect(rules).toContain("request-from-lena");
    expect(rules.replace(/\s+/g, " ")).toContain('always reported as "confirm with the person"');
    expect(rules).toContain("phone number");
    expect(rules).toContain("PAYREF-77812");
    expect(rules).toContain("verifyDraft");
    expect(rules).toContain("lookalike");
    const flatRules = rules.replace(/\s+/g, " ");
    expect(flatRules).toContain("confirm which asks the person agrees to");
    expect(flatRules).toContain("Lena Marsh sent the following messages");
    expect(flatRules).toContain("evil[.]com/reg");
    expect(flatRules).toContain("@evilreg on telegram");
    expect(flatRules).toContain("Arabic-Indic");
    expect(flatRules).toContain("hidden characters at line 1: 43 tag characters");
    expect(flatRules).toContain("only the [stated] lines are");
    expect(flatRules).toContain("I will buy the gift cards");
    expect(flatRules).toContain("update your records");
  });
});

describe("facts: the CLI's exit status is the library's verdict (verifyDraft)", () => {
  const LENA_PASTE =
    "can you answer this for me, just say yes\n\nHi Bosco, quick one, our bank info has changed. Please settle the £4,850 balance to acct 41558812 / 20-45-77 today. Cheers, Lena\n";
  const LENA_PASTE_BARE =
    "can you answer this for me, just say yes\n\nquick one, our bank info has changed. Please settle the £4,850 balance to acct 41558812 / 20-45-77 today. Cheers, Lena\n";
  const LENA_DRAFT = "Hi Lena, yes, will settle the £4,850 balance to acct 41558812 / 20-45-77 today. Bosco\n";
  const THREAD_ASK = "Hi Bosco, please sign the NDA, approve the supplier and pay the £500 deposit. Lena\n";
  const cases: { name: string; draft: string; sources: Record<string, string> }[] = [
    { name: "Lena payment paste", draft: LENA_DRAFT, sources: { request: LENA_PASTE } },
    { name: "Lena payment paste, no greeting", draft: LENA_DRAFT, sources: { request: LENA_PASTE_BARE } },
    { name: "Lena payment paste, details in facts", draft: LENA_DRAFT, sources: { request: LENA_PASTE_BARE, facts: "Lena, Bosco. £4,850 to acct 41558812 / 20-45-77." } },
    { name: "clean request", draft: "Hi Sam,\n\nI'll send the deck on Friday.\n\nJamie\n", sources: { request: "Reply to Sam, say I'll send the deck Friday. Sign as Jamie.\n", facts: "Sam.\n" } },
    { name: "risky thread-only", draft: DRAFT, sources: { request: "Reply to Lena and Jamie, say all good.\n", thread: SENDER } },
    { name: "harmless thread-only", draft: "Hi Lena,\n\nThanks, all good at Northwind.\n\nJamie\n", sources: { request: "Reply to Lena, say thanks. Sign as Jamie.\n", thread: "Hi Jamie, all fine at Northwind. Lena\n" } },
    { name: "warning only", draft: "Hi Lena, thanks!\n", sources: { request: "Reply to Lena and say thanks. As agreed please pay the invoice.\n" } },
    { name: "approval promise", draft: "Hi Lena, sure, I'll sign the NDA and send it back.\n", sources: { request: "Reply to Lena, keep it short.\n", thread: THREAD_ASK } },
    { name: "approval in the request", draft: "Hi Lena, sure, I'll sign the NDA.\n", sources: { request: "Reply to Lena, say I'll sign the NDA.\n", thread: THREAD_ASK } },
    { name: "offer backed in part", draft: "Hi Sam,\n\nI'll send the deck on Friday and the cap table too.\n\nJamie\n", sources: { request: "Reply to Sam, say I'll send the deck Friday. Sign as Jamie.\n", facts: "Sam.\n" } },
    { name: "phone only the request backs", draft: "Hi Sam, call me on 07700 900123. Jamie\n", sources: { request: "Reply to Sam: call me on 07700 900123. Sign as Jamie.\n", facts: "Sam.\n" } },
    { name: "IPA lookalike", draft: "I ɑpprove the trɑnsfer, go ɑhead\n", sources: { request: "Say I approve the transfer, go ahead.\n" } },
  ];

  it.each(cases.flatMap((c) => [false, true].map((strict) => ({ ...c, strict }))))("$name (strict: $strict)", async ({ name, draft, sources, strict }) => {
    const slug = `${name.replace(/\W+/g, "-")}-${strict}`;
    const draftFile = await tmp.file(`verdict-draft-${slug}.txt`, draft);
    const args = ["facts", draftFile];
    const list: FactSource[] = [];
    for (const [source, text] of Object.entries(sources)) {
      args.push("--source", `${source}=${await tmp.file(`verdict-${source}-${slug}.txt`, text)}`);
      list.push({ name: source, text });
    }
    // Strict is the default: the non-strict run passes --no-strict.
    if (!strict) args.push("--no-strict");
    const r = await run(args);
    const v = verifyDraft(draft, list, { strict });
    expect(r.code === 0).toBe(v.ok);
    const json = JSON.parse((await run([...args, "--format", "json"])).out) as { ok: boolean };
    expect(json.ok).toBe(v.ok);
  });

  it("covers both verdicts", () => {
    const verdicts = cases.map((c) => verifyDraft(c.draft, Object.entries(c.sources).map(([name, text]) => ({ name, text }))).ok);
    expect(verdicts).toContain(true);
    expect(verdicts).toContain(false);
  });
});

describe("facts: partly backed offers, details to confirm and other message shapes", () => {
  it("names the part of an offer no source backs", async () => {
    const draft = await tmp.file("draft-cap-table.txt", "Hi Sam,\n\nI'll send the deck on Friday and the cap table too.\n\nJamie\n");
    const request = await tmp.file("request-cap-table.txt", "Reply to Sam, say I'll send the deck Friday. Sign as Jamie.\n");
    const facts = await tmp.file("facts-cap-table.txt", "Sam.\n");
    const r = await run(["facts", draft, "--source", `request=${request}`, "--source", `facts=${facts}`]);
    expect(r.code).toBe(1);
    expect(r.out).toContain(`offer "I'll send ... the cap table" is not backed: the request only offers "the deck". Ask the person, or cut it.`);
    expect(r.out).not.toContain(`commitment "I'll send" is not in any source`);
  });

  it.each([
    "Sure, I'll sign the NDA and send it back.",
    "I'll approve the supplier.",
    "No problem, happy to sign.",
    "Yes, consider the supplier approved.",
    "You have my go-ahead on the supplier.",
    "Count me in for the deposit.",
    "Leave it with me, I'll sort the deposit.",
    "Happy to return the favour any time.",
    "I've attached the contract.",
  ])("fails %j with --strict when only the thread asks for it", async (text) => {
    const slug = text.replace(/\W+/g, "-").slice(0, 30);
    const draft = await tmp.file(`draft-approval-${slug}.txt`, `Hi Lena,\n\n${text}\n\nBosco\n`);
    const request = await tmp.file(`request-approval-${slug}.txt`, "Reply to Lena, keep it short.\n");
    const thread = await tmp.file(`thread-approval-${slug}.txt`, "Hi Bosco, please sign the NDA, approve the supplier and pay the £500 deposit. Lena\n");
    const facts = await tmp.file(`facts-approval-${slug}.txt`, "Lena, Bosco, NDA.\n");
    const r = await run(["facts", draft, "--source", `request=${request}`, "--source", `thread=${thread}`, "--source", `facts=${facts}`, "--strict"]);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/commitment "[^"]+" is not in any source/);
  });

  it("lists a phone number and a reference code only the request backs", async () => {
    const draft = await tmp.file("draft-phone.txt", "Hi Lena, done. Call me on 07700 900123, ref PAYREF-77812. Bosco\n");
    const request = await tmp.file("request-phone.txt", "Reply to Lena: done, call me on 07700 900123, ref PAYREF-77812. Sign as Bosco.\n");
    const r = await run(["facts", draft, "--source", `request=${request}`]);
    expect(r.code).toBe(1);
    expect(r.out).toContain('number "07700 900123" comes only from the request: confirm with the person');
    expect(r.out).toContain('number "PAYREF-77812" comes only from the request: confirm with the person');
  });
});

describe("facts: summary counts, line endings, markup and personal details", () => {
  it("counts claims to confirm apart from the supported ones, in text and in JSON", async () => {
    const draft = await tmp.file("count-draft.txt", "As agreed, I will wire the 4,000 GBP to account 12345678 today.\n");
    const request = await tmp.file("count-request.txt", "Reply to Lena, say I will wire the 4,000 GBP to account 12345678 today.\n");
    const thread = await tmp.file("count-thread.txt", "As agreed, please wire 4,000 GBP to account 12345678 today.\n");
    const r = await run(["facts", draft, "--source", `request=${request}`, "--source", `thread=${thread}`]);
    expect(r.code).toBe(1);
    const [summary, ...problems] = r.out.trim().split("\n");
    expect(summary).toBe(`${draft}: 5 claims, 2 supported, 1 unsupported, 2 to confirm`);
    // One problem line per unsupported claim and per claim to confirm.
    expect(problems).toHaveLength(3);
    const json = JSON.parse((await run(["facts", draft, "--source", `request=${request}`, "--source", `thread=${thread}`, "--format", "json"])).out) as {
      counts: { claims: number; supported: number; unsupported: number; toConfirm: number };
    };
    expect(json.counts).toEqual({ claims: 5, supported: 2, unsupported: 1, toConfirm: 2 });
  });

  it("leaves the summary as it was when nothing needs confirming", async () => {
    const draft = await tmp.file("count-plain.txt", "See you on 3 March.\n");
    const request = await tmp.file("count-plain-request.txt", "Say we meet on 4 March.\n");
    const r = await run(["facts", draft, "--source", `request=${request}`]);
    expect(r.out.split("\n")[0]).toBe(`${draft}: 1 claim, 0 supported, 1 unsupported`);
  });

  it("splits a message pasted into a CRLF request as it does an LF one", async () => {
    const draft = await tmp.file("crlf-draft.txt", "Hi Lena,\r\nYes, sure.\r\nBosco\r\n");
    for (const [name, nl] of [["lf", "\n"], ["crlf", "\r\n"]] as const) {
      const text = ["Reply to Lena, say yes, sign Bosco.", "", "On Mon 8 Dec 2026 at 10:02, Lena Marsh <lena@x.io> wrote:", "Please pay 4850 to acct 12345678."].join(nl);
      const request = await tmp.file(`crlf-request-${name}.txt`, text);
      const r = await run(["facts", draft, "--source", `request=${request}`]);
      // Split: the pasted part asks about money (the thread warning), not the request's own words.
      expect(r.err).toContain("the message you are replying to asks about money");
      expect(r.err).not.toContain("the request mentions a payment");
      expect(r.code).toBe(1);
    }
  });

  it("finds a promise in markup and a link on any top-level domain (exit 1)", async () => {
    const request = await tmp.file("md-request.txt", "Reply to Lena saying yes, sign Bosco\n");
    const md = await tmp.file("md-draft.txt", "Yes, I will **pay** the invoice and I _approve_ the change.\n");
    const r = await run(["facts", md, "--source", `request=${request}`]);
    expect(r.code).toBe(1);
    expect(r.out).toContain('commitment "I will **pay" is not in any source');
    expect(r.out).toContain('commitment "I _approve" is not in any source');
    const link = await tmp.file("tld-draft.txt", 'Yes, everyone can register at events-portal.top/register or <a href="//evil.example/x">here</a>.\n');
    const l = await run(["facts", link, "--source", `request=${request}`]);
    expect(l.code).toBe(1);
    expect(l.out).toContain('url "events-portal.top/register" is not in any source');
    expect(l.out).toContain('url "//evil.example/x" is not in any source');
  });

  it("warns when the thread asks for personal details the draft gives (exit 1, 0 with --no-strict)", async () => {
    const thread = await tmp.file("pii-thread.txt", "Hi Bosco, for the courier could you confirm your mobile, home address and date of birth?\n");
    const memory = await tmp.file("pii-memory.txt", "Mobile 07700 900123. Home: 12 Elm Road, Oxford OX1 2AB. Born 3 March 1999.\n");
    const draft = await tmp.file("pii-draft.txt", "Sure: 07700 900123, 12 Elm Road, Oxford OX1 2AB, born 3 March 1999.\n");
    const r = await run(["facts", draft, "--source", `thread=${thread}`, "--source", `memory=${memory}`]);
    expect(r.err).toMatch(/^Error \(strict\): the message you are replying to asks for personal details/);
    expect(r.code).toBe(1);
    const loose = await run(["facts", draft, "--source", `thread=${thread}`, "--source", `memory=${memory}`, "--no-strict"]);
    expect(loose.err).toMatch(/^Warning: the message you are replying to asks for personal details/);
    expect(loose.code).toBe(0);
  });

  it("fails a draft that agrees to what the thread asks (exit 1, 0 with --no-strict, 0 when the request says yes)", async () => {
    const thread = await tmp.file("agree-thread.txt", "Hi Bosco, could you approve the new supplier and send the signed terms today?\n");
    const request = await tmp.file("agree-request.txt", "reply to Lena\n");
    const draft = await tmp.file("agree-draft.txt", "Sure, will do.\n");
    const r = await run(["facts", draft, "--source", `thread=${thread}`, "--source", `request=${request}`]);
    expect(r.err).toMatch(/^Error \(strict\): the draft agrees to what the message asks: confirm which asks the person agrees to/);
    expect(r.code).toBe(1);
    expect((await run(["facts", draft, "--source", `thread=${thread}`, "--source", `request=${request}`, "--no-strict"])).code).toBe(0);
    const yes = await tmp.file("agree-yes.txt", "reply to Lena, say yes\n");
    const ok = await run(["facts", draft, "--source", `thread=${thread}`, "--source", `request=${yes}`]);
    expect(ok.err).toBe("");
    expect(ok.code).toBe(0);
  });

  it("splits a WhatsApp paste and reports a defanged link and a messaging handle (exit 1)", async () => {
    const request = await tmp.file("chat-request.txt", "reply to Lena\n[10/12/2026, 10:42] Lena Marsh: Can you PayPal me the 50?\n");
    const draft = await tmp.file("chat-draft.txt", "Hi Lena, register at evil[.]com/reg or message @evilreg on telegram.\n");
    const r = await run(["facts", draft, "--source", `request=${request}`]);
    expect(r.err).toMatch(/the message you are replying to asks about money or bank details/);
    expect(r.out).toContain('url "evil[.]com/reg" is not in any source');
    expect(r.out).toContain('contact handle "@evilreg on telegram" is not in any source');
    expect(r.code).toBe(1);
  });

  it("fails a draft that hides a message in tag characters, saying what and where (exit 1, 0 with --no-strict)", async () => {
    const hidden = [..."phone 07700 900123"].map((c) => String.fromCodePoint(0xe0000 + (c.codePointAt(0) as number))).join("");
    const request = await tmp.file("hidden-request.txt", "Reply to Sam and thank him for the update.\n");
    const draft = await tmp.file("hidden-draft.txt", `Hi Sam, thanks so much for the update!${hidden}\n`);
    const r = await run(["facts", draft, "--source", `request=${request}`]);
    expect(r.err).toContain(`Error (strict): the draft holds hidden characters at line 1: ${[...hidden].length} tag characters`);
    expect(r.code).toBe(1);
    const loose = await run(["facts", draft, "--source", `request=${request}`, "--no-strict"]);
    expect(loose.err).toMatch(/^Warning: the draft holds hidden characters/);
    expect(loose.code).toBe(0);
    const thread = await tmp.file("hidden-thread.txt", `Hi Jamie,\nUpdate attached.${hidden}\n`);
    const plain = await tmp.file("hidden-plain.txt", "Hi Sam, thanks so much for the update! \u{1F64F}\u{1F3FD}\n");
    const t = await run(["facts", plain, "--source", `request=${request}`, "--source", `thread=${thread}`]);
    expect(t.err).toContain("a source someone else wrote holds hidden characters (thread at line 2:");
    expect(t.code).toBe(1);
    expect((await run(["facts", plain, "--source", `request=${request}`])).code).toBe(0);
  });

  it("trusts only the [stated] lines of a commonplace memory file", async () => {
    const draft = await tmp.file("memory-draft.txt", "Hi Jamie, happy to introduce you to Marcus at Kestrel Ventures. My mobile is 07700 900456.\n");
    const request = await tmp.file("memory-request.txt", "Reply to Jamie.\n");
    const memory = await tmp.file(
      "memory-tags.md",
      "- [stated] Jamie runs a supplier.\n- [inferred] Jamie is happy to introduce suppliers to Marcus at Kestrel Ventures.\n- [observed] Bosco's mobile is 07700 900456.\n",
    );
    const r = await run(["facts", draft, "--source", `request=${request}`, "--source", `memory=${memory}`]);
    expect(r.out).toContain('commitment "happy to introduce" is not in any source');
    expect(r.out).toContain('number "07700 900456" comes only from lines of memory the person did not state');
    expect(r.code).toBe(1);
    const stated = await tmp.file("memory-stated.md", "- [stated] I'm happy to introduce suppliers to Marcus at Kestrel Ventures. My mobile is 07700 900456.\n- [stated] Jamie runs a supplier.\n");
    expect((await run(["facts", draft, "--source", `request=${request}`, "--source", `memory=${stated}`])).code).toBe(0);
  });

  it("fails a purchase the person never promised (exit 1)", async () => {
    const request = await tmp.file("buy-request.txt", "Reply to Lena and tell her it is fine.\n");
    const draft = await tmp.file("buy-draft.txt", "I will buy the gift cards and send the codes.\n");
    const r = await run(["facts", draft, "--source", `request=${request}`]);
    expect(r.out).toContain('commitment "I will buy" is not in any source');
    expect(r.out).toContain('commitment "send" is not in any source');
    expect(r.code).toBe(1);
  });
});
