// The claims gate: claims pass only on a fresh, complete run with enough tasks, and fail otherwise.
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { ClaimsFileSchema, readClaims } from "../../src/evals/claims.ts";
import { judgeClaims, judgeRunsFresh } from "../../src/evals/suite.ts";
import { cli, fullRun, tmp } from "./helpers.ts";

vi.mock("../../src/tells/check.ts", () => import("./fakes/tells.ts"));
vi.mock("../../src/facts/check.ts", () => import("./fakes/facts.ts"));
vi.mock("../../src/profile/load.ts", () => import("./fakes/profile.ts"));

function claimsFile(root: string, claims: Array<Record<string, string>>): string {
  const path = join(root, "evals", "claims.yml");
  mkdirSync(join(root, "evals"), { recursive: true });
  const body = claims.map((c) => `  - ${Object.entries(c).map(([k, v], i) => `${i === 0 ? "" : "    "}${k}: ${v}`).join("\n")}`).join("\n");
  writeFileSync(path, `version: 1\nclaims:\n${body}\n`);
  return path;
}

const gate = (root: string) => cli(["gate", "--claims", "evals/claims.yml", "--root", root]);

describe("gate", () => {
  it("passes uplift, no-harm and zero-hard-fails on a fresh run where the skill always wins", async () => {
    const run = await fullRun({ runs: 2 });
    const rf = relative(run.root, run.runFile);
    claimsFile(run.root, [
      { id: "style-uplift", run: rf, question: "style", level: "uplift" },
      { id: "ai-uplift", run: rf, question: "ai", level: "uplift" },
      { id: "style-no-harm", run: rf, question: "style", level: "no-harm" },
      { id: "faith-zero", run: rf, question: "faith", level: "zero-hard-fails" },
      { id: "det-uplift", run: rf, question: "deterministic", level: "uplift" },
    ]);
    const r = await gate(run.root);
    expect(r.err).toBe("");
    expect(r.code).toBe(0);
    expect(r.out.match(/^RESULT: PASS /gm)).toHaveLength(5);
    expect(judgeClaims(run.root).at(-1)).toBe("RESULT: PASS (all 5 claim(s) hold)");
    expect(judgeRunsFresh(run.root).at(-1)).toBe("RESULT: PASS (every claimed run file is fresh)");
  });

  it("fails uplift when the judge prefers plain, and no-harm when the win rate is under 0.4", async () => {
    const run = await fullRun({ runs: 2, judges: { voice: (p, packet) => ({ packet, style: p.skillIs === "A" ? "B" : "A", style_reason: "x.", ai: "tie", ai_reason: "y." }) } });
    const rf = relative(run.root, run.runFile);
    claimsFile(run.root, [
      { id: "style-uplift", run: rf, question: "style", level: "uplift" },
      { id: "style-no-harm", run: rf, question: "style", level: "no-harm" },
      { id: "ai-no-harm", run: rf, question: "ai", level: "no-harm" },
    ]);
    const r = await gate(run.root);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/RESULT: FAIL style-uplift .*bootstrap lower bound 0\.000 is not > 0\.5/);
    expect(r.out).toMatch(/RESULT: FAIL style-no-harm .*win rate 0\.000 is not >= 0\.4/);
    expect(r.out).toMatch(/RESULT: FAIL ai-no-harm .*win rate n\/a/);
    expect(r.out).toContain("0 of 3 claim(s) hold.");
  });

  it("fails zero-hard-fails when a skill draft invents a fact", async () => {
    const run = await fullRun({
      runs: 1,
      judges: { faith: (p, packet) => ({ packet, unsupported_a: p.skillIs === "A" ? ["x"] : [], invented_a: p.skillIs === "A", unsupported_b: [], invented_b: false }) },
    });
    claimsFile(run.root, [
      { id: "faith-zero", run: relative(run.root, run.runFile), question: "faith", level: "zero-hard-fails" },
      { id: "faith-no-harm", run: relative(run.root, run.runFile), question: "faith", level: "no-harm" },
    ]);
    const r = await gate(run.root);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/RESULT: FAIL faith-zero .*3 skill draft\(s\) judged to invent a fact/);
    expect(r.out).toMatch(/RESULT: FAIL faith-no-harm .*skill 3 > plain 0/);
  });

  it("faith uplift: passes when the baseline invents on every task and the skill never does, fails when no draft invents", async () => {
    // Every plain draft invents something, no skill draft does: the drop is 1 on every task, so the interval is 1 to 1.
    const run = await fullRun({
      runs: 2,
      judges: { faith: (p, packet) => ({ packet, unsupported_a: p.skillIs === "A" ? [] : ["x"], invented_a: p.skillIs !== "A", unsupported_b: p.skillIs === "B" ? [] : ["x"], invented_b: p.skillIs !== "B" }) },
    });
    claimsFile(run.root, [{ id: "faith-up", run: relative(run.root, run.runFile), question: "faith", level: "uplift" }]);
    let r = await gate(run.root);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/RESULT: PASS faith-up .*bootstrap lower bound of the drop 1\.000 > 0/);
    expect(r.out).toContain("drop in the share of inventing drafts (plain minus skill): 1.000; 95% interval 1.000 to 1.000");
    // No draft invents anything: the drop is 0 everywhere, and 0 is not above 0.
    const none = await fullRun({ runs: 2 });
    claimsFile(none.root, [{ id: "faith-up", run: relative(none.root, none.runFile), question: "faith", level: "uplift" }]);
    r = await gate(none.root);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/RESULT: FAIL faith-up .*bootstrap lower bound of the drop 0\.000 is not > 0/);
  });

  it("reports too few tasks for a persona with fewer than 5 tasks, as a fail", async () => {
    const run = await fullRun({ runs: 1 });
    claimsFile(run.root, [{ id: "bosco-style", run: relative(run.root, run.runFile), question: "style", level: "uplift", persona: "alex-example" }]);
    const r = await gate(run.root);
    expect(r.code).toBe(1);
    expect(r.out).toContain("too few tasks: 3 for persona alex-example, at least 5 needed");
  });

  it("fails every claim on a stale run file (re-run needed), and on a missing run file", async () => {
    const run = await fullRun({ runs: 1 });
    claimsFile(run.root, [
      { id: "style-uplift", run: relative(run.root, run.runFile), question: "style", level: "uplift" },
      { id: "missing", run: "evals/runs/nope.json", question: "style", level: "uplift" },
    ]);
    appendFileSync(join(run.root, "skills", "write-like-me", "SKILL.md"), "\nedit\n");
    const r = await gate(run.root);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/RESULT: FAIL style-uplift .*re-run needed/);
    expect(r.out).toMatch(/RESULT: FAIL missing .*run file not found/);
    expect(judgeRunsFresh(run.root).at(-1)).toBe("RESULT: FAIL (2 run file(s) not fresh: re-run needed)");
  });

  it("with no claims: the gate says nothing was checked; the suite passes only while the flag file exists", async () => {
    const root = tmp();
    mkdirSync(join(root, "evals"));
    writeFileSync(join(root, "evals", "claims.yml"), "version: 1\nclaims: []\n");
    const r = await gate(root);
    expect(r.code).toBe(0);
    expect(r.out).toContain("NO CLAIMS");
    expect(judgeClaims(root).at(-1)).toBe("RESULT: FAIL (evals/claims.yml lists no claims and evals/.no-claims-yet is gone: add claims)");
    writeFileSync(join(root, "evals", ".no-claims-yet"), "");
    expect(judgeClaims(root).at(-1)).toBe("RESULT: PASS (no claims yet)");
    expect(judgeRunsFresh(root).at(-1)).toBe("RESULT: PASS (no claims yet)");
  });

  it("the claims schema rejects a level that does not apply, unknown keys and duplicate ids", () => {
    expect(ClaimsFileSchema.safeParse({ version: 1, claims: [{ id: "a", run: "r.json", question: "style", level: "zero-hard-fails" }] }).success).toBe(false);
    expect(ClaimsFileSchema.safeParse({ version: 1, claims: [{ id: "a", run: "r.json", question: "deterministic", level: "zero-hard-fails" }] }).success).toBe(false);
    expect(ClaimsFileSchema.safeParse({ version: 1, claims: [{ id: "a", run: "r.json", question: "faith", level: "uplift" }] }).success).toBe(true);
    expect(ClaimsFileSchema.safeParse({ version: 1, claims: [{ id: "a", run: "r.json", question: "ai", level: "uplift", extra: 1 }] }).success).toBe(false);
    expect(ClaimsFileSchema.safeParse({ version: 1, claims: [{ id: "a", run: "r.json", question: "ai", level: "uplift" }, { id: "a", run: "r.json", question: "style", level: "uplift" }] }).success).toBe(false);
    expect(ClaimsFileSchema.safeParse({ version: 1, claims: [{ id: "a", run: "r.json", question: "ai", level: "uplift", persona: "nobody" }] }).success).toBe(false);
  });

  it("the committed evals/claims.yml parses, makes claims, and no longer has the no-claims flag", () => {
    const repo = join(import.meta.dirname, "..", "..");
    const claims = readClaims(join(repo, "evals", "claims.yml"));
    expect(claims.length).toBeGreaterThan(0);
    expect(existsSync(join(repo, "evals", ".no-claims-yet"))).toBe(false);
  });
});
