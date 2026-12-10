// write-like-me facts against the real fact checker: which source names are trusted, a message pasted into the
// request, the warning for a request with payment wording, and promises in the draft.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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
    expect(r.err).toBe("");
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
    expect((await run(["facts", draft, "--source", `request=${own}`, "--source", `facts=${facts}`])).code).toBe(0);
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
    expect(out.warnings).toEqual([]);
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
    const text = await run(["facts", draft, "--source", `request=${request}`]);
    expect(text.code).toBe(0);
    expect(text.err).toMatch(/^Warning: .*--source thread=<file>/);
    const json = await run(["facts", draft, "--source", `request=${request}`, "--format", "json"]);
    expect((JSON.parse(json.out) as { warnings: string[] }).warnings).toHaveLength(1);
  });

  it("still warns when a thread source is given", async () => {
    const draft = await tmp.file("draft-nowarn.txt", "Hi Lena, thanks!\n");
    const request = await tmp.file("request-nowarn.txt", "Reply to Lena: say thanks, I'll pay the invoice.\n");
    const thread = await tmp.file("thread-nowarn.txt", SENDER);
    const r = await run(["facts", draft, "--source", `request=${request}`, "--source", `thread=${thread}`]);
    expect(r.err).toMatch(/^Warning: the request mentions a payment/);
    expect(r.code).toBe(0);
  });

  it("--strict makes the warning exit 1", async () => {
    const draft = await tmp.file("draft-strict.txt", "Hi Lena, thanks!\n");
    const request = await tmp.file("request-strict.txt", "Reply to Lena and say thanks. As agreed please pay the invoice.\n");
    const strict = await run(["facts", draft, "--source", `request=${request}`, "--strict"]);
    expect(strict.code).toBe(1);
    expect(strict.err).toMatch(/^Error \(--strict\): the request mentions a payment/);
    // The message after "Lena's email" is pasted: the request's own words have no payment wording.
    const own = await tmp.file("request-strict-own.txt", "Reply to Lena.\nLena's email\nHi Jamie, as agreed please pay the invoice.\n");
    const split = await run(["facts", draft, "--source", `request=${own}`, "--strict"]);
    expect(split.err).toBe("");
    expect(split.code).toBe(0);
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

describe("facts: a message pasted with no marker (security review repros)", () => {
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
    expect(r.err).toMatch(/^Warning: the request mentions a payment or an approval/);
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
    expect(strict.err).toMatch(/^Error \(--strict\): the request mentions a payment or an approval/);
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
  it("names the trusted sources and the thread treatment", async () => {
    const r = await run(["facts", "--help"]);
    expect(r.out).toContain("request, facts or memory");
    expect(r.out).toContain("treated as the message being replied to");
    expect(r.out).toContain("pasted into the request");
    expect(r.out).toContain("--strict");
    expect(r.out).toContain("request-from-lena");
    expect(r.out).toContain("always reported as \"confirm with\nthe person\"");
    expect(r.out).toContain("lookalike");
  });
});
