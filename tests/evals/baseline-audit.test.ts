// The profile baseline (skill vs profile), the bootstrap seed shared by report and gate, the leak detector, and the
// faithfulness audit overlay.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { completenessProblems, computeFlags, computeResults, restrictToPersona } from "../../src/evals/analyse.ts";
import { auditPathFor } from "../../src/evals/audit.ts";
import { ClaimsFileSchema } from "../../src/evals/claims.ts";
import { plainPrompt, profilePrompt, skillPrompt, readSkillFiles } from "../../src/evals/prompts.ts";
import { type RunFile, parseRunFile, readRunFile } from "../../src/evals/runfile.ts";
import { Task } from "../../src/evals/task-schema.ts";
import { fileSha256 } from "../../src/evals/util.ts";
import { GenManifest, JudgeKey, JudgeManifest, WorkMeta, paths } from "../../src/evals/work.ts";
import { cli, copyRepo, fullRun, listFiles, readKey } from "./helpers.ts";

vi.mock("../../src/tells/check.ts", () => import("./fakes/tells.ts"));
vi.mock("../../src/facts/check.ts", () => import("./fakes/facts.ts"));
vi.mock("../../src/profile/load.ts", () => import("./fakes/profile.ts"));

const readJson = (p: string) => JSON.parse(readFileSync(p, "utf8")) as unknown;

function claimsFile(root: string, claims: Array<Record<string, string | boolean>>): void {
  const body = claims.map((c) => `  - ${Object.entries(c).map(([k, v], i) => `${i === 0 ? "" : "    "}${k}: ${v}`).join("\n")}`).join("\n");
  writeFileSync(join(root, "evals", "claims.yml"), `version: 1\nclaims:\n${body}\n`);
}
const gate = (root: string) => cli(["gate", "--claims", "evals/claims.yml", "--root", root]);

describe("the profile baseline", () => {
  const task = Task.parse({ id: "dev-x", split: "dev", persona: "alex-example", channel: "email", kind: "reply", recipient: "Priya", request: "Say yes to Thursday.", facts: ["Free on Thursday."] });

  it("the profile prompt is the voice profile file then exactly the plain prompt, with no skill files", () => {
    const root = copyRepo();
    const plain = plainPrompt(task, { firstName: "Alex", facts: "# Alex" });
    const p = profilePrompt("PROFILE TEXT", plain, "Alex");
    expect(p.endsWith(plain)).toBe(true);
    expect(p.indexOf("PROFILE TEXT")).toBeLessThan(p.indexOf(plain.slice(0, 40)));
    expect(p).not.toContain("Writing guide");
    for (const f of readSkillFiles(join(root, "skills", "write-like-me"))) expect(p).not.toContain(f.text.trim().slice(0, 30));
    // It is the skill prompt with the skill files left out, so the two differ only by the skill.
    expect(skillPrompt([], "PROFILE TEXT", plain, "Alex")).toBe(p);
  });

  it("prepare --baseline profile writes skill and profile packets only, records the baseline and per-group instructions", async () => {
    const root = copyRepo();
    const work = join(root, "w");
    const r = await cli(["prepare", "--split", "dev", "--runs", "2", "--seed", "7", "--out", work, "--root", root, "--baseline", "profile"]);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain("skill vs profile");
    const key = readKey(work);
    expect(new Set(Object.values(key.packets).map((k) => k.condition))).toEqual(new Set(["profile", "skill"]));
    expect(WorkMeta.parse(readJson(paths(work).meta)).baseline).toBe("profile");
    const skillMain = readFileSync(join(root, "skills", "write-like-me", "SKILL.md"), "utf8").trim().slice(0, 30);
    const profileText = readFileSync(join(root, "voice", "alex-example.md"), "utf8").trim();
    for (const [id, k] of Object.entries(key.packets)) {
      const text = readFileSync(join(paths(work).gen, k.group, `${id}.md`), "utf8");
      expect(text).not.toMatch(/\bplain\b|\bskill\b|condition/i);
      if (k.persona === "alex-example") expect(text).toContain(profileText);
      if (k.condition === "profile") expect(text).not.toContain(skillMain);
      else expect(text).toContain(skillMain);
    }
    const manifest = GenManifest.parse(readJson(paths(work).manifest));
    for (const g of manifest.groups) {
      const instr = readFileSync(join(work, "instructions", `${g.id}.md`), "utf8");
      expect(instr).not.toContain("{GROUP}");
      for (const id of g.packets) expect(instr).toContain(join(paths(work).gen, g.id, `${id}.md`));
    }
  });

  it("prepare defaults to plain, records it, and rejects an unknown baseline", async () => {
    const root = copyRepo();
    const work = join(root, "w");
    expect((await cli(["prepare", "--split", "dev", "--runs", "1", "--seed", "7", "--out", work, "--root", root])).code).toBe(0);
    expect(WorkMeta.parse(readJson(paths(work).meta)).baseline).toBe("plain");
    expect(new Set(Object.values(readKey(work).packets).map((k) => k.condition))).toEqual(new Set(["plain", "skill"]));
    const bad = await cli(["prepare", "--split", "dev", "--seed", "7", "--out", join(root, "w2"), "--root", root, "--baseline", "skill"]);
    expect(bad.code).toBe(2);
    expect(bad.err).toContain("--baseline must be plain or profile");
  });

  it("runs end to end: judge-prepare, score, report --fresh and the gate work with the profile baseline", async () => {
    const run = await fullRun({ runs: 2, baseline: "profile" });
    const work = run.work;
    const meta = WorkMeta.parse(readJson(paths(work).meta));
    expect(meta.baseline).toBe("profile");
    expect(meta.judge).toBeDefined();
    const jman = JudgeManifest.parse(readJson(paths(work).judgeManifest));
    for (const g of jman.groups) {
      const instr = readFileSync(join(work, "instructions", `${g.id}.md`), "utf8");
      for (const id of g.packets) expect(instr).toContain(join(paths(work).judge, g.id, `${id}.md`));
    }
    for (const f of listFiles(paths(work).judge)) expect(readFileSync(join(paths(work).judge, f), "utf8")).not.toMatch(/\bprofile condition\b|\bskill\b/i);
    expect(JudgeKey.parse(readJson(paths(work).judgeKey)).pairs[0]?.baselinePacket).toMatch(/^p-/);

    const r = readRunFile(run.runFile);
    expect(r.meta.baseline).toBe("profile");
    expect(new Set(r.outputs.map((o) => o.condition))).toEqual(new Set(["profile", "skill"]));
    expect(r.results.deterministic.overall.plain).toBeUndefined();
    expect(r.results.deterministic.overall.profile?.drafts).toBe(12);
    expect(r.results.faith.profile).toEqual({ drafts: 12, invented: 0 });

    const rep = await cli(["report", "--run", run.runFile, "--fresh", "--root", run.root]);
    expect(rep.err).toBe("");
    expect(rep.code).toBe(0);
    expect(rep.out).toContain("Conditions: skill vs profile.");
    expect(rep.out).toContain("JUDGED: skill vs profile");
    expect(rep.out).toContain('the judge picked the profile draft as the one that reads more like AI');
    expect(rep.out).toMatch(/^measure +profile +skill$/m);
    expect(rep.out).toMatch(/^ {2}gap tasks where the draft asked or left a gap +\d+\/\d+ +\d+\/\d+$/m);
    expect(rep.out).not.toMatch(/\bplain\b|asks-about/);

    const rf = relative(run.root, run.runFile);
    claimsFile(run.root, [
      { id: "style-uplift", run: rf, question: "style", level: "uplift" },
      { id: "faith-no-harm", run: rf, question: "faith", level: "no-harm", baseline: "profile" },
      { id: "det-no-harm", run: rf, question: "deterministic", level: "no-harm" },
      { id: "wrong-baseline", run: rf, question: "style", level: "uplift", baseline: "plain" },
    ]);
    const g = await gate(run.root);
    expect(g.out).toMatch(/RESULT: PASS style-uplift/);
    expect(g.out).toMatch(/RESULT: PASS faith-no-harm .*skill 0 <= profile 0/);
    expect(g.out).toMatch(/skill 0\.000 vs profile 1\.000/);
    expect(g.out).toMatch(/RESULT: PASS det-no-harm/);
    expect(g.out).toMatch(/RESULT: FAIL wrong-baseline .*skill vs plain, but .* compares skill with profile/);
    expect(g.out).toContain("skill vs profile");
  });

  it("a run file without a baseline field means plain and stays valid and fresh", async () => {
    const run = await fullRun({ runs: 1 });
    const raw = JSON.parse(readFileSync(run.runFile, "utf8")) as RunFile;
    expect(raw.meta.baseline).toBe("plain");
    delete raw.meta.baseline;
    writeFileSync(run.runFile, `${JSON.stringify(raw, null, 2)}\n`);
    const rep = await cli(["report", "--run", run.runFile, "--fresh", "--root", run.root]);
    expect(rep.err).toBe("");
    expect(rep.code).toBe(0);
    expect(rep.out).toContain("skill vs plain (the run file names no baseline, which means plain)");
    expect(rep.out).toMatch(/^measure +plain +skill$/m);
  });

  it("an older work folder (no baseline in work.json, plainPacket in the judge key) re-scores as a plain run", async () => {
    const run = await fullRun({ runs: 1 });
    const before = readRunFile(run.runFile);
    const meta = JSON.parse(readFileSync(paths(run.work).meta, "utf8")) as Record<string, unknown>;
    delete meta.baseline;
    writeFileSync(paths(run.work).meta, JSON.stringify(meta));
    const key = JSON.parse(readFileSync(paths(run.work).judgeKey, "utf8")) as { pairs: Array<Record<string, unknown>> };
    writeFileSync(paths(run.work).judgeKey, JSON.stringify({ pairs: key.pairs.map(({ baselinePacket, ...rest }) => ({ ...rest, plainPacket: baselinePacket })) }));
    const out = join(run.root, "evals", "runs", "rescored.json");
    const r = await cli(["score", "--work", run.work, "--out", out, "--generator-model", "claude-test-gen", "--judge-model", "claude-test-judge", "--date", "2026-12-09", "--root", run.root]);
    expect(r.code, r.err).toBe(0);
    const after = readRunFile(out);
    expect(after.meta.baseline).toBe("plain");
    expect(after.results).toEqual(before.results);
    expect((await cli(["report", "--run", out, "--fresh", "--root", run.root])).code).toBe(0);
  });

  it("an older judge key pair (plainPacket) parses with baselinePacket", () => {
    const pair = { task: "t", run: 1, skillIs: "A", voicePacket: "j-1", faithPacket: "j-2", plainPacket: "p-1", skillPacket: "p-2" };
    expect(JudgeKey.parse({ pairs: [pair] }).pairs[0]?.baselinePacket).toBe("p-1");
    expect(JudgeKey.safeParse({ pairs: [{ ...pair, extra: 1 }] }).success).toBe(false);
  });

  it("completeness and the schema reject outputs or results of a condition the run does not compare", async () => {
    const r = readRunFile((await fullRun({ runs: 1 })).runFile);
    const o = r.outputs.find((x) => x.condition === "plain");
    if (!o) throw new Error("no plain output");
    const bad = { ...r, outputs: [...r.outputs, { ...o, condition: "profile" as const }] };
    expect(completenessProblems(bad)).toContain(`output for ${o.task} run ${o.run} has condition profile, but the run compares skill with plain`);
    const both = JSON.parse(JSON.stringify(r)) as RunFile;
    both.results.deterministic.overall.profile = both.results.deterministic.overall.plain;
    expect(() => parseRunFile(both, "x")).toThrow(/exactly one baseline/);
  });
});

describe("one bootstrap seed for report and gate", () => {
  it("a persona's interval in the report equals the overall interval of that persona's slice, which the gate uses", async () => {
    const root = copyRepo();
    // Two more alex tasks, so alex has 5 and a persona claim is evaluated.
    for (const id of ["dev-alex-extra", "dev-alex-more"]) {
      const src = readFileSync(join(root, "evals", "tasks", "dev", "dev-alex-intro.yml"), "utf8");
      writeFileSync(join(root, "evals", "tasks", "dev", `${id}.yml`), src.replace("dev-alex-intro", id));
    }
    // Mixed outcomes, so the intervals are not degenerate.
    const run = await fullRun({
      root,
      runs: 3,
      judges: { voice: (p, packet) => ({ packet, style: p.run <= p.task.charCodeAt(9) % 3 ? (p.skillIs === "A" ? "B" : "A") : p.skillIs, style_reason: "x.", ai: "tie", ai_reason: "y." }) },
    });
    const r = readRunFile(run.runFile);
    const full = computeResults(r);
    for (const p of ["alex-example", "dana-sample"]) {
      const slice = computeResults(restrictToPersona(r, p));
      expect(slice.judged.style.overall).toEqual(full.judged.style.perPersona[p]);
    }
    const alex = full.judged.style.perPersona["alex-example"]?.bootstrap;
    if (!alex) throw new Error("no interval");
    expect(alex[0]).toBeLessThan(alex[1]);
    const interval = `${alex[0].toFixed(3)} to ${alex[1].toFixed(3)}`;
    const rep = await cli(["report", "--run", run.runFile, "--root", run.root]);
    expect(rep.out).toMatch(new RegExp(`^style: alex-example .*${interval}$`, "m"));
    claimsFile(run.root, [{ id: "alex-style", run: relative(run.root, run.runFile), question: "style", level: "uplift", persona: "alex-example" }]);
    expect((await gate(run.root)).out).toContain(`95% interval ${interval}`);
  });
});

describe("leak flags", () => {
  const flagsFor = (text: string) =>
    computeFlags({ meta: { baseline: "plain" } as RunFile["meta"], outputs: [{ task: "t", run: 1, condition: "skill", text, metrics: {} as RunFile["outputs"][number]["metrics"] }], faith: [] }).leaks.map((l) => l.match);

  it("does not flag ordinary uses of 'the skill'", () => {
    expect(flagsFor("Writing is the skill I most want to build this year.")).toEqual([]);
    expect(flagsFor("This skill takes years. The skill of listening matters.")).toEqual([]);
  });
  it("flags 'the skill' in a context that refers to skill files or instructions, and the other markers", () => {
    expect(flagsFor("The skill says to keep it short.")).toEqual(["the skill"]);
    expect(flagsFor("Per the skill, no em dashes.")).toEqual(["the skill"]);
    expect(flagsFor("As the skill file puts it, be brief.")).toEqual(["the skill"]);
    expect(flagsFor("My profile says I sign off with Cheers.")).toEqual(["profile says"]);
    expect(flagsFor("See SKILL.md")).toEqual(["SKILL.md"]);
    expect(flagsFor("From my voice profile.")).toEqual(["voice profile"]);
    expect(flagsFor("Made with write-like-me.")).toEqual(["write-like-me"]);
  });
});

describe("the faithfulness audit overlay", () => {
  // Every skill draft is judged to invent something; plain drafts are clean.
  const skillInvents = {
    faith: (p: { skillIs: "A" | "B" }, packet: string) => {
      const s = p.skillIs === "A" ? "a" : "b";
      return { packet, unsupported_a: [], invented_a: false, unsupported_b: [], invented_b: false, [`unsupported_${s}`]: ["quick one"], [`invented_${s}`]: true };
    },
  };

  async function auditedRun() {
    const run = await fullRun({ runs: 1, judges: skillInvents });
    const r = readRunFile(run.runFile);
    const hard = r.results.faith.hardFails;
    expect(hard).toHaveLength(6);
    return { run, r, hard };
  }

  function writeAudit(runFile: string, entries: Array<Record<string, string | number>>, sha = fileSha256(runFile)): string {
    const path = auditPathFor(runFile);
    const body = entries.map((e) => `  - ${Object.entries(e).map(([k, v], i) => `${i === 0 ? "" : "    "}${k}: ${typeof v === "string" ? JSON.stringify(v) : v}`).join("\n")}`).join("\n");
    writeFileSync(path, `version: 1\nrun_sha256: ${sha}\nentries:\n${body || "  []"}\n`);
    return path;
  }

  it("lives next to the run file", () => {
    expect(auditPathFor("evals/runs/test-2026-12-09.json")).toBe("evals/runs/test-2026-12-09.faith-audit.yml");
  });

  it("report shows the judge's and the audited counts, lists overturned hard fails with reasons, and --fresh passes", async () => {
    const { run, hard } = await auditedRun();
    const [h0, h1] = hard;
    if (!h0 || !h1) throw new Error("no hard fails");
    writeAudit(run.runFile, [
      { task: h0.task, run: h0.run, condition: "skill", verdict: "overturned", reason: "quick one is a greeting, not a fact" },
      { task: h1.task, run: h1.run, condition: "skill", verdict: "upheld", reason: "really invented" },
    ]);
    const rep = await cli(["report", "--run", run.runFile, "--fresh", "--root", run.root]);
    expect(rep.err).toBe("");
    expect(rep.code).toBe(0);
    expect(rep.out).toMatch(/plain \(judge\) +skill \(judge\) +plain \(audited\) +skill \(audited\)/);
    expect(rep.out).toMatch(/^all +0 of 6 +6 of 6 +0 of 6 +5 of 6$/m);
    expect(rep.out).toContain("2 of 6 hard fail(s) audited, 1 overturned, 1 upheld");
    expect(rep.out).toContain(`overturned: ${h0.task} run ${h0.run} skill: quick one is a greeting, not a fact`);
    expect(rep.out).toContain(`Run file sha256: ${fileSha256(run.runFile)}`);
    expect(rep.out).toContain("the faith audit fits this run file");
  });

  it("gate: audited: true uses the audited counts; without it the judge's counts stand", async () => {
    const { run, hard } = await auditedRun();
    writeAudit(run.runFile, hard.map((h) => ({ task: h.task, run: h.run, condition: h.condition, verdict: "overturned", reason: "not a fact" })));
    const rf = relative(run.root, run.runFile);
    claimsFile(run.root, [
      { id: "faith-zero-judge", run: rf, question: "faith", level: "zero-hard-fails" },
      { id: "faith-zero-audited", run: rf, question: "faith", level: "zero-hard-fails", audited: true },
      { id: "faith-no-harm-audited", run: rf, question: "faith", level: "no-harm", audited: true },
    ]);
    const g = await gate(run.root);
    expect(g.out).toMatch(/RESULT: FAIL faith-zero-judge .*6 skill draft\(s\) judged to invent a fact/);
    expect(g.out).toMatch(/RESULT: PASS faith-zero-audited .*0 skill draft\(s\) after the audit to invent a fact/);
    expect(g.out).toMatch(/RESULT: PASS faith-no-harm-audited .*skill 0 <= plain 0 \(audited\)/);
    expect(g.out).toContain("invented (audited, 6 hard fail(s) audited, 6 overturned): plain 0 of 6, skill 0 of 6");
    expect(g.code).toBe(1);
  });

  it("gate: audited: true without an audit file fails, and audited is only allowed on faith claims", async () => {
    const { run } = await auditedRun();
    claimsFile(run.root, [{ id: "faith-zero-audited", run: relative(run.root, run.runFile), question: "faith", level: "zero-hard-fails", audited: true }]);
    const g = await gate(run.root);
    expect(g.out).toMatch(/RESULT: FAIL faith-zero-audited .*has no faith audit/);
    expect(ClaimsFileSchema.safeParse({ version: 1, claims: [{ id: "a", run: "r.json", question: "style", level: "uplift", audited: true }] }).success).toBe(false);
  });

  it("an audit that names a draft that is not a hard fail, names one twice, or was written for another run file is not fresh", async () => {
    const { run, r, hard } = await auditedRun();
    const h = hard[0];
    const clean = r.outputs.find((o) => o.condition === "plain");
    if (!h || !clean) throw new Error("setup");
    const rf = relative(run.root, run.runFile);
    claimsFile(run.root, [{ id: "faith-no-harm", run: rf, question: "faith", level: "no-harm" }]);

    writeAudit(run.runFile, [{ task: clean.task, run: clean.run, condition: "plain", verdict: "overturned", reason: "x" }]);
    let rep = await cli(["report", "--run", run.runFile, "--fresh", "--root", run.root]);
    expect(rep.code).toBe(1);
    expect(rep.err).toContain(`names ${clean.task} run ${clean.run} plain, which is not a hard fail in the run`);
    expect(rep.out).toContain("Faith audit not applied");
    expect(rep.out).not.toContain("(audited)");
    expect((await gate(run.root)).out).toMatch(/RESULT: FAIL faith-no-harm .*re-run needed/);

    const e = { task: h.task, run: h.run, condition: "skill", verdict: "upheld", reason: "x" };
    writeAudit(run.runFile, [e, e]);
    rep = await cli(["report", "--run", run.runFile, "--fresh", "--root", run.root]);
    expect(rep.code).toBe(1);
    expect(rep.err).toContain(`names ${h.task} run ${h.run} skill twice`);

    writeAudit(run.runFile, [e], "0".repeat(64));
    rep = await cli(["report", "--run", run.runFile, "--fresh", "--root", run.root]);
    expect(rep.code).toBe(1);
    expect(rep.err).toContain("re-audit needed");

    writeFileSync(auditPathFor(run.runFile), "version: 1\nentries: nope\n");
    rep = await cli(["report", "--run", run.runFile, "--fresh", "--root", run.root]);
    expect(rep.code).toBe(1);
    expect(rep.err).toContain("not a valid faith audit");
    expect(existsSync(auditPathFor(run.runFile))).toBe(true);
  });
});
