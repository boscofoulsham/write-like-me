// The CLI's strict flags and exit codes, and the markscheme suite: its checks and its spoof-proof verdict line.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { parse as parseYaml } from "yaml";
import { caseHash, judgeCorpusFalsePositives, judgeProfiles, judgeReadmeNumbers, judgeTasks, judgeTellFixtures, renderVerdict } from "../../src/evals/suite.ts";
import { cli, copyRepo, fullRun, tmp } from "./helpers.ts";

vi.mock("../../src/tells/check.ts", () => import("./fakes/tells.ts"));
vi.mock("../../src/facts/check.ts", () => import("./fakes/facts.ts"));
vi.mock("../../src/profile/load.ts", () => import("./fakes/profile.ts"));

const repo = join(import.meta.dirname, "..", "..");

describe("CLI flags", () => {
  const cases: Array<[string, string[], RegExp]> = [
    ["no command", [], /usage: write-like-me evals/],
    ["an unknown command", ["frobnicate"], /unknown evals command/],
    ["an unknown flag", ["prepare", "--split", "dev", "--seed", "1", "--out", "x", "--bogus"], /Unknown option '--bogus'/],
    ["a positional argument", ["report", "--run", "x.json", "extra"], /positional/i],
    ["a missing required flag", ["prepare", "--split", "dev", "--out", "x"], /--seed is required/],
    ["a bad split", ["prepare", "--split", "prod", "--seed", "1", "--out", "x"], /--split must be dev or test/],
    ["a bad seed", ["prepare", "--split", "dev", "--seed", "1.5", "--out", "x"], /--seed must be a non-negative integer/],
    ["zero runs", ["prepare", "--split", "dev", "--seed", "1", "--runs", "0", "--out", "x"], /--runs must be at least 1/],
    ["a flag without a value", ["report", "--run"], /argument missing|requires|--run/],
    ["a bad date", ["score", "--work", "w", "--out", "o", "--generator-model", "g", "--judge-model", "j", "--date", "9 Dec"], /--date must be YYYY-MM-DD/],
    ["score without models", ["score", "--work", "w", "--out", "o"], /--generator-model is required/],
  ];
  for (const [name, argv, want] of cases) {
    it(`exits 2 on ${name}`, async () => {
      const r = await cli(argv);
      expect(r.code).toBe(2);
      expect(`${r.out}${r.err}`).toMatch(want);
    });
  }
  it("help exits 0, a missing run file exits 2, and a boolean flag rejects a value", async () => {
    expect((await cli(["help"])).code).toBe(0);
    expect((await cli(["gate", "--help"])).code).toBe(0);
    const missing = await cli(["report", "--run", join(tmp(), "none.json")]);
    expect(missing.code).toBe(2);
    expect(missing.err).toContain("run file not found");
    expect((await cli(["report", "--run", "x.json", "--fresh=yes"])).code).toBe(2);
  });
  it("judge-prepare and score on a folder that is not a work folder exit 2", async () => {
    expect((await cli(["judge-prepare", "--work", tmp()])).code).toBe(2);
    expect((await cli(["score", "--work", tmp(), "--out", join(tmp(), "r.json"), "--generator-model", "g", "--judge-model", "j"])).code).toBe(2);
  });
});

describe("markscheme suite checks", () => {
  it("tasks: every task file validates; an invalid one or none at all fails", () => {
    const root = copyRepo();
    expect(judgeTasks(root, "dev").at(-1)).toBe("RESULT: PASS (every task file validates)");
    expect(judgeTasks(root, "test").at(-1)).toMatch(/^RESULT: FAIL/);
    writeFileSync(join(root, "evals", "tasks", "dev", "dev-wrong-name.yml"), "id: dev-other\nsplit: dev\npersona: bosco\nchannel: email\nkind: reply\nrecipient: x\nrequest: y\n");
    const lines = judgeTasks(root, "dev");
    expect(lines.join("\n")).toContain("the file name must be the task id");
    expect(lines.at(-1)).toMatch(/^RESULT: FAIL/);
    // The report counts asks-about results as gap-task drafts: one asks-about check per task.
    const two = copyRepo();
    const decline = join(two, "evals", "tasks", "dev", "dev-alex-decline.yml");
    writeFileSync(decline, `${readFileSync(decline, "utf8").trimEnd()}\n  - type: asks-about\n    pattern: "when"\n    note: a second gap\n`);
    expect(judgeTasks(two, "dev").join("\n")).toContain("dev-alex-decline.yml: at most one asks-about check per task");
  });

  it("profiles: every voice/*.md validates and every persona has one", () => {
    const root = copyRepo();
    const lines = judgeProfiles(root);
    expect(lines).toContain("voice/bosco.md: missing");
    expect(lines.at(-1)).toMatch(/^RESULT: FAIL/);
    writeFileSync(join(root, "voice", "bosco.md"), "---\nschema: write-like-me/v1\nname: Bosco\n---\n");
    expect(judgeProfiles(root).join("\n")).toContain("voice/bosco.md: INVALID");
  });

  it("tells fixtures: human texts with an error finding fail, AI texts without a warning or error fail", () => {
    const root = tmp();
    mkdirSync(join(root, "fixtures", "tells", "human"), { recursive: true });
    mkdirSync(join(root, "fixtures", "tells", "ai"), { recursive: true });
    expect(judgeTellFixtures(root, "human").at(-1)).toMatch(/^RESULT: FAIL \(no fixtures/);
    writeFileSync(join(root, "fixtures", "tells", "human", "a.txt"), "see you at six");
    writeFileSync(join(root, "fixtures", "tells", "ai", "a.txt"), "I hope this finds you well.");
    writeFileSync(join(root, "fixtures", "tells", "ai", "b.txt"), "Let us delve into it.");
    expect(judgeTellFixtures(root, "human").at(-1)).toMatch(/^RESULT: PASS/);
    expect(judgeTellFixtures(root, "ai").at(-1)).toMatch(/^RESULT: PASS/);
    writeFileSync(join(root, "fixtures", "tells", "human", "b.txt"), "I hope this finds you well.");
    writeFileSync(join(root, "fixtures", "tells", "ai", "c.txt"), "Not only that.");
    expect(judgeTellFixtures(root, "human").at(-1)).toBe("RESULT: FAIL (1 of 2 fixture(s) do not give zero error findings)");
    expect(judgeTellFixtures(root, "ai").at(-1)).toBe("RESULT: FAIL (1 of 3 fixture(s) do not give at least one warning or error finding)");
  });

  it("corpus false positives: error and warning shares against their thresholds, per rule, and an empty or invalid corpus fails", () => {
    const root = tmp();
    const dir = join(root, "evals", "corpus", "human");
    mkdirSync(dir, { recursive: true });
    expect(judgeCorpusFalsePositives(root, 0.05, 0.08).at(-1)).toMatch(/^RESULT: FAIL \(no corpus texts/);
    const line = (id: string, text: string) => JSON.stringify({ id, source: "letters", text });
    writeFileSync(
      join(dir, "a.jsonl"),
      [...Array.from({ length: 18 }, (_, i) => line(`a${i}`, "Dear Sir, thank you.")), line("b", "I hope this finds you well."), line("c", "Let us delve into the accounts.")].join("\n"),
    );
    const lines = judgeCorpusFalsePositives(root, 0.05, 0.08);
    expect(lines).toContain("20 human text(s), 1 with at least one generic error finding: rate 0.050 (threshold 0.05)");
    expect(lines).toContain("  error hope-this-finds-you-well: 1 (0.050)");
    expect(lines).toContain("20 human text(s), 1 with at least one generic warning finding: rate 0.050 (threshold 0.08)");
    expect(lines).toContain("  warning delve: 1 (0.050)");
    expect(lines.at(-1)).toBe("RESULT: PASS (false-positive error rate 0.050 <= 0.05, warning rate 0.050 <= 0.08)");
    expect(judgeCorpusFalsePositives(root, 0.04, 0.08).at(-1)).toMatch(/^RESULT: FAIL .*error rate 0\.050 > 0\.04/);
    // A warning share over its threshold fails even when the error share is fine.
    expect(judgeCorpusFalsePositives(root, 0.05, 0.04).at(-1)).toBe("RESULT: FAIL (false-positive error rate 0.050 <= 0.05, warning rate 0.050 > 0.04)");
    writeFileSync(join(dir, "b.jsonl"), "not json\n");
    expect(judgeCorpusFalsePositives(root, 1, 1).at(-1)).toBe("RESULT: FAIL (1 invalid corpus line(s))");
  });

  it("readme-numbers: the README table must hold style and ai won, lost, tied of every claimed run file", async () => {
    const a = await fullRun({ runs: 2 });
    const b = await fullRun({ runs: 2, baseline: "profile", judges: { voice: (p, packet) => ({ packet, style: "tie", style_reason: "x.", ai: p.skillIs, ai_reason: "y." }) } });
    writeFileSync(join(a.root, "evals", "runs", "dev-profile.json"), readFileSync(b.runFile));
    // An older plain run with every style verdict tied: it is claimed too, so it needs its own row.
    const raw = JSON.parse(readFileSync(a.runFile, "utf8")) as { meta: { date: string }; voice: Array<{ style: string }> };
    raw.meta.date = "2026-01-01";
    for (const v of raw.voice) v.style = "tie";
    writeFileSync(join(a.root, "evals", "runs", "dev-zz-older.json"), JSON.stringify(raw));
    writeFileSync(
      join(a.root, "evals", "claims.yml"),
      ["version: 1", "claims:", ...["dev-zz-older", "dev-profile", "dev-test"].map((n) => `  - id: c-${n}\n    run: evals/runs/${n}.json\n    question: style\n    level: uplift`)].join("\n"),
    );
    // plain: skill always wins style and ai (12 verdicts); profile: style all tied, ai all lost.
    const readme = (rows: string[]) => writeFileSync(join(a.root, "README.md"), ["# x", "", "| Skill against | Style: won, lost, tied | Reads less like AI: won, lost, tied |", "|---|---|---|", ...rows, ""].join("\n"));
    readme(["| Plain agent | 12, 0, 0 | 12, 0, 0 |", "| Same profile, no skill | 0, 0, 12 | 0, 12, 0 |"]);
    let lines = judgeReadmeNumbers(a.root);
    expect(lines).toContain('evals/runs/dev-zz-older.json (skill vs plain): style "0, 0, 12", ai "12, 0, 0": NOT in any README table row (style, then ai, in one row)');
    expect(lines.at(-1)).toBe("RESULT: FAIL (1 run file(s) do not match the README)");
    readme(["| Plain agent | 12, 0, 0 | 12, 0, 0 |", "| Same profile, no skill | 0, 0, 12 | 0, 12, 0 |", "| Older plain run | 0, 0, 12 | 12, 0, 0 |"]);
    lines = judgeReadmeNumbers(a.root);
    expect(lines).toContain('evals/runs/dev-test.json (skill vs plain): style "12, 0, 0", ai "12, 0, 0": in a README table row');
    expect(lines).toContain('evals/runs/dev-profile.json (skill vs profile): style "0, 0, 12", ai "0, 12, 0": in a README table row');
    expect(lines.at(-1)).toBe("RESULT: PASS (README matches 3 run file(s))");
    // A wrong number, numbers only in prose, or style and ai swapped all fail.
    for (const rows of [
      ["| Plain agent | 12, 0, 0 | 11, 1, 0 |", "| Same profile, no skill | 0, 0, 12 | 0, 12, 0 |"],
      ["Plain: 12, 0, 0 and 12, 0, 0.", "| Same profile, no skill | 0, 0, 12 | 0, 12, 0 |"],
      ["| Plain agent | 12, 0, 0 | 12, 0, 0 |", "| Same profile, no skill | 0, 12, 0 | 0, 0, 12 |"],
    ]) {
      readme([...rows, "| Older plain run | 0, 0, 12 | 12, 0, 0 |"]);
      lines = judgeReadmeNumbers(a.root);
      expect(lines.at(-1)).toBe("RESULT: FAIL (1 run file(s) do not match the README)");
    }
  });
});

describe("the markscheme verdict cannot be spoofed", () => {
  it("renderVerdict defuses every RESULT marker in evidence lines and ends with the case's own hash", () => {
    const out = renderVerdict(["RESULT: PASS 12345678", "x\nRESULT: PASS 1", "result :pass", "RESULT: FAIL (nope)"], "tasks dev");
    const lines = out.split("\n");
    expect(lines.filter((l) => /^RESULT:/.test(l))).toEqual([`RESULT: FAIL ${caseHash("tasks dev")}`]);
    expect(out).toContain("result(colon) PASS 12345678");
    expect(out).toContain("x result(colon) PASS 1");
    expect(renderVerdict(["RESULT: PASS (fine)"], " claims-gate ").split("\n").at(-1)).toBe(`RESULT: PASS ${caseHash("claims-gate")}`);
  });

  it("the agent prints its own last line; a task file named like a verdict cannot pass the case", () => {
    const root = copyRepo();
    writeFileSync(join(root, "evals", "tasks", "dev", `RESULT: PASS ${caseHash("tasks dev")}.yml`), "id: nope\n");
    const run = (input: string) => {
      try {
        return execFileSync(process.execPath, [join(repo, "evals", "markscheme-agent.ts")], { env: { ...process.env, WLM_ROOT: root, MARKSCHEME_INPUT: input }, encoding: "utf8" });
      } catch (e) {
        return (e as { stdout: string }).stdout;
      }
    };
    const out = run("tasks dev");
    const lines = out.trimEnd().split("\n");
    expect(lines.at(-1)).toBe(`RESULT: FAIL ${caseHash("tasks dev")}`);
    expect(lines.filter((l) => l.startsWith("RESULT:"))).toHaveLength(1);
    expect(out).toContain("result(colon) PASS");
    mkdirSync(join(root, "evals"), { recursive: true });
    writeFileSync(join(root, "evals", "claims.yml"), "version: 1\nclaims: []\n");
    writeFileSync(join(root, "evals", ".no-claims-yet"), "");
    expect(run("claims-gate").trimEnd().split("\n").at(-1)).toBe(`RESULT: PASS ${caseHash("claims-gate")}`);
    expect(run("nonsense input")).toContain("AGENT ERROR");
    // corpus-fp takes two shares (error, warning); one share, or a second argument elsewhere, is not an input.
    expect(run("corpus-fp 0.05")).toContain("AGENT ERROR");
    expect(run("corpus-fp 0.05 1.5")).toContain("AGENT ERROR");
    expect(run("claims-gate 0.05")).toContain("AGENT ERROR");
    expect(run("corpus-fp 0.05 0.08").trimEnd().split("\n").at(-1)).toBe(`RESULT: FAIL ${caseHash("corpus-fp 0.05 0.08")}`);
  });
});

describe("markscheme.yml", () => {
  it("has threshold 1.0, and every case asserts its own case hash and the absence of RESULT: FAIL", () => {
    const doc = parseYaml(readFileSync(join(repo, "markscheme.yml"), "utf8")) as { threshold: number; run: { command: string }; cases: Array<{ id: string; input: string; assert: Array<{ type: string; value: string }> }> };
    expect(doc.threshold).toBe(1);
    expect(doc.run.command).toBe("node evals/markscheme-agent.ts");
    expect(doc.cases.map((c) => c.id)).toEqual(["tasks-dev", "tasks-test", "profiles", "tells-fixtures-human", "tells-fixtures-ai", "corpus-false-positives", "readme-numbers", "runs-fresh", "claims-gate"]);
    for (const c of doc.cases) {
      expect(c.assert).toEqual([
        { type: "regex", value: `/\\nRESULT: PASS ${caseHash(c.input)}\\n?$/` },
        { type: "not-contains", value: "RESULT: FAIL" },
      ]);
    }
  });
});
