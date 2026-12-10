// score, completeness and staleness: a run file must be complete, must match every input it measured, and its stored
// numbers must match numbers recomputed from its outputs and verdicts.
import { appendFileSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { completenessProblems, computeFlags } from "../../src/evals/analyse.ts";
import { freshProblems } from "../../src/evals/fresh.ts";
import { type RunFile, readRunFile } from "../../src/evals/runfile.ts";
import { paths } from "../../src/evals/work.ts";
import { FIXTURE_TASK_IDS, cli, copyRepo, fullRun, readJudgeManifest, writeAnswers, writeVerdicts } from "./helpers.ts";

vi.mock("../../src/tells/check.ts", () => import("./fakes/tells.ts"));
vi.mock("../../src/facts/check.ts", () => import("./fakes/facts.ts"));
vi.mock("../../src/profile/load.ts", () => import("./fakes/profile.ts"));

const base = await fullRun();
const baseRun = readRunFile(base.runFile);
const clone = (): RunFile => JSON.parse(JSON.stringify(baseRun)) as RunFile;

describe("score", () => {
  it("writes a complete run file with hashes of every input and computed results", () => {
    const r = baseRun;
    expect(r.meta).toMatchObject({ generatorModel: "claude-test-gen", judgeModel: "claude-test-judge", seed: 7, runs: 3, split: "dev", tasksDir: "evals/tasks/dev", date: "2026-12-09" });
    expect(r.tasks.map((t) => t.id)).toEqual(FIXTURE_TASK_IDS);
    expect(r.outputs).toHaveLength(36);
    expect(r.voice).toHaveLength(18);
    expect(r.faith).toHaveLength(18);
    expect(Object.keys(r.hashes.profiles).sort()).toEqual(["alex-example", "dana-sample"]);
    expect(Object.keys(r.hashes.judgeSamples).sort()).toEqual(["alex-example", "dana-sample"]);
    expect(Object.keys(r.hashes.tasks).sort()).toEqual(FIXTURE_TASK_IDS);
    expect(r.results.judged.style.overall).toMatchObject({ wins: 18, losses: 0, ties: 0, winRate: 1, tasks: 6 });
    expect(r.results.judged.ai.overall).toMatchObject({ wins: 18, losses: 0, winRate: 1 });
    expect(r.results.judged.style.overall.bootstrap).toEqual([1, 1]);
    expect(Object.keys(r.results.judged.style.perPersona)).toEqual(["alex-example", "dana-sample"]);
    expect(Object.keys(r.results.judged.style.perChannel)).toEqual(["dm", "email", "linkedin-dm"]);
    expect(r.results.deterministic.overall.plain?.genericMean.error).toBe(1);
    expect(r.results.deterministic.overall.skill.genericMean.error).toBe(0);
    expect(r.results.faith).toMatchObject({ plain: { drafts: 18, invented: 0 }, skill: { drafts: 18, invented: 0 }, hardFails: [] });
    expect(r.flags.identicalOutputs).toEqual([]);
  });

  it("report prints the tables and --fresh passes on an untouched repository", async () => {
    const r = await cli(["report", "--run", base.runFile, "--fresh", "--root", base.root]);
    expect(r.err).toBe("");
    expect(r.code).toBe(0);
    for (const s of ["JUDGED", "win rate (ties excluded)", "95% interval (task bootstrap)", "By persona", "By channel", "Per task", "FAITHFULNESS", "DETERMINISTIC", "FLAGS", "Fresh: every hash matches"]) expect(r.out).toContain(s);
  });

  it("unblinds correctly: a judge that always answers A gives wins exactly where the skill draft was A", async () => {
    const run = await fullRun({ runs: 2, judges: { voice: (_p, packet) => ({ packet, style: "A", style_reason: "x.", ai: "A", ai_reason: "y." }) } });
    const r = readRunFile(run.runFile);
    const skillA = r.voice.filter((v) => v.skillIs === "A").length;
    expect(r.results.judged.style.overall).toMatchObject({ wins: skillA, losses: 12 - skillA });
    expect(r.results.judged.ai.overall).toMatchObject({ wins: 12 - skillA, losses: skillA });
    expect(skillA).toBe(6);
  });

  it("counts invented drafts per condition as hard fails and flags quotes that are not in the draft", async () => {
    const run = await fullRun({
      runs: 1,
      judges: {
        faith: (p, packet) => {
          const plainSide = p.skillIs === "A" ? "b" : "a";
          return { packet, unsupported_a: [], invented_a: false, unsupported_b: [], invented_b: false, [`unsupported_${plainSide}`]: ["I hope this finds you well", "we met in Leeds"], [`invented_${plainSide}`]: true };
        },
      },
    });
    const r = readRunFile(run.runFile);
    expect(r.results.faith.plain).toEqual({ drafts: 6, invented: 6 });
    expect(r.results.faith.skill).toEqual({ drafts: 6, invented: 0 });
    expect(r.results.faith.hardFails.every((h) => h.condition === "plain")).toBe(true);
    expect(r.flags.quotesNotFound.map((q) => q.quote)).toEqual(Array(6).fill("we met in Leeds"));
  });

  it("flags identical outputs across runs of the same task and condition", async () => {
    const run = await fullRun({ runs: 3, answer: ({ run, condition }) => (condition === "skill" ? "Same text every time. thursday" : `Plain ${run}.`) });
    const r = readRunFile(run.runFile);
    expect(r.flags.identicalOutputs).toHaveLength(6);
    expect(r.flags.identicalOutputs[0]).toMatchObject({ condition: "skill", runs: [1, 2, 3] });
    const rep = await cli(["report", "--run", run.runFile, "--root", run.root]);
    expect(rep.out).toContain("Identical outputs across runs of one task and condition (not independent samples): 6");
  });

  it("fails on a missing verdict, a duplicate verdict line and a verdict file with prose", async () => {
    const root = copyRepo();
    const work = join(root, "w");
    expect((await cli(["prepare", "--split", "dev", "--runs", "1", "--seed", "3", "--out", work, "--root", root])).code).toBe(0);
    writeAnswers(work);
    expect((await cli(["judge-prepare", "--work", work, "--root", root])).code).toBe(0);
    writeVerdicts(work);
    const g = readJudgeManifest(work).groups[0];
    if (!g) throw new Error("no group");
    const file = join(paths(work).verdicts, `${g.id}.jsonl`);
    const original = readFileSync(file, "utf8");
    const score = () => cli(["score", "--work", work, "--out", join(root, "r.json"), "--generator-model", "g", "--judge-model", "j", "--root", root]);

    writeFileSync(file, original.split("\n").slice(1).join("\n"));
    let r = await score();
    expect(r.code).toBe(2);
    expect(r.err).toContain("missing verdicts for 1");

    writeFileSync(file, `${original}${original.split("\n")[0]}\n`);
    r = await score();
    expect(r.code).toBe(2);
    expect(r.err).toContain("duplicate verdict");

    writeFileSync(file, `Sure! Here are the verdicts.\n${original}`);
    r = await score();
    expect(r.code).toBe(2);
    expect(r.err).toContain("not a JSON object");

    writeFileSync(file, original);
    r = await score();
    expect(r.code, r.err).toBe(0);
  });

  it("refuses when a task was relabelled to another persona after prepare", async () => {
    const root = copyRepo();
    const work = join(root, "w");
    expect((await cli(["prepare", "--split", "dev", "--runs", "1", "--seed", "3", "--out", work, "--root", root])).code).toBe(0);
    writeAnswers(work);
    expect((await cli(["judge-prepare", "--work", work, "--root", root])).code).toBe(0);
    writeVerdicts(work);
    const f = join(root, "evals", "tasks", "dev", "dev-dana-update.yml");
    writeFileSync(f, readFileSync(f, "utf8").replace("persona: dana-sample", "persona: alex-example"));
    const r = await cli(["score", "--work", work, "--out", join(root, "r.json"), "--generator-model", "g", "--judge-model", "j", "--root", root]);
    expect(r.code).toBe(1);
    expect(r.err).toContain("task dev-dana-update changed since prepare");
  });

  it("refuses when a task was added to the split after prepare (the run would cover a subset)", async () => {
    const root = copyRepo();
    const work = join(root, "w");
    expect((await cli(["prepare", "--split", "dev", "--runs", "1", "--seed", "3", "--out", work, "--root", root])).code).toBe(0);
    writeAnswers(work);
    const src = readFileSync(join(root, "evals", "tasks", "dev", "dev-dana-update.yml"), "utf8");
    writeFileSync(join(root, "evals", "tasks", "dev", "dev-dana-new.yml"), src.replace("dev-dana-update", "dev-dana-new"));
    const r = await cli(["judge-prepare", "--work", work, "--root", root]);
    expect(r.code).toBe(1);
    expect(r.err).toContain("task dev-dana-new is new since prepare");
  });
});

describe("completeness of a run file", () => {
  const current = baseRun.tasks.map((t) => ({ id: t.id, persona: t.persona, channel: t.channel }));
  it("a complete run has no problems", () => {
    expect(completenessProblems(baseRun, current)).toEqual([]);
  });
  it("missing output, duplicate output, missing and duplicate verdicts", () => {
    const r = clone();
    const dropped = r.outputs.shift();
    r.outputs.push({ ...(r.outputs[0] as RunFile["outputs"][number]) });
    r.voice.push({ ...(r.voice[0] as RunFile["voice"][number]) });
    r.faith.pop();
    const p = completenessProblems(r, current);
    expect(p).toContain(`missing output: ${dropped?.task} run ${dropped?.run} ${dropped?.condition}`);
    expect(p.some((x) => x.startsWith("duplicate output:"))).toBe(true);
    expect(p.some((x) => x.startsWith("duplicate voice verdict:"))).toBe(true);
    expect(p.some((x) => x.startsWith("missing faith verdict:"))).toBe(true);
  });
  it("a task relabelled to another persona, and a run covering a subset of the current tasks", () => {
    const r = clone();
    const t = r.tasks.find((x) => x.id === "dev-dana-update");
    if (t) t.persona = "alex-example";
    expect(completenessProblems(r, current)).toContain("task dev-dana-update was measured as persona alex-example but is now dana-sample: relabelled, re-run needed");
    const subset = clone();
    subset.tasks = subset.tasks.filter((x) => x.id !== "dev-alex-intro");
    subset.outputs = subset.outputs.filter((x) => x.task !== "dev-alex-intro");
    subset.voice = subset.voice.filter((x) => x.task !== "dev-alex-intro");
    subset.faith = subset.faith.filter((x) => x.task !== "dev-alex-intro");
    expect(completenessProblems(subset, current)).toEqual(["the run does not cover current task dev-alex-intro of its split: re-run needed"]);
  });
  it("identical outputs across runs are flagged, not failed", () => {
    const r = clone();
    const [a, b] = r.outputs.filter((o) => o.task === "dev-alex-reply" && o.condition === "plain");
    if (!a || !b) throw new Error("fixture");
    b.text = `  ${a.text.replace(/ /g, "\n")} `;
    expect(computeFlags(r).identicalOutputs).toEqual([{ task: "dev-alex-reply", condition: "plain", runs: [a.run, b.run] }]);
  });
});

describe("staleness: report --fresh fails with re-run needed for every hashed input", () => {
  const cases: Array<[string, (root: string) => void, RegExp]> = [
    ["the skill (a reference file)", (root) => appendFileSync(join(root, "skills", "write-like-me", "references", "tells.md"), "\nNew rule.\n"), /skill folder sha256/],
    ["the skill (a new file)", (root) => writeFileSync(join(root, "skills", "write-like-me", "references", "new.md"), "x"), /skill folder sha256/],
    ["a voice profile", (root) => appendFileSync(join(root, "voice", "dana-sample.md"), "\nMore notes.\n"), /voice profile for dana-sample/],
    ["a fact sheet", (root) => appendFileSync(join(root, "evals", "personas", "alex-example", "facts.md"), "- Likes tea.\n"), /fact sheet for alex-example/],
    ["the judge samples", (root) => appendFileSync(join(root, "evals", "personas", "alex-example", "judge-samples.md"), "---\nnew sample\n"), /judge samples for alex-example/],
    ["a task", (root) => appendFileSync(join(root, "evals", "tasks", "dev", "dev-alex-intro.yml"), "# edited\n"), /task dev-alex-intro was/],
    ["a deleted task", (root) => rmSync(join(root, "evals", "tasks", "dev", "dev-alex-intro.yml")), /dev-alex-intro is no longer in the split/],
    [
      "a new task in the split",
      (root) => writeFileSync(join(root, "evals", "tasks", "dev", "dev-alex-new.yml"), readFileSync(join(root, "evals", "tasks", "dev", "dev-alex-intro.yml"), "utf8").replace("dev-alex-intro", "dev-alex-new")),
      /does not cover current task dev-alex-new/,
    ],
  ];
  for (const [name, edit, want] of cases) {
    it(name, async () => {
      const run = await fullRun({ runs: 1 });
      edit(run.root);
      const r = await cli(["report", "--run", run.runFile, "--fresh", "--root", run.root]);
      expect(r.code).toBe(1);
      expect(r.err).toMatch(want);
      expect(r.err).toContain("re-run needed");
    });
  }

  it("a missing hash in the run file fails, never passes", () => {
    const r = clone();
    delete r.hashes.judgeSamples["alex-example"];
    expect(freshProblems(base.root, r).join("\n")).toContain("judge samples for alex-example: the run file records no hash");
  });

  it("stored deterministic metrics that differ from recomputed ones fail", async () => {
    const r = clone();
    const o = r.outputs[0];
    if (!o) throw new Error("fixture");
    o.metrics.generic.error = 0;
    o.metrics.words += 1;
    const file = join(base.root, "tampered-metrics.json");
    writeFileSync(file, JSON.stringify(r));
    const rep = await cli(["report", "--run", file, "--fresh", "--root", base.root]);
    expect(rep.code).toBe(1);
    expect(rep.err).toContain("stored metrics differ from recomputed ones");
  });

  it("an edited output whose metrics were not updated fails", () => {
    const r = clone();
    const o = r.outputs.find((x) => x.condition === "plain");
    if (!o) throw new Error("fixture");
    o.text = o.text.replace("I hope this finds you well. ", "");
    expect(freshProblems(base.root, r).some((p) => p.includes("stored metrics differ"))).toBe(true);
  });

  it("stored results or flags that differ from results recomputed from the verdicts fail", () => {
    const r = clone();
    r.results.judged.style.overall.wins = 99;
    expect(freshProblems(base.root, r).some((p) => p.startsWith("stored results differ"))).toBe(true);
    const f = clone();
    f.flags.leaks = [];
    f.voice[0] = { ...(f.voice[0] as RunFile["voice"][number]), style: "tie" };
    expect(freshProblems(base.root, f).some((p) => p.startsWith("stored results differ"))).toBe(true);
  });

  it("report without --fresh still prints recomputed judged numbers and exits 0 on a stale repo", async () => {
    const run = await fullRun({ runs: 1 });
    appendFileSync(join(run.root, "voice", "alex-example.md"), "\nx\n");
    const r = await cli(["report", "--run", run.runFile, "--root", run.root]);
    expect(r.code).toBe(0);
    expect(r.out).toContain("JUDGED");
  });
});
