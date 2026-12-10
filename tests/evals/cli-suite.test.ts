// The CLI's strict flags and exit codes, and the markscheme suite: its checks and its spoof-proof verdict line.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { computeResults } from "../../src/evals/analyse.ts";
import { readRunFile } from "../../src/evals/runfile.ts";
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

  it("readme-numbers: the README must hold every key number of every claimed run, each in its own column", async () => {
    const a = await fullRun({ runs: 2 });
    const b = await fullRun({ runs: 2, baseline: "profile", judges: { voice: (p, packet) => ({ packet, style: "tie", style_reason: "x.", ai: p.skillIs, ai_reason: "y." }) } });
    writeFileSync(join(a.root, "evals", "runs", "dev-profile.json"), readFileSync(b.runFile));
    // Claims order decides the column order: the plain run first, then the profile run.
    writeFileSync(
      join(a.root, "evals", "claims.yml"),
      ["version: 1", "claims:", ...["dev-test", "dev-profile"].map((n) => `  - id: c-${n}\n    run: evals/runs/${n}.json\n    question: style\n    level: uplift`)].join("\n"),
    );
    const need = (file: string) => {
      const run = readRunFile(file);
      const r = computeResults(run);
      const base = run.meta.baseline ?? "plain";
      const st = r.judged.style.overall;
      const t = (q: "style" | "ai") => `${r.judged[q].overall.wins}, ${r.judged[q].overall.losses}, ${r.judged[q].overall.ties}`;
      const rate = st.winRate === null || st.bootstrap === null ? "n/a" : `${st.winRate.toFixed(2)} (${st.bootstrap[0].toFixed(2)} to ${st.bootstrap[1].toFixed(2)})`;
      const d = r.deterministic.overall;
      const agg = (c: "b" | "s") => (c === "s" ? d.skill : d[base]);
      const by = (c: "b" | "s", ty: "asks-about" | "mentions") => agg(c)?.checks.byType[ty]?.passed ?? 0;
      const over = (c: "b" | "s") => ((agg(c)?.normed ?? 0) === 0 ? "n/a" : String(agg(c)?.overNorm ?? 0));
      return {
        main: `| x | ${t("style")} | ${rate} | ${t("ai")} |`,
        inv: [r.faith[base]?.invented ?? 0, r.faith.skill.invented],
        gap: [by("b", "asks-about"), by("s", "asks-about")],
        facts: [by("b", "mentions"), by("s", "mentions")],
        len: [over("b"), over("s")],
        head: `${st.wins} times out of ${st.n}. Only ${r.faith.skill.invented} of its ${r.faith.skill.drafts} drafts invented something, against ${r.faith[base]?.invented ?? 0}.`,
        judged: (r.faith[base]?.invented ?? 0) + r.faith.skill.invented,
      };
    };
    const p = need(a.runFile);
    const q = need(join(a.root, "evals", "runs", "dev-profile.json"));
    const row = (label: string, cells: ReadonlyArray<string | number>) => `| ${label} | ${cells.join(" | ")} |`;
    const build = (o: { swap?: boolean; head?: string; totals?: string } = {}) => {
      const [x, y] = o.swap ? [q, p] : [p, q];
      return [
        "# x",
        "",
        o.head ?? p.head,
        o.totals ?? `Re-checked: 0 of ${p.judged + q.judged} overturned and 0 misses found.`,
        "",
        "| h | h | h | h |",
        "|---|---|---|---|",
        p.main,
        q.main,
        row("Drafts inventing something", [...x.inv, ...y.inv]),
        row("Gap-task drafts", [...x.gap, ...y.gap]),
        row("Required-fact checks passed", [...x.facts, ...y.facts]),
        row("Drafts over the norm", [...x.len, ...y.len]),
        "",
      ].join("\n");
    };
    const readme = join(a.root, "README.md");
    writeFileSync(readme, build());
    let lines = judgeReadmeNumbers(a.root);
    expect(lines.at(-1)).toBe("RESULT: PASS (README matches 2 run file(s))");
    expect(lines).toContain('"Drafts inventing" row: want ' + [...p.inv, ...q.inv].join(" | ") + ": matches");
    // The runs' columns swapped (when they differ), one changed cell, a wrong headline or wrong audit totals each fail.
    if (JSON.stringify([p.inv, p.gap, p.facts]) !== JSON.stringify([q.inv, q.gap, q.facts])) {
      writeFileSync(readme, build({ swap: true }));
      expect(judgeReadmeNumbers(a.root).at(-1)).toMatch(/^RESULT: FAIL/);
    }
    writeFileSync(readme, build().replace(row("Required-fact checks passed", [...p.facts, ...q.facts]), row("Required-fact checks passed", [Number(p.facts[0]) + 1, ...p.facts.slice(1), ...q.facts])));
    lines = judgeReadmeNumbers(a.root);
    expect(lines.at(-1)).toBe("RESULT: FAIL (1 README number(s) do not match the run files)");
    expect(lines.find((l) => l.startsWith('"Required-fact checks" row'))).toContain("has ");
    writeFileSync(readme, build({ head: "999 times out of 54." }));
    expect(judgeReadmeNumbers(a.root).at(-1)).toMatch(/^RESULT: FAIL/);
    writeFileSync(readme, build({ totals: "Re-checked: 1 of 99 overturned and 0 misses found." }));
    expect(judgeReadmeNumbers(a.root).at(-1)).toMatch(/^RESULT: FAIL/);
    // A main-row number only in prose fails.
    writeFileSync(readme, build().replace(p.main, p.main.replace(/^\|/, "Plain:")));
    expect(judgeReadmeNumbers(a.root).at(-1)).toBe("RESULT: FAIL (1 README number(s) do not match the run files)");
  });
});

describe("readme-numbers: faith drops", () => {
  it("needs each faith uplift run's drop and interval in the README, in claims order", async () => {
    const a = await fullRun({
      runs: 2,
      judges: { faith: (p, packet) => ({ packet, unsupported_a: p.skillIs === "A" ? [] : ["x"], invented_a: p.skillIs !== "A", unsupported_b: p.skillIs === "B" ? [] : ["x"], invented_b: p.skillIs !== "B" }) },
    });
    writeFileSync(join(a.root, "evals", "claims.yml"), "version: 1\nclaims:\n  - id: up\n    run: evals/runs/dev-test.json\n    question: faith\n    level: uplift\n");
    writeFileSync(join(a.root, "README.md"), "# x\n\nNothing here.\n");
    expect(judgeReadmeNumbers(a.root)).toContain('faith drop "1.00" with interval "1.00 to 1.00": NOT in the README');
    writeFileSync(join(a.root, "README.md"), "# x\n\nThe share drops by 1.00 (interval 1.00 to 1.00).\n");
    expect(judgeReadmeNumbers(a.root)).toContain('faith drop "1.00" with interval "1.00 to 1.00": in the README');
    // The interval too far from the drop does not count.
    writeFileSync(join(a.root, "README.md"), `# x\n\nThe share drops by 1.00.${" filler".repeat(40)} Interval 1.00 to 1.00.\n`);
    expect(judgeReadmeNumbers(a.root)).toContain('faith drop "1.00" with interval "1.00 to 1.00": NOT in the README');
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
