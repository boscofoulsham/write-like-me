// judge-prepare: completeness of answers, A/B balance, blinding and group rules.
import { readFileSync, rmSync, writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { MAX_JUDGE_GROUP, balancedSides } from "../../src/evals/judge.ts";
import { paths } from "../../src/evals/work.ts";
import { FIXTURE_TASK_IDS, cli, copyRepo, listFiles, readJudgeKey, readJudgeManifest, readKey, writeAnswers } from "./helpers.ts";

vi.mock("../../src/tells/check.ts", () => import("./fakes/tells.ts"));
vi.mock("../../src/facts/check.ts", () => import("./fakes/facts.ts"));
vi.mock("../../src/profile/load.ts", () => import("./fakes/profile.ts"));

async function preparedWithAnswers(runs = 3) {
  const root = copyRepo();
  const work = join(root, "w");
  expect((await cli(["prepare", "--split", "dev", "--runs", String(runs), "--seed", "7", "--out", work, "--root", root])).code).toBe(0);
  writeAnswers(work);
  return { root, work };
}

describe("judge-prepare", () => {
  it("fails with exit 2 and lists every missing answer", async () => {
    const { root, work } = await preparedWithAnswers();
    const ids = Object.keys(readKey(work).packets).slice(0, 2);
    for (const id of ids) rmSync(join(paths(work).answers, `${id}.md`));
    const r = await cli(["judge-prepare", "--work", work, "--root", root]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("missing answers (2)");
    for (const id of ids) expect(r.err).toContain(id);
  });

  it("fails on an empty answer and on an answer file that matches no packet", async () => {
    const { root, work } = await preparedWithAnswers();
    const id = Object.keys(readKey(work).packets)[0] ?? "";
    writeFileSync(join(paths(work).answers, `${id}.md`), "  \n");
    writeFileSync(join(paths(work).answers, "p-000000000000.md"), "stray");
    const r = await cli(["judge-prepare", "--work", work, "--root", root]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("empty answers (1)");
    expect(r.err).toContain("match no packet: p-000000000000");
  });

  it("fails with exit 1 (re-run needed) when an input changed after prepare", async () => {
    const { root, work } = await preparedWithAnswers();
    appendFileSync(join(root, "skills", "write-like-me", "SKILL.md"), "\nOne more rule.\n");
    const r = await cli(["judge-prepare", "--work", work, "--root", root]);
    expect(r.code).toBe(1);
    expect(r.err).toContain("skill folder changed since prepare");
    expect(r.err).toContain("re-run needed");
  });

  it("balances A/B exactly (half each) and shuffles it by seed", async () => {
    const { root, work } = await preparedWithAnswers(3);
    expect((await cli(["judge-prepare", "--work", work, "--root", root])).code).toBe(0);
    const pairs = readJudgeKey(work).pairs;
    expect(pairs).toHaveLength(18);
    expect(pairs.filter((p) => p.skillIs === "A")).toHaveLength(9);
    for (const n of [1, 2, 7, 18, 101]) {
      const s = balancedSides(n, 3);
      expect(s.filter((x) => x === "A").length).toBe(Math.ceil(n / 2));
    }
    expect(balancedSides(20, 1)).toEqual(balancedSides(20, 1));
    expect(balancedSides(20, 1)).not.toEqual(balancedSides(20, 2));
  });

  it("builds blind packets: no task id, no condition name; drafts fenced; the right draft on each side", async () => {
    const { root, work } = await preparedWithAnswers();
    expect((await cli(["judge-prepare", "--work", work, "--root", root])).code).toBe(0);
    const files = listFiles(paths(work).judge);
    expect(files).toHaveLength(36);
    for (const f of files) {
      expect(f).toMatch(/^jg\d+\/j-[0-9a-f]{12}\.md$/);
      const text = readFileSync(join(paths(work).judge, f), "utf8");
      for (const id of FIXTURE_TASK_IDS) expect(text).not.toContain(id);
      expect(text).not.toMatch(/\bplain\b|\bskill\b|condition/i);
    }
    const manifest = readFileSync(paths(work).judgeManifest, "utf8");
    expect(manifest).not.toMatch(/plain|skill|dev-/);
    const pair = readJudgeKey(work).pairs[0];
    if (!pair) throw new Error("no pair");
    const voice = readFileSync(join(paths(work).judge, files.find((f) => f.endsWith(`${pair.voicePacket}.md`)) ?? ""), "utf8");
    const skillDraft = readFileSync(join(paths(work).answers, `${pair.skillPacket}.md`), "utf8").trim();
    const a = voice.indexOf("## Draft A");
    const b = voice.indexOf("## Draft B");
    const pos = voice.indexOf(skillDraft);
    expect(pair.skillIs === "A" ? pos > a && pos < b : pos > b).toBe(true);
    expect(voice).toContain("real messages written by one person");
    expect(voice).toContain("{number}");
    expect(voice).toContain('"style":"A|B|tie"');
  });

  it("puts at most 8 packets in a judge group and never mixes voice and faith", async () => {
    const { root, work } = await preparedWithAnswers();
    expect((await cli(["judge-prepare", "--work", work, "--root", root])).code).toBe(0);
    const key = readJudgeKey(work);
    const voice = new Set(key.pairs.map((p) => p.voicePacket));
    const faith = new Set(key.pairs.map((p) => p.faithPacket));
    for (const g of readJudgeManifest(work).groups) {
      expect(g.packets.length).toBeLessThanOrEqual(MAX_JUDGE_GROUP);
      expect(g.packets.every((id) => (g.type === "voice" ? voice : faith).has(id))).toBe(true);
    }
  });

  it("the faith packet carries facts.md, task facts, the thread and the request", async () => {
    const { root, work } = await preparedWithAnswers(1);
    expect((await cli(["judge-prepare", "--work", work, "--root", root])).code).toBe(0);
    const pair = readJudgeKey(work).pairs.find((p) => p.task === "dev-alex-reply");
    if (!pair) throw new Error("no pair");
    const g = readJudgeManifest(work).groups.find((x) => x.packets.includes(pair.faithPacket));
    const text = readFileSync(join(paths(work).judge, g?.id ?? "", `${pair.faithPacket}.md`), "utf8");
    for (const s of ["Co-founder and CTO of Snoozly", "Alex is free on Thursday afternoon only.", "could we do a call next week", "Reply to Priya and say yes", '"invented_a":true']) expect(text).toContain(s);
  });

  it("runs only once per work folder", async () => {
    const { root, work } = await preparedWithAnswers(1);
    expect((await cli(["judge-prepare", "--work", work, "--root", root])).code).toBe(0);
    const r = await cli(["judge-prepare", "--work", work, "--root", root]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("already has packets");
  });
});
