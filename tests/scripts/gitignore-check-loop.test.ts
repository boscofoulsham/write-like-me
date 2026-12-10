// The skill's check loop, run from a clone, writes drafts, requests, threads and trusted sources (facts, memory) to
// the repo root: real messages and details that a `git add .` must not pick up. The personal-data workflow scans tag
// pushes as well as branch pushes, since a tag is public too.
import { spawnSync } from "node:child_process";
import { copyFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { makeRepo } from "./helpers.ts";
import type { Repo } from "./helpers.ts";

const GITIGNORE = fileURLToPath(new URL("../../.gitignore", import.meta.url));
const WORKFLOW = fileURLToPath(new URL("../../.github/workflows/personal-data.yml", import.meta.url));

let repo: Repo;
beforeEach(async () => {
  repo = await makeRepo();
  copyFileSync(GITIGNORE, join(repo.dir, ".gitignore"));
});
afterEach(() => repo.cleanup());

function ignored(paths: string[]): string[] {
  const r = spawnSync("git", ["check-ignore", "--no-index", "--", ...paths], { cwd: repo.dir, encoding: "utf8" });
  return r.stdout.split("\n").filter((l) => l !== "");
}

describe(".gitignore and the check loop's files", () => {
  const LOOP = ["draft.txt", "request.txt", "thread.txt", "facts.txt", "facts-2.txt", "facts_crm.txt", "memory.txt", "memory-notes.txt"];

  it("ignores the drafts, requests, threads, facts and memory files the check loop writes at the root", () => {
    expect(ignored(LOOP).sort()).toEqual([...LOOP].sort());
  });

  it("does not ignore files of those names below the root, such as test fixtures", () => {
    const nested = ["fixtures/facts.txt", "tests/facts/memory.txt", "docs/facts-notes.txt"];
    expect(ignored(nested)).toEqual([]);
  });
});

describe("personal-data workflow", () => {
  it("runs on pushes to every branch and every tag, and on pull requests", () => {
    const wf = parse(readFileSync(WORKFLOW, "utf8")) as { on: { push: { branches: string[]; tags: string[] }; pull_request: unknown } };
    expect(wf.on.push.branches).toEqual(["**"]);
    expect(wf.on.push.tags).toEqual(["**"]);
    expect("pull_request" in wf.on).toBe(true);
  });
});
