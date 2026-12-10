// The faith uplift level: the drop in the share of drafts that invent something, with a task-clustered interval, and
// the audit overlay that changes which drafts count.
import { describe, expect, it, vi } from "vitest";
import { computeResults } from "../../src/evals/analyse.ts";
import { faithDrop } from "../../src/evals/claims.ts";
import { readRunFile } from "../../src/evals/runfile.ts";
import { faithDifferenceBootstrap } from "../../src/evals/stats.ts";
import { fullRun } from "./helpers.ts";

vi.mock("../../src/tells/check.ts", () => import("./fakes/tells.ts"));
vi.mock("../../src/facts/check.ts", () => import("./fakes/facts.ts"));
vi.mock("../../src/profile/load.ts", () => import("./fakes/profile.ts"));

describe("faithDifferenceBootstrap", () => {
  it("is null with no tasks, and seeded", () => {
    expect(faithDifferenceBootstrap([], 1)).toBeNull();
    const tasks = [
      { baseline: 3, skill: 0, drafts: 3 },
      { baseline: 1, skill: 1, drafts: 3 },
      { baseline: 2, skill: 0, drafts: 3 },
      { baseline: 0, skill: 0, drafts: 3 },
    ];
    expect(faithDifferenceBootstrap(tasks, 7)).toEqual(faithDifferenceBootstrap(tasks, 7));
  });

  it("brackets the observed drop and is not degenerate when tasks differ", () => {
    const tasks = [
      { baseline: 3, skill: 0, drafts: 3 },
      { baseline: 1, skill: 1, drafts: 3 },
      { baseline: 2, skill: 0, drafts: 3 },
      { baseline: 0, skill: 0, drafts: 3 },
      { baseline: 2, skill: 1, drafts: 3 },
    ];
    // Observed drop: (8 - 2) / 15 = 0.4.
    const ci = faithDifferenceBootstrap(tasks, 3);
    expect(ci).not.toBeNull();
    const [lo, hi] = ci as [number, number];
    expect(lo).toBeLessThan(0.4);
    expect(hi).toBeGreaterThan(0.4);
    expect(lo).toBeGreaterThan(0);
    expect(hi).toBeLessThanOrEqual(1);
  });

  it("can go below 0 when the skill invents more", () => {
    const ci = faithDifferenceBootstrap([{ baseline: 0, skill: 2, drafts: 2 }, { baseline: 1, skill: 0, drafts: 2 }], 5) as [number, number];
    expect(ci[0]).toBeLessThan(0);
  });
});

describe("faithDrop with an audit", () => {
  it("removes overturned hard fails and adds missed ones", async () => {
    // Every plain draft is judged to invent; no skill draft is.
    const run = await fullRun({
      runs: 1,
      judges: { faith: (p, packet) => ({ packet, unsupported_a: p.skillIs === "A" ? [] : ["x"], invented_a: p.skillIs !== "A", unsupported_b: p.skillIs === "B" ? [] : ["x"], invented_b: p.skillIs !== "B" }) },
    });
    const file = readRunFile(run.runFile);
    const r = computeResults(file);
    const tasks = file.tasks.map((t) => t.id);
    expect(faithDrop(file, r, "plain").drop).toBe(1);
    const [first, second] = tasks as [string, string];
    const audit = {
      version: 1 as const,
      run_sha256: "0".repeat(64),
      entries: [
        { task: first, run: 1, condition: "plain" as const, verdict: "overturned" as const, reason: "backed." },
        { task: second, run: 1, condition: "skill" as const, verdict: "missed" as const, reason: "an unmade promise." },
      ],
      sampled: [],
    };
    // Plain: all but one invent; skill: one invents. Drop = (n - 1 - 1) / n.
    const n = tasks.length;
    expect(faithDrop(file, r, "plain", audit).drop).toBeCloseTo((n - 2) / n, 10);
  });
});
