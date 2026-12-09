import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeRepo, runScript } from "./helpers.ts";
import type { Repo } from "./helpers.ts";
import { maskTerm } from "../../scripts/denylist-check.ts";

let repo: Repo;
beforeEach(async () => {
  repo = await makeRepo();
});
afterEach(() => repo.cleanup());

const NO_LIST = "No denylist found, skipping (set WLM_DENYLIST in CI)";

describe("denylist-check: terms", () => {
  it("skips with a message and exit 0 when there is no denylist", async () => {
    await repo.add({ "a.md": "Zebediah was here\n" });
    const r = runScript("denylist-check.ts", repo.dir);
    expect(r.code).toBe(0);
    expect(r.out).toContain(NO_LIST);
  });

  it("exits 1 without a denylist when WLM_DENYLIST_REQUIRED=true", async () => {
    await repo.add({ "a.md": "hello\n" });
    const r = runScript("denylist-check.ts", repo.dir, { WLM_DENYLIST_REQUIRED: "true" });
    expect(r.code).toBe(1);
    expect(r.out).toContain(NO_LIST);
  });

  it("reads terms from .denylist, ignores comments, matches case-insensitively and masks the term", async () => {
    await repo.add({ "notes.md": "line one\nSpoke to ZEBEDIAH Quill today\n" });
    await repo.add({ ".denylist": "# people\nzebediah quill\n\n" }, { track: false });
    const r = runScript("denylist-check.ts", repo.dir);
    expect(r.code).toBe(1);
    expect(r.out).toContain("notes.md:2:");
    expect(r.out).toContain("z****");
    expect(r.out.toLowerCase()).not.toContain("zebediah");
    expect(r.out.toLowerCase()).not.toContain("quill");
  });

  it("reads terms from WLM_DENYLIST (newline separated)", async () => {
    await repo.add({ "a.md": "ok\nreach me at zed.quill@mail.test\n" });
    const r = runScript("denylist-check.ts", repo.dir, { WLM_DENYLIST: "nothing here\nzed.quill@mail.test" });
    expect(r.code).toBe(1);
    expect(r.out).toContain("a.md:2:");
    expect(r.out).not.toContain("quill");
  });

  it("uses word boundaries and treats dots as literal", async () => {
    await repo.add({ "a.md": "Zebediahs and unzebediah are fine\nzebXdiah\nfoo.bar and fooXbar\n" });
    const r = runScript("denylist-check.ts", repo.dir, { WLM_DENYLIST: "Zebediah\nzeb.diah\nfoo.bar" });
    expect(r.code).toBe(1);
    expect(r.out).toContain("a.md:3:");
    expect(r.out).not.toContain("a.md:1:");
    expect(r.out).not.toContain("a.md:2:");
  });

  it("passes when no term appears, and ignores untracked and binary files", async () => {
    await repo.add({ "a.md": "clean\n", "b.bin": Buffer.from([0, 0, 90, 101, 98]) });
    await repo.add({ "untracked.md": "Zebediah\n" }, { track: false });
    const r = runScript("denylist-check.ts", repo.dir, { WLM_DENYLIST: "Zebediah\nZeb" });
    expect(r.code).toBe(0);
  });

  it("applies denylist terms inside tests/ and fixtures too", async () => {
    await repo.add({ "tests/a.test.ts": "const n = 'Zebediah';\n" });
    const r = runScript("denylist-check.ts", repo.dir, { WLM_DENYLIST: "Zebediah" });
    expect(r.code).toBe(1);
  });

  it("masks with the first letter then asterisks", () => {
    expect(maskTerm("Zebediah Quill")).toBe("Z****");
  });
});

describe("denylist-check: built-in patterns (no denylist needed)", () => {
  it("flags UK mobile numbers in several formats", async () => {
    await repo.add({ "a.md": "call 07123 456789\nor 07123456789\nor +44 7123 456789\nor +447123456789\nor +44 (0)7123 456 789\n" });
    const r = runScript("denylist-check.ts", repo.dir);
    expect(r.code).toBe(1);
    for (const n of [1, 2, 3, 4, 5]) expect(r.out).toContain(`a.md:${n}:`);
    expect(r.out).not.toContain("7123");
  });

  it("does not flag landlines or longer digit runs", async () => {
    await repo.add({ "a.md": "office 020 7946 0958\nid 1007123456789\n" });
    expect(runScript("denylist-check.ts", repo.dir).code).toBe(0);
  });

  it("flags emails outside the allowed domains and never prints them", async () => {
    await repo.add({ "src/a.ts": "// someone@gmail.test\n// me@example.com ok\n// a@anthropic.com ok\n// 1+x@users.noreply.github.com ok\n// b@example.org c@example.net\n" });
    const r = runScript("denylist-check.ts", repo.dir);
    expect(r.code).toBe(1);
    expect(r.out).toContain("src/a.ts:1:");
    expect(r.out).not.toContain("src/a.ts:2:");
    expect(r.out).not.toContain("src/a.ts:3:");
    expect(r.out).not.toContain("src/a.ts:4:");
    expect(r.out).not.toContain("src/a.ts:5:");
    expect(r.out).not.toContain("gmail");
  });

  it("skips tests/ and fixtures/onboarding/ for the built-in patterns", async () => {
    await repo.add({ "tests/x.test.ts": "someone@gmail.test 07123 456789\n", "fixtures/onboarding/mail.json": "someone@gmail.test\n" });
    expect(runScript("denylist-check.ts", repo.dir).code).toBe(0);
  });

  it("still fails on patterns when a denylist exists and has no hits", async () => {
    await repo.add({ "a.md": "someone@gmail.test\n" });
    const r = runScript("denylist-check.ts", repo.dir, { WLM_DENYLIST: "Zebediah" });
    expect(r.code).toBe(1);
  });
});
