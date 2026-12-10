// The real .gitignore keeps raw exports, personal profiles and built packages out of a `git add .`.
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeRepo } from "./helpers.ts";
import type { Repo } from "./helpers.ts";

const GITIGNORE = fileURLToPath(new URL("../../.gitignore", import.meta.url));

let repo: Repo;
beforeEach(async () => {
  repo = await makeRepo();
  copyFileSync(GITIGNORE, join(repo.dir, ".gitignore"));
});
afterEach(() => repo.cleanup());

/** Paths git check-ignore reports as ignored (it exits 1 when none are). */
function ignored(paths: string[]): string[] {
  const r = spawnSync("git", ["check-ignore", "--no-index", "--", ...paths], { cwd: repo.dir, encoding: "utf8" });
  return r.stdout.split("\n").filter((l) => l !== "");
}

const PRIVATE = [
  "takeout.mbox",
  "exports/Sent Mail.mbox",
  "sent.json",
  "sent-mail-2026.json",
  "exports/gmail.json",
  "gmail-sent.json",
  "messages.csv",
  "linkedin/messages.csv",
  "Shares.csv",
  "linkedin/Shares.csv",
  "skills/write-like-me/profile.md",
  "write-like-me.skill",
  "out/jamie.skill",
  "dist/write-like-me.skill",
  "private/anything.txt",
  "private/nested/mail.eml",
  // Second review: other export names that a `git add .` used to pick up.
  "Basic_LinkedInDataExport_12-09-2026.zip",
  "downloads/Complete_LinkedInDataExport_12-09-2026.zip",
  "takeout-20261209T101500Z-001.zip",
  "reply.eml",
  "exports/Re- Thursday.eml",
  "Messages.csv",
  "linkedin/Connections.csv",
  "outlook-mail.json",
  "my-email-export.json",
  "inbox.json",
  "inbox-2026.json",
  "export.json",
  "export-12-09.json",
];

const PUBLIC = [
  "skills/write-like-me/SKILL.md",
  "skills/write-like-me/references/tells.md",
  "voice/jamie.md",
  "src/cli.ts",
  "fixtures/onboarding/gmail-sent.json",
  "fixtures/onboarding/takeout-sent.mbox",
  "fixtures/onboarding/linkedin/messages.csv",
  "fixtures/onboarding/linkedin/Shares.csv",
  "fixtures/onboarding/linkedin-namesake/messages.csv",
  "package.json",
  "tsconfig.json",
  "evals/runs/test-profile-2026-12-10.json",
];

describe(".gitignore", () => {
  it("ignores raw exports, a personal profile in the skill folder, built packages and private/", () => {
    expect(ignored(PRIVATE).sort()).toEqual([...PRIVATE].sort());
  });

  it("does not ignore the skill, the shipped profiles, the source or the synthetic fixtures", () => {
    expect(ignored(PUBLIC)).toEqual([]);
  });

  it("keeps them out of git add .", async () => {
    const files: Record<string, string> = {};
    for (const p of [...PRIVATE, ...PUBLIC]) files[p] = "x\n";
    await repo.add(files, { track: false });
    execFileSync("git", ["add", "."], { cwd: repo.dir });
    const staged = execFileSync("git", ["diff", "--cached", "--name-only", "-z"], { cwd: repo.dir, encoding: "utf8" })
      .split("\0")
      .filter((l) => l !== "");
    for (const p of PRIVATE) expect(staged, p).not.toContain(p);
    for (const p of PUBLIC) expect(staged, p).toContain(p);
  });
});

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const IN_GIT = spawnSync("git", ["rev-parse", "--is-inside-work-tree"], { cwd: ROOT, encoding: "utf8" }).stdout.trim() === "true";

describe(".gitignore in this repo", () => {
  it.skipIf(!IN_GIT)("still tracks every synthetic fixture and ignores no tracked file", () => {
    const root = ROOT;
    const r = spawnSync("git", ["ls-files", "-ci", "--exclude-standard"], { cwd: root, encoding: "utf8" });
    expect(r.status).toBe(0);
    expect(r.stdout.split("\n").filter((l) => l !== "")).toEqual([]);
  });
});
