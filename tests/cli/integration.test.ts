// Runs each command against the real modules, spawned or in-process. Every test always runs.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { stringify } from "yaml";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeTmp, run } from "./helpers.ts";

const profileObject = {
  schema: "write-like-me/v1",
  name: "Sam",
  person: "first",
  spelling: "british",
  register: "warm, informal, direct",
  sentences: { target_words: 10, max_words: 25 },
  punctuation: { exclamation_marks: "often", em_dashes: "never", semicolons: "rarely", emoji: "rarely" },
  provenance: { sources: ["fictional"], anonymised: true, reviewed_by_person: true, built: "2026-12-09" },
};
const profileText = `---\n${stringify(profileObject)}---\n\nNotes for the agent.\n`;

let tmp: Awaited<ReturnType<typeof makeTmp>>;
beforeAll(async () => {
  tmp = await makeTmp();
});
afterAll(() => tmp.cleanup());

const CLI = fileURLToPath(new URL("../../src/cli.ts", import.meta.url));

describe("real modules", () => {
  it("runs as a script: node src/cli.ts --version", () => {
    const root = fileURLToPath(new URL("../..", import.meta.url));
    const out = execFileSync("node", [join(root, "src", "cli.ts"), "--version"], { encoding: "utf8" });
    expect(out.trim()).toMatch(/^\d+\.\d+\.\d+/);
  });

  it("check: flags an AI-sounding draft and passes a plain one", async () => {
    const bad = await tmp.file("bad.txt", "I hope this finds you well \u2014 I wanted to reach out about a unique opportunity.\n");
    const good = await tmp.file("good.txt", "Hey Sam, can I send you my CV?\n");
    const b = await run(["check", bad]);
    expect(b.code).toBe(1);
    expect(b.out.length).toBeGreaterThan(0);
    const g = await run(["check", good]);
    expect(g.code).toBe(0);
    const j = await run(["check", bad, "--format", "json"]);
    expect(() => JSON.parse(j.out)).not.toThrow();
    const s = await run(["check", bad, "--format", "sarif"]);
    expect(JSON.parse(s.out).version).toBe("2.1.0");
  });

  it("check: loads a real profile", async () => {
    const p = await tmp.file("profile.md", profileText);
    const f = await tmp.file("draft.txt", "Hey Sam, can I send you my CV?\n");
    const r = await run(["check", f, "--profile", p, "--channel", "linkedin-note"]);
    expect([0, 1]).toContain(r.code);
    expect(r.err).toBe("");
  });

  it("profile build: provenance names the requested source even when every sample is dropped", async () => {
    const mail = JSON.stringify([{ id: "1", from: "Someone Else <x@example.com>", to: "me@example.com", date: "2026-01-01", subject: "Hi", body: "This was written by someone else, not by me at all." }]);
    const f = await tmp.file("sent.json", mail);
    const r = await run(["profile", "build", "--name", "Jo", "--gmail-json", f, "--me", "me@example.com", "--today", "2026-12-09"]);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/sources:\s*\n?\s*-?\s*\[?gmail/);
    expect(r.out).not.toMatch(/sources:\s*\[?\s*paste/);
  });

  it("profile build: malformed Gmail JSON is a usage error, not an empty profile", async () => {
    const f = await tmp.file("bad.json", "{{{");
    const r = await run(["profile", "build", "--name", "Jo", "--gmail-json", f, "--me", "me@example.com"]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("not valid JSON");
  });

  it("facts: flags an invented figure and passes a backed one", async () => {
    const draft = await tmp.file("draft.txt", "Hey Sam, we sold 1,500 units last year.\n");
    const empty = await tmp.file("empty.txt", "Nothing useful here.\n");
    const backed = await tmp.file("backed.txt", "Email to Sam. We sold 1,500 units last year.\n");
    const bad = await run(["facts", draft, "--source", `facts=${empty}`]);
    expect(bad.code).toBe(1);
    expect(bad.out).toContain("Ask the person, or cut it");
    const ok = await run(["facts", draft, "--source", `facts=${backed}`]);
    expect(ok.code).toBe(0);
  });

  it("facts: the profile backs the sign-off name, never what its samples and notes say", async () => {
    const withSamples = {
      ...profileObject,
      channels: { email: { sign_off: "Best,\nSam" } },
      samples: [{ channel: "email", text: "As we discussed last week, we sold 1,500 units." }],
    };
    const p = await tmp.file("profile-samples.md", `---\n${stringify(withSamples)}---\n\nAs we discussed last week: 1,500 units.\n`);
    const request = await tmp.file("request.txt", "Email Priya about the role.\n");
    const draft = await tmp.file("draft.txt", "Hi Priya,\n\nAs we discussed last week, we sold 1,500 units.\n\nBest,\nSam\n");
    const r = await run(["facts", draft, "--source", `request=${request}`, "--profile", p, "--format", "json"]);
    expect(r.code).toBe(1);
    const out = JSON.parse(r.out) as { supported: { claim: { text: string }; source: string }[]; unsupported: { text: string }[] };
    expect(out.unsupported.map((c) => c.text)).toEqual(["As we discussed", "last week", "1,500"]);
    expect(out.supported.find((s) => s.claim.text === "Sam")?.source).toBe("profile");
  });

  it("profile validate: accepts a valid profile and rejects a broken one", async () => {
    const good = await tmp.file("good-profile.md", profileText);
    const broken = await tmp.file("broken-profile.md", `---\n${stringify({ ...profileObject, name: "" })}---\n`);
    expect((await run(["profile", "validate", good])).out).toContain(`OK ${good}`);
    const r = await run(["profile", "validate", broken]);
    expect(r.code).toBe(1);
    expect(r.out).toContain(`INVALID ${broken}`);
  });

  it("profile build: previews without saving", async () => {
    const samples = Array.from({ length: 6 }, (_, i) => `Hey! Thanks so much for the intro, really appreciate it. Happy to chat any time this week (${i}).\n\nCheers,\nSam`).join("\n---\n");
    const f = await tmp.file("paste.txt", samples);
    const r = await run(["profile", "build", "--name", "Sam", "--paste", f, "--today", "2026-12-09"]);
    expect(r.code).toBe(0);
    expect(r.out.trimEnd().endsWith("Nothing saved. Read the profile above, edit anything that is wrong, then run again with --write --out <file>.")).toBe(true);
  });

  it("tells: prints the rule list and writes it under the repo root", async () => {
    const printed = await run(["tells"]);
    expect(printed.code).toBe(0);
    expect(printed.out.length).toBeGreaterThan(0);
    const w = await run(["tells", "--write"], { repoRoot: tmp.dir });
    const target = join(tmp.dir, "skills", "write-like-me", "references", "tells.md");
    expect(w.out.trim()).toBe(target);
    expect((await readFile(target, "utf8")).trim()).toBe(printed.out.trim());
  });

  it("stats: prints numbers", async () => {
    const f = await tmp.file("s.txt", "Hey Sam! I can do Tuesday. Does that work?\n");
    const r = await run(["stats", f]);
    expect(r.code).toBe(0);
    expect(r.out).toContain("Words: 9");
  });

  it("facts: says 1 claim, not 1 claims", async () => {
    const draft = await tmp.file("one-claim.txt", "We sold 1,500 units.\n");
    const r = await run(["facts", draft]);
    expect(r.out).toContain("1 claim, 0 supported, 1 unsupported");
    expect(r.out).not.toContain("1 claims");
  });

  it("profile build: a --name with a newline is a usage error (exit 2), and nothing is printed as a profile", async () => {
    const f = await tmp.file("paste-name.txt", "Hey! Thanks so much for the intro, really appreciate it.\n\nCheers,\nJamie");
    for (const name of ["Jamie\n---\nschema: x", "Jam\u001b[2Jie", "x".repeat(61)]) {
      const r = await run(["profile", "build", "--name", name, "--paste", f, "--today", "2026-12-09"]);
      expect(r.code, JSON.stringify(name)).toBe(2);
      expect(r.err).toContain("--name must be one line");
      expect(r.out).not.toContain("----- profile -----");
    }
  });

  it("profile validate: a name with a newline or over 60 characters is invalid", async () => {
    for (const name of ["Jamie\nschema: x", "x".repeat(61), "tab\there"]) {
      const f = await tmp.file("bad-name.md", `---\n${stringify({ ...profileObject, name })}---\n`);
      const r = await run(["profile", "validate", f]);
      expect(r.code, JSON.stringify(name)).toBe(1);
      expect(r.out).toMatch(/name: (must be one line with no control characters|must be at most 60 characters)/);
    }
  });

  it("check --profile /dev/zero fails fast with exit 2 (spawned)", () => {
    const draft = join(tmp.dir, "dz.txt");
    execFileSync("sh", ["-c", `printf 'Hi.\\n' > "${draft}"`]);
    const started = Date.now();
    const r = spawnSync("node", [CLI, "check", "--profile", "/dev/zero", draft], { encoding: "utf8", timeout: 20_000 });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("not a regular file");
    expect(Date.now() - started).toBeLessThan(15_000);
  });

  it("exits quietly when the reader closes the pipe early (| head -3)", async () => {
    const big = await tmp.file("big.txt", Array.from({ length: 3000 }, (_, i) => `Line ${i} works \u2014 mostly. I hope this finds you well.`).join("\n"));
    const r = spawnSync("bash", ["-c", 'node "$0" check --format json "$1" | head -3 >/dev/null; echo "status=${PIPESTATUS[0]}" >&2', CLI, big], {
      encoding: "utf8",
      timeout: 60_000,
    });
    expect(r.stderr).toContain("status=0");
    expect(r.stderr).not.toContain("EPIPE");
    expect(r.stderr).not.toContain("Unhandled");
    const b = spawnSync("bash", ["-c", 'node "$0" tells | head -1 >/dev/null; echo "status=${PIPESTATUS[0]}" >&2', CLI], { encoding: "utf8", timeout: 60_000 });
    expect(b.stderr.trim()).toBe("status=0");
  });

  it("check: stdin over 50 MB stops reading early and exits 2 (spawned)", async () => {
    const big = join(tmp.dir, "stdin-big.bin");
    await writeFile(big, Buffer.alloc(60 * 1024 * 1024, 97));
    const r = spawnSync("bash", ["-c", 'node "$0" check - < "$1"', CLI, big], { encoding: "utf8", timeout: 60_000 });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("stdin is over 50 MB");
  });
});

const reviewed = (yes: boolean) => ({ ...profileObject, provenance: { ...profileObject.provenance, reviewed_by_person: yes } });

describe("profile approve", () => {
  it("prints the profile, then sets reviewed_by_person to true and changes nothing else", async () => {
    const text = `---\n# my own comment, kept\n${stringify(reviewed(false))}---\n\nNotes for the agent.\n`;
    const f = await tmp.file("approve.md", text);
    const r = await run(["profile", "approve", f]);
    expect(r.code).toBe(0);
    expect(r.out).toContain("----- profile -----");
    expect(r.out).toContain("reviewed_by_person: false");
    expect(r.out).toContain(`Marked ${f} as reviewed by you`);
    const after = await readFile(f, "utf8");
    expect(after).toBe(text.replace("reviewed_by_person: false", "reviewed_by_person: true"));
    expect((await run(["profile", "validate", f])).code).toBe(0);
    expect(r.err).not.toContain("register is still the placeholder");
  });

  it("refuses a profile whose register is still the placeholder, and does not touch it", async () => {
    const text = `---\n${stringify({ ...reviewed(false), register: "to fill in: describe your tone in a few words" })}---\n`;
    const f = await tmp.file("approve-placeholder.md", text);
    const r = await run(["profile", "approve", f]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("register is still the placeholder");
    expect(r.out).not.toContain("Marked");
    expect(await readFile(f, "utf8")).toBe(text);
  });

  it("leaves a sample that quotes the same line alone, and keeps CRLF line endings", async () => {
    const withSample = { ...reviewed(false), samples: [{ channel: "email", text: "Fixed it:\n  reviewed_by_person: false\nall good now" }] };
    const text = `---\n${stringify(withSample)}---\n`.replace(/\n/g, "\r\n");
    const f = await tmp.file("approve-crlf.md", text);
    expect((await run(["profile", "approve", f])).code).toBe(0);
    const after = await readFile(f, "utf8");
    const lines = (t: string) => t.split("\r\n");
    const changed = lines(after).filter((l, i) => l !== lines(text)[i]);
    expect(changed).toEqual(["  reviewed_by_person: true"]);
    expect(after).toContain("    reviewed_by_person: false");
  });

  it("re-renders a profile whose provenance is written in flow style, and checks it reads back", async () => {
    const text = `---\n${stringify({ ...profileObject, provenance: undefined }).trimEnd()}\nprovenance: { sources: [fictional], anonymised: true, reviewed_by_person: false, built: "2026-12-09" }\n---\nBody.\n`;
    const f = await tmp.file("approve-flow.md", text);
    const r = await run(["profile", "approve", f]);
    expect(r.code).toBe(0);
    const v = await run(["profile", "validate", f]);
    expect(v.code).toBe(0);
    expect(await readFile(f, "utf8")).toMatch(/reviewed_by_person: true/);
    expect(await readFile(f, "utf8")).toContain("Body.");
  });

  it("does nothing to a profile that is already approved", async () => {
    const text = `---\n${stringify(reviewed(true))}---\n`;
    const f = await tmp.file("approve-done.md", text);
    const r = await run(["profile", "approve", f]);
    expect(r.code).toBe(0);
    expect(r.out).toContain("already marked as reviewed");
    expect(await readFile(f, "utf8")).toBe(text);
  });

  it("refuses a file that is not a valid profile, and does not touch it", async () => {
    const text = `---\n${stringify({ ...reviewed(false), name: "" })}---\n`;
    const f = await tmp.file("approve-bad.md", text);
    const r = await run(["profile", "approve", f]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("name: must not be empty");
    expect(r.out).not.toContain("Marked");
    expect(await readFile(f, "utf8")).toBe(text);
    expect((await run(["profile", "approve"])).code).toBe(2);
    expect((await run(["profile", "approve", "--help"])).out).toContain("The \"I have read it\" step");
  });
});

describe("profile build: --out inside a git repository", () => {
  const samples = Array.from({ length: 3 }, (_, i) => `Hey! Thanks so much for the intro, really appreciate it. Happy to chat any time (${i}).\n\nCheers,\nSam`).join("\n---\n");
  const warning = "This file is inside a git repository and is not ignored: a later `git add .` would commit your samples. Save it under private/ or add it to .gitignore.";

  it("warns when the file would be picked up by git add, and still writes it", async () => {
    const repo = join(tmp.dir, "repo-warn");
    await mkdir(join(repo, "private"), { recursive: true });
    execFileSync("git", ["init", "-q"], { cwd: repo });
    await writeFile(join(repo, ".gitignore"), "private/\n");
    const paste = await tmp.file("paste-git.txt", samples);

    const out = join(repo, "profile.md");
    const r = await run(["profile", "build", "--name", "Sam", "--paste", paste, "--out", out, "--write", "--today", "2026-12-09"]);
    expect(r.code).toBe(0);
    expect(r.err).toContain(warning);
    expect(await readFile(out, "utf8")).toContain("schema: write-like-me/v1");

    const safe = join(repo, "private", "profile.md");
    const ok = await run(["profile", "build", "--name", "Sam", "--paste", paste, "--out", safe, "--write", "--today", "2026-12-09"]);
    expect(ok.code).toBe(0);
    expect(ok.err).not.toContain("git repository");
  });

  it("says nothing outside a git repository", async () => {
    const paste = await tmp.file("paste-nogit.txt", samples);
    const r = await run(["profile", "build", "--name", "Sam", "--paste", paste, "--out", join(tmp.dir, "no-git-profile.md"), "--today", "2026-12-09"]);
    expect(r.code).toBe(0);
    expect(r.err).not.toContain("git repository");
  });
});

