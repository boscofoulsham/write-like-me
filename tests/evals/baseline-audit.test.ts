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
    // 2 gap tasks x 2 runs: the count is of drafts, not tasks.
    expect(rep.out).toMatch(/^ {2}gap-task drafts that asked or left a gap +\d+ of 4 +\d+ of 4$/m);
    expect(rep.out).not.toContain("gap tasks where");
    // Every count label says what it counts: drafts (tasks x runs) or checks of drafts.
    expect(rep.out).toMatch(/^drafts +12 +12$/m);
    expect(rep.out).toMatch(/^drafts over the channel norm \(of drafts with a norm\) +\d+ of \d+ +\d+ of \d+$/m);
    expect(rep.out).toMatch(/^task checks passed \(all checks of all drafts\) +\d+ of \d+ \(\d\.\d\d\) +\d+ of \d+ \(\d\.\d\d\)$/m);
    expect(rep.out).toMatch(/^ {2}mentions checks passed \(per draft\) +\d+ of \d+ +\d+ of \d+$/m);
    expect(rep.out).toMatch(/^words per draft \(mean\) /m);
    expect(rep.out).toContain("Per task (won-lost-tied over its runs)");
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

  type Ref = { task: string; run: number; condition: string };
  type Entry = Ref & { verdict: string; reason: string };

  async function auditedRun() {
    const run = await fullRun({ runs: 1, judges: skillInvents });
    const r = readRunFile(run.runFile);
    const hard: Ref[] = r.results.faith.hardFails.map((h) => ({ task: h.task, run: h.run, condition: h.condition }));
    expect(hard).toHaveLength(6);
    const plain = r.outputs.filter((o) => o.condition === "plain").map((o) => ({ task: o.task, run: o.run, condition: "plain" }));
    expect(plain).toHaveLength(6);
    return { run, r, hard, plain };
  }

  const yamlList = (items: ReadonlyArray<Record<string, string | number>>) =>
    items.map((e) => `  - ${Object.entries(e).map(([k, v], i) => `${i === 0 ? "" : "    "}${k}: ${typeof v === "string" ? JSON.stringify(v) : v}`).join("\n")}`).join("\n");

  function writeAudit(runFile: string, entries: readonly Entry[], o: { sha?: string; sampled?: readonly Ref[] } = {}): string {
    const path = auditPathFor(runFile);
    const sampled = o.sampled && o.sampled.length > 0 ? `sampled:\n${yamlList(o.sampled)}\n` : "";
    writeFileSync(path, `version: 1\nrun_sha256: ${o.sha ?? fileSha256(runFile)}\nentries:\n${entries.length > 0 ? yamlList(entries) : "  []"}\n${sampled}`);
    return path;
  }

  /** Every hard fail upheld, except the ones in `overturn` (by index). */
  const fullAudit = (hard: readonly Ref[], overturn: readonly number[] = []): Entry[] =>
    hard.map((h, i) => ({ task: h.task, run: h.run, condition: h.condition, verdict: overturn.includes(i) ? "overturned" : "upheld", reason: overturn.includes(i) ? "quick one is a greeting, not a fact" : "really invented" }));

  const report = (run: { runFile: string; root: string }) => cli(["report", "--run", run.runFile, "--fresh", "--root", run.root]);

  it("lives next to the run file", () => {
    expect(auditPathFor("evals/runs/test-2026-12-09.json")).toBe("evals/runs/test-2026-12-09.faith-audit.yml");
  });

  it("report shows per condition: hard fails by the judge, overturned, missed found in the sampled unflagged drafts and the audited count", async () => {
    const { run, hard, plain } = await auditedRun();
    const [h0] = hard;
    const [p0, p1, p2] = plain;
    if (!h0 || !p0 || !p1 || !p2) throw new Error("setup");
    const entries = [...fullAudit(hard, [0]), { ...p0, verdict: "missed", reason: "the meeting time is not in the sources" }];
    const path = writeAudit(run.runFile, entries, { sampled: [p1, p2] });
    const rep = await report(run);
    expect(rep.err).toBe("");
    expect(rep.code).toBe(0);
    expect(rep.out).toMatch(/plain \(judge\) +skill \(judge\) +plain \(audited\) +skill \(audited\)/);
    // plain: 0 judged + 1 missed; skill: 6 judged - 1 overturned.
    expect(rep.out).toMatch(/^all +0 of 6 +6 of 6 +1 of 6 +5 of 6$/m);
    expect(rep.out).toMatch(/^condition +drafts +hard fails \(judge\) +upheld +overturned +unflagged drafts sampled +missed found +audited count$/m);
    expect(rep.out).toMatch(/^plain +6 +0 +0 +0 +3 +1 +1$/m);
    expect(rep.out).toMatch(/^skill +6 +6 +5 +1 +0 +0 +5$/m);
    expect(rep.out).toContain(`overturned: ${h0.task} run ${h0.run} skill: quick one is a greeting, not a fact`);
    expect(rep.out).toContain(`missed: ${p0.task} run ${p0.run} plain: the meeting time is not in the sources`);
    expect(rep.out).toContain(`Audit file sha256: ${fileSha256(path)}`);
    expect(rep.out).toContain(`Run file sha256: ${fileSha256(run.runFile)}`);
    expect(rep.out).toContain("the faith audit fits this run file");
    // Per persona, the missed draft counts only for its own persona.
    const persona = readRunFile(run.runFile).tasks.find((t) => t.id === p0.task)?.persona ?? "";
    expect(rep.out).toMatch(new RegExp(`^${persona} +0 of 3 +3 of 3 +1 of 3 +\\d of 3$`, "m"));
    const other = persona === "alex-example" ? "dana-sample" : "alex-example";
    expect(rep.out).toMatch(new RegExp(`^${other} +0 of 3 +3 of 3 +0 of 3 +\\d of 3$`, "m"));
  });

  it("gate: audited: true uses the audited counts (overturned removed, missed added) and must pin the audit file's sha256", async () => {
    const { run, hard, plain } = await auditedRun();
    const [p0] = plain;
    if (!p0) throw new Error("setup");
    const path = writeAudit(run.runFile, fullAudit(hard, [0, 1, 2, 3, 4, 5]));
    const rf = relative(run.root, run.runFile);
    const sha = JSON.stringify(fileSha256(path));
    claimsFile(run.root, [
      { id: "faith-zero-judge", run: rf, question: "faith", level: "zero-hard-fails" },
      { id: "faith-zero-audited", run: rf, question: "faith", level: "zero-hard-fails", audited: true, audit_sha256: sha },
      { id: "faith-no-harm-audited", run: rf, question: "faith", level: "no-harm", audited: true, audit_sha256: sha },
      { id: "faith-unpinned", run: rf, question: "faith", level: "no-harm", audited: true },
    ]);
    let g = await gate(run.root);
    expect(g.out).toMatch(/RESULT: FAIL faith-zero-judge .*6 skill draft\(s\) judged to invent a fact/);
    expect(g.out).toMatch(/RESULT: PASS faith-zero-audited .*0 skill draft\(s\) after the audit to invent a fact/);
    expect(g.out).toMatch(/RESULT: PASS faith-no-harm-audited .*skill 0 <= plain 0 \(audited\)/);
    expect(g.out).toMatch(/RESULT: FAIL faith-unpinned .*audited: true needs audit_sha256/);
    expect(g.out).toContain("audit skill: 6 hard fail(s) by the judge, 6 overturned, 0 missed found in 0 sampled unflagged draft(s), 0 of 6 after the audit");
    expect(g.out).toContain("invented (audited): plain 0 of 6, skill 0 of 6");
    expect(g.code).toBe(1);

    // A missed plain draft adds to the plain count.
    const path2 = writeAudit(run.runFile, [...fullAudit(hard), { ...p0, verdict: "missed", reason: "invented a date" }], { sampled: plain.slice(1) });
    claimsFile(run.root, [{ id: "faith-no-harm-audited", run: rf, question: "faith", level: "no-harm", audited: true, audit_sha256: JSON.stringify(fileSha256(path2)) }]);
    g = await gate(run.root);
    expect(g.out).toContain("audit plain: 0 hard fail(s) by the judge, 0 overturned, 1 missed found in 6 sampled unflagged draft(s), 1 of 6 after the audit");
    expect(g.out).toMatch(/RESULT: FAIL faith-no-harm-audited .*skill 6 > plain 1 \(audited\)/);
  });

  it("gate: flipping one verdict in the audit file fails the claim (audit changed); the file the claim pins passes", async () => {
    const { run, hard } = await auditedRun();
    const rf = relative(run.root, run.runFile);
    const pin = (sha: string) => claimsFile(run.root, [{ id: "faith-zero-audited", run: rf, question: "faith", level: "zero-hard-fails", audited: true, audit_sha256: JSON.stringify(sha) }]);
    // The honest audit upholds one skill hard fail, so the claim fails.
    const honest = fileSha256(writeAudit(run.runFile, fullAudit(hard, [1, 2, 3, 4, 5])));
    pin(honest);
    let g = await gate(run.root);
    expect(g.out).toMatch(/RESULT: FAIL faith-zero-audited .*1 skill draft\(s\) after the audit to invent a fact/);
    // Flipping that verdict to overturned still fits the run file, so only the pinned hash catches it.
    const forged = fileSha256(writeAudit(run.runFile, fullAudit(hard, [0, 1, 2, 3, 4, 5])));
    expect((await report(run)).code).toBe(0);
    g = await gate(run.root);
    expect(g.code).toBe(1);
    expect(g.out).toMatch(/RESULT: FAIL faith-zero-audited .*audit changed, re-check needed: the claim pins audit_sha256 /);
    // Once the claim pins the new file (a visible change to claims.yml), the gate uses it.
    pin(forged);
    g = await gate(run.root);
    expect(g.out).toMatch(/RESULT: PASS faith-zero-audited/);
    expect(g.code).toBe(0);
  });

  it("deleting one entry fails: the pinned hash no longer matches, and with a re-pinned hash the audit no longer covers every hard fail", async () => {
    const { run, hard } = await auditedRun();
    const [h0] = hard;
    if (!h0) throw new Error("setup");
    const path = writeAudit(run.runFile, fullAudit(hard, [0, 1, 2, 3, 4, 5]));
    const rf = relative(run.root, run.runFile);
    const pin = (sha: string) => claimsFile(run.root, [{ id: "faith-no-harm-audited", run: rf, question: "faith", level: "no-harm", audited: true, audit_sha256: JSON.stringify(sha) }]);
    pin(fileSha256(path));
    expect((await gate(run.root)).code).toBe(0);
    writeAudit(run.runFile, fullAudit(hard, [0, 1, 2, 3, 4, 5]).slice(1));
    let g = await gate(run.root);
    expect(g.code).toBe(1);
    expect(g.out).toMatch(/RESULT: FAIL faith-no-harm-audited .*(re-run needed|audit changed)/);
    pin(fileSha256(path));
    g = await gate(run.root);
    expect(g.code).toBe(1);
    expect(g.out).toMatch(/RESULT: FAIL faith-no-harm-audited .*re-run needed/);
    expect(g.out).toContain(`does not audit hard fail ${h0.task} run ${h0.run} skill`);
    const rep = await report(run);
    expect(rep.code).toBe(1);
    expect(rep.err).toContain(`does not audit hard fail ${h0.task} run ${h0.run} skill: every hard fail needs an upheld or overturned entry`);
    expect(rep.out).toContain("Faith audit not applied");
  });

  it("gate: audited: true without an audit file fails; audited and audit_sha256 are only allowed where they apply", async () => {
    const { run } = await auditedRun();
    claimsFile(run.root, [{ id: "faith-zero-audited", run: relative(run.root, run.runFile), question: "faith", level: "zero-hard-fails", audited: true, audit_sha256: JSON.stringify("0".repeat(63) + "a") }]);
    const g = await gate(run.root);
    expect(g.out).toMatch(/RESULT: FAIL faith-zero-audited .*has no faith audit/);
    expect(ClaimsFileSchema.safeParse({ version: 1, claims: [{ id: "a", run: "r.json", question: "style", level: "uplift", audited: true }] }).success).toBe(false);
    expect(ClaimsFileSchema.safeParse({ version: 1, claims: [{ id: "a", run: "r.json", question: "faith", level: "no-harm", audit_sha256: "a".repeat(64) }] }).success).toBe(false);
    expect(ClaimsFileSchema.safeParse({ version: 1, claims: [{ id: "a", run: "r.json", question: "faith", level: "no-harm", audited: true, audit_sha256: "xyz" }] }).success).toBe(false);
    expect(ClaimsFileSchema.safeParse({ version: 1, claims: [{ id: "a", run: "r.json", question: "faith", level: "no-harm", audited: true, audit_sha256: "a".repeat(64) }] }).success).toBe(true);
  });

  it("an audit that does not fit its run file is not applied and the run is not fresh", async () => {
    const { run, hard, plain } = await auditedRun();
    const [h0] = hard;
    const [p0, p1] = plain;
    if (!h0 || !p0 || !p1) throw new Error("setup");
    const rf = relative(run.root, run.runFile);
    claimsFile(run.root, [{ id: "faith-no-harm", run: rf, question: "faith", level: "no-harm" }]);
    const all = fullAudit(hard);
    const cases: Array<[string, Entry[], Ref[], string]> = [
      ["upheld on an unflagged draft", [...all, { ...p0, verdict: "upheld", reason: "x" }], [], `marks ${p0.task} run 1 plain upheld, but it is not a hard fail in the run`],
      ["overturned on an unflagged draft", [...all, { ...p0, verdict: "overturned", reason: "x" }], [], `marks ${p0.task} run 1 plain overturned, but it is not a hard fail`],
      ["missed on a hard fail", [...all.slice(1), { ...h0, verdict: "missed", reason: "x" }], [], `marks ${h0.task} run 1 skill as missed, but the judge flagged it`],
      ["a hard fail in sampled", all, [h0], `lists ${h0.task} run 1 skill as sampled, but the judge flagged it`],
      ["a draft that is not in the run", [...all, { ...p0, run: 9, verdict: "missed", reason: "x" }], [], `names ${p0.task} run 9 plain, which is not a draft of the run`],
      ["a sampled draft that is not in the run", all, [{ task: "dev-nope", run: 1, condition: "plain" }], "names dev-nope run 1 plain, which is not a draft of the run"],
      ["an entry named twice", [...all, all[0] as Entry], [], `names ${h0.task} run 1 skill twice`],
      ["a draft both missed and sampled", [...all, { ...p0, verdict: "missed", reason: "x" }], [p0, p1], `names ${p0.task} run 1 plain twice`],
    ];
    for (const [what, entries, sampled, want] of cases) {
      writeAudit(run.runFile, entries, { sampled });
      const rep = await report(run);
      expect(rep.code, what).toBe(1);
      expect(rep.err, what).toContain(want);
      expect(rep.out, what).toContain("Faith audit not applied");
      expect(rep.out, what).not.toContain("(audited)");
      expect((await gate(run.root)).out, what).toMatch(/RESULT: FAIL faith-no-harm .*re-run needed/);
    }

    writeAudit(run.runFile, all, { sha: "0".repeat(64) });
    let rep = await report(run);
    expect(rep.code).toBe(1);
    expect(rep.err).toContain("re-audit needed");

    writeFileSync(auditPathFor(run.runFile), "version: 1\nentries: nope\n");
    rep = await report(run);
    expect(rep.code).toBe(1);
    expect(rep.err).toContain("not a valid faith audit");
    expect(existsSync(auditPathFor(run.runFile))).toBe(true);

    writeAudit(run.runFile, all, { sampled: [p0, p1] });
    rep = await report(run);
    expect(rep.err).toBe("");
    expect(rep.code).toBe(0);
  });
});
