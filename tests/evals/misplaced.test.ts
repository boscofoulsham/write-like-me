// A generator that writes an answer into the wrong packet file would have that answer judged against the wrong request.
// score refuses such a run; this checks the detector on its own.
import { describe, expect, it } from "vitest";
import { misplacedAnswers } from "../../src/evals/score.ts";
import type { LoadedTask } from "../../src/evals/tasks.ts";

const task = (id: string, patterns: string[]): LoadedTask =>
  ({ task: { id, checks: patterns.map((pattern) => ({ type: "mentions", pattern })) } }) as unknown as LoadedTask;

const tasks = [task("thank-ruth", ["thank", "Kofi"]), task("memory-post", ["memory", "GitHub", "212"]), task("no-checks", [])];

describe("misplacedAnswers", () => {
  it("flags an answer that fits another task's checks and not its own", () => {
    const out = misplacedAnswers([{ task: "memory-post", run: 2, condition: "plain", text: "Hi Ruth! Thank you for introducing me to Kofi." }], tasks);
    expect(out).toEqual(["memory-post run 2 plain: the answer reads as if written for thank-ruth. Regenerate that packet."]);
  });

  it("passes an answer that misses a fact of its own task but fits no other", () => {
    expect(misplacedAnswers([{ task: "thank-ruth", run: 1, condition: "skill", text: "Hi Ruth, thanks so much!" }], tasks)).toEqual([]);
  });

  it("passes an answer that fits its own task", () => {
    expect(misplacedAnswers([{ task: "memory-post", run: 1, condition: "skill", text: "My memory server is on GitHub: 212 tests." }], tasks)).toEqual([]);
  });

  it("never matches a task with fewer than two mentions checks", () => {
    expect(misplacedAnswers([{ task: "thank-ruth", run: 1, condition: "skill", text: "Something unrelated." }], tasks)).toEqual([]);
  });
});
