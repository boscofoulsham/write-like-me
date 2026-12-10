import { execFileSync } from "node:child_process";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { commit, makeRepo, runScript } from "./helpers.ts";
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
  it("allows Ofcom's drama range (07700 900xxx), which is never a real phone, but not a real number on the same line", async () => {
    await repo.add({ "a.md": "call 07700 900123 or +44 7700 900456\n", "b.md": "call 07700 900123 or 07123 456789\n" });
    const r = runScript("denylist-check.ts", repo.dir);
    expect(r.out).not.toContain("a.md:1:");
    expect(r.out).toContain("b.md:1: UK mobile number");
  });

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
    await repo.add({ "src/a.ts": "// someone@gmail.test\n// me@example.com ok\n// a@anthropic.com is a real company domain\n// 1+x@users.noreply.github.com ok\n// b@example.org c@example.net\n" });
    const r = runScript("denylist-check.ts", repo.dir);
    expect(r.code).toBe(1);
    expect(r.out).toContain("src/a.ts:1:");
    expect(r.out).not.toContain("src/a.ts:2:");
    expect(r.out).toContain("src/a.ts:3:");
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

describe("denylist-check: international numbers", () => {
  it("flags +<country code> mobile numbers with or without spaces", async () => {
    await repo.add({
      "a.md": "us +1 415 555 0123\nfr +33 6 12 34 56 78\nde +4915112345678\nin +91 98765 43210\nau +61 412 345 678\n",
    });
    const r = runScript("denylist-check.ts", repo.dir);
    expect(r.code).toBe(1);
    for (const n of [1, 2, 3, 4, 5]) expect(r.out).toContain(`a.md:${n}: international phone number`);
    expect(r.out).not.toContain("5555");
    expect(r.out).not.toContain("345");
  });

  it("still calls a UK mobile a UK mobile, once", async () => {
    await repo.add({ "a.md": "+44 7123 456789\n" });
    const r = runScript("denylist-check.ts", repo.dir);
    expect(r.out).toContain("a.md:1: UK mobile number");
    expect(r.out).not.toContain("international");
  });

  it("does not flag short codes, sums or numbers without a plus", async () => {
    await repo.add({ "a.md": "+1 555 0123\n2+2 = 4\nid 33612345678\nversion 1.2.3+20261209\n" });
    expect(runScript("denylist-check.ts", repo.dir).code).toBe(0);
  });
});

describe("denylist-check: GitHub Actions warning", () => {
  const PUSH_MAIN = { GITHUB_ACTIONS: "true", GITHUB_EVENT_NAME: "push", GITHUB_REF: "refs/heads/main" };

  it("warns with an annotation on a push to main with no denylist, and still exits 0", async () => {
    await repo.add({ "a.md": "hello\n" });
    const r = runScript("denylist-check.ts", repo.dir, PUSH_MAIN);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/^::warning title=Denylist not set::.*WLM_DENYLIST.*not set.*personal terms were not checked/m);
  });

  it("exits 1 with the warning when WLM_DENYLIST_REQUIRED=true", async () => {
    await repo.add({ "a.md": "hello\n" });
    const r = runScript("denylist-check.ts", repo.dir, { ...PUSH_MAIN, WLM_DENYLIST_REQUIRED: "true" });
    expect(r.code).toBe(1);
    expect(r.out).toContain("::warning");
  });

  it("does not warn on a pull request, another branch, outside Actions, or with an empty secret on a PR", async () => {
    await repo.add({ "a.md": "hello\n" });
    const envs: Record<string, string>[] = [
      { ...PUSH_MAIN, GITHUB_EVENT_NAME: "pull_request" },
      { ...PUSH_MAIN, GITHUB_REF: "refs/heads/feature" },
      { GITHUB_EVENT_NAME: "push", GITHUB_REF: "refs/heads/main" },
      { GITHUB_ACTIONS: "true", GITHUB_EVENT_NAME: "pull_request", WLM_DENYLIST: "" },
    ];
    for (const env of envs) {
      const r = runScript("denylist-check.ts", repo.dir, env);
      expect(r.code).toBe(0);
      expect(r.out).not.toContain("::warning");
    }
  });

  it("does not warn when the denylist is set", async () => {
    await repo.add({ "a.md": "hello\n" });
    const r = runScript("denylist-check.ts", repo.dir, { ...PUSH_MAIN, WLM_DENYLIST: "Zebediah" });
    expect(r.code).toBe(0);
    expect(r.out).not.toContain("::warning");
  });

  it("treats an empty secret as not set", async () => {
    await repo.add({ "a.md": "hello\n" });
    const r = runScript("denylist-check.ts", repo.dir, { ...PUSH_MAIN, WLM_DENYLIST: "" });
    expect(r.out).toContain("::warning");
  });
});

describe("denylist-check --history", () => {
  it("finds a term and a contact detail that were committed and later removed", async () => {
    await repo.add({ "a.md": "fine\n" });
    commit(repo.dir, "first");
    await repo.add({ "notes.md": "one\ntwo\nSpoke to Zebediah Quill\ncall +33 6 12 34 56 78\n" });
    commit(repo.dir, "second");
    commit(repo.dir, "remove it", ["notes.md"]);
    const tree = runScript("denylist-check.ts", repo.dir, { WLM_DENYLIST: "zebediah quill" });
    expect(tree.code).toBe(0);
    const r = runScript("denylist-check.ts", repo.dir, { WLM_DENYLIST: "zebediah quill" }, ["--history"]);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/^[0-9a-f]{12}:notes\.md:3: denylist term z\*\*\*\*$/m);
    expect(r.out).toMatch(/^[0-9a-f]{12}:notes\.md:4: international phone number$/m);
    expect(r.out.toLowerCase()).not.toContain("quill");
    expect(r.out).toContain("2 hits");
  });

  it("only looks at added lines, reports their line numbers in that commit, and passes a clean history", async () => {
    await repo.add({ "a.md": "l1\nl2\nl3\n" });
    commit(repo.dir, "first");
    await repo.add({ "a.md": "l1\nl2\nl3\nl4 Zebediah\n" });
    commit(repo.dir, "second");
    const r = runScript("denylist-check.ts", repo.dir, { WLM_DENYLIST: "Zebediah" }, ["--history"]);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/:a\.md:4: denylist term Z\*\*\*\*/);
    expect(r.out).not.toMatch(/:a\.md:[123]:/);
    const clean = runScript("denylist-check.ts", repo.dir, { WLM_DENYLIST: "Nobody" }, ["--history"]);
    expect(clean.code).toBe(0);
    expect(clean.out).toContain("denylist-check --history: ok (2 commits");
  });

  it("does not mistake an added line starting with ++ for a file header", async () => {
    await repo.add({ "a.md": "x\n" });
    commit(repo.dir, "first");
    await repo.add({ "a.md": "x\n++ b/fake.md Zebediah\n" });
    commit(repo.dir, "second");
    const r = runScript("denylist-check.ts", repo.dir, { WLM_DENYLIST: "Zebediah" }, ["--history"]);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/:a\.md:2: denylist term/);
  });

  it("scans commit messages, authors, and commits on other branches", async () => {
    await repo.add({ "a.md": "x\n" });
    commit(repo.dir, "first, as discussed with Zebediah\n\nCo-Authored-By: Claude <noreply@anthropic.com>");
    execFileSync("git", ["checkout", "-q", "-b", "side"], { cwd: repo.dir });
    await repo.add({ "b.md": "Quillon was here\n" });
    commit(repo.dir, "side work");
    execFileSync("git", ["checkout", "-q", "-"], { cwd: repo.dir });
    const r = runScript("denylist-check.ts", repo.dir, { WLM_DENYLIST: "Zebediah\nQuillon" }, ["--history"]);
    expect(r.code).toBe(1);
    // Lines 1 and 2 are the author and committer, then the message.
    expect(r.out).toMatch(/^[0-9a-f]{12}:\(commit message\):3: denylist term Z\*\*\*\*$/m);
    expect(r.out).toMatch(/^[0-9a-f]{12}:b\.md:1: denylist term Q\*\*\*\*$/m);
    expect(r.out).not.toContain("email address");
  });

  it("passes GitHub's own merge commits (committer noreply@github.com)", async () => {
    await repo.add({ "a.md": "x\n" });
    commit(repo.dir, "first");
    execFileSync("git", ["checkout", "-q", "-b", "feature"], { cwd: repo.dir });
    await repo.add({ "b.md": "y\n" });
    commit(repo.dir, "feature work");
    execFileSync("git", ["checkout", "-q", "-"], { cwd: repo.dir });
    const env = { ...process.env, GIT_COMMITTER_NAME: "GitHub", GIT_COMMITTER_EMAIL: "noreply@github.com", GIT_AUTHOR_NAME: "Test", GIT_AUTHOR_EMAIL: "test@example.com" };
    execFileSync("git", ["-c", "commit.gpgsign=false", "merge", "-q", "--no-ff", "-m", "Merge feature", "feature"], { cwd: repo.dir, env });
    const r = runScript("denylist-check.ts", repo.dir, {}, ["--history"]);
    expect(r.out).not.toContain("email address");
    expect(r.code).toBe(0);
  });

  it("flags a personal author email in the history", async () => {
    await repo.add({ "a.md": "x\n" });
    execFileSync("git", ["-c", "user.name=Someone", "-c", "user.email=someone@mail.test", "-c", "commit.gpgsign=false", "commit", "-q", "-m", "work"], { cwd: repo.dir });
    const r = runScript("denylist-check.ts", repo.dir, {}, ["--history"]);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/:\(commit message\):1: email address outside the allowed example domains/);
    expect(r.out).not.toContain("someone@");
  });

  it("scans annotated tag messages and taggers", async () => {
    await repo.add({ "a.md": "x\n" });
    commit(repo.dir, "first");
    execFileSync("git", ["-c", "user.name=T", "-c", "user.email=t@example.com", "tag", "-a", "v1", "-m", "release notes from Zebediah"], { cwd: repo.dir });
    const r = runScript("denylist-check.ts", repo.dir, { WLM_DENYLIST: "Zebediah" }, ["--history"]);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/\(tag message\):\d+: denylist term Z\*\*\*\*/);
  });

  it("rejects unknown arguments with exit 2", async () => {
    await repo.add({ "a.md": "x\n" });
    expect(runScript("denylist-check.ts", repo.dir, {}, ["--nope"]).code).toBe(2);
  });
});

describe("denylist-check: tracked export files", () => {
  it("flags tracked .zip, .mbox and .eml files by name, whatever they hold", async () => {
    await repo.add({
      "Basic_LinkedInDataExport.zip": Buffer.from([80, 75, 3, 4, 0, 0]),
      "mail/Sent.mbox": "From x\n",
      "notes/reply.EML": "hello\n",
      "a.md": "clean\n",
    });
    const r = runScript("denylist-check.ts", repo.dir);
    expect(r.code).toBe(1);
    expect(r.out).toContain("Basic_LinkedInDataExport.zip: raw export file");
    expect(r.out).toContain("mail/Sent.mbox: raw export file");
    expect(r.out).toContain("notes/reply.EML: raw export file");
    expect(r.out).toContain("denylist-check: 3 hits");
  });

  it("allows the synthetic fixtures and test files, and ignores untracked exports", async () => {
    await repo.add({ "fixtures/onboarding/takeout-sent.mbox": "From x\n", "tests/fixtures/sample.eml": "hi\n" });
    await repo.add({ "export.zip": "PK" }, { track: false });
    const r = runScript("denylist-check.ts", repo.dir);
    expect(r.code).toBe(0);
  });
});
