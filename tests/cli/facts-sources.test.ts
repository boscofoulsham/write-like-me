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

  it.each(["facts", "memory", "request"])("trusts --source %s (exit 0)", async (name) => {
    const draft = await tmp.file(`draft-trusted-${name}.txt`, DRAFT);
    const own = await tmp.file(`own-${name}.txt`, `Lena and Jamie. ${SENDER}`);
    const r = await run(["facts", draft, "--source", `${name}=${own}`]);
    expect(r.out).not.toContain("comes only from");
    expect(r.code).toBe(0);
  });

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

  it("does not warn when a thread source is given", async () => {
    const draft = await tmp.file("draft-nowarn.txt", "Hi Lena, thanks!\n");
    const request = await tmp.file("request-nowarn.txt", "Reply to Lena: say thanks, I'll pay the invoice.\n");
    const thread = await tmp.file("thread-nowarn.txt", SENDER);
    const r = await run(["facts", draft, "--source", `request=${request}`, "--source", `thread=${thread}`]);
    expect(r.err).toBe("");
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

describe("facts --help", () => {
  it("names the trusted sources and the thread treatment", async () => {
    const r = await run(["facts", "--help"]);
    expect(r.out).toContain("request, facts or memory");
    expect(r.out).toContain("treated as the message being replied to");
    expect(r.out).toContain("pasted into the request");
  });
});
