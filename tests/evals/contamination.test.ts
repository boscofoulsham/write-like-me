// Zero overlap, enforced. A distinctive token of any eval task (a figure, a five-word phrase from its request, facts or
// thread) must not appear in the skill or a voice profile, unless it is also in the persona's facts.md (a shared fact,
// allowed and reported here) or listed with a note in evals/contamination.yml. A profile's samples, templates and pairs
// must not share a five-word phrase with the same persona's judge samples. While the tasks, profiles or judge samples do
// not exist yet, the repository checks pass with a note saying so.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readClaims, runPath } from "../../src/evals/claims.ts";
import {
  compareWithAllowlist,
  containsToken,
  contaminationProblems,
  distinctiveNumbers,
  exposedFiles,
  findTaskOverlaps,
  profileJudgeOverlaps,
  profileOwnText,
  readAllowlist,
  sharedPhrases,
  words,
} from "../../src/evals/contamination.ts";
import { DEFAULT_PROFILES_DIR, factsPath, judgeSamplesPath, profilePath } from "../../src/evals/personas.ts";
import { readRunFile } from "../../src/evals/runfile.ts";
import { PERSONAS, Task } from "../../src/evals/task-schema.ts";
import { type LoadedTask, validateTasksDir } from "../../src/evals/tasks.ts";
import { tmp } from "./helpers.ts";

const repo = join(import.meta.dirname, "..", "..");
const allow = readAllowlist(join(repo, "evals", "contamination.yml"));
const tasks: LoadedTask[] = [];
const skippedFiles: string[] = [];
for (const split of ["dev", "test"] as const) {
  const dir = join(repo, "evals", "tasks", split);
  if (!existsSync(dir)) continue;
  const r = validateTasksDir(dir, split);
  tasks.push(...r.tasks);
  skippedFiles.push(...r.problems);
}
const exposed = exposedFiles(repo);
const factsOf = (persona: string) => (existsSync(factsPath(repo, persona)) ? readFileSync(factsPath(repo, persona), "utf8") : "");

describe("contamination: eval tasks against the skill and the voice profiles", () => {
  if (tasks.length === 0) {
    it("has no tasks to check yet", () => {
      console.log("NOTE: no task files under evals/tasks/dev or evals/tasks/test yet, so there is nothing to check for contamination. This passes vacuously.");
      expect(tasks).toEqual([]);
    });
  }
  if (skippedFiles.length > 0) console.log(`NOTE: ${skippedFiles.length} task file problem(s) (invalid tasks are not checked here; the markscheme tasks case fails on them).`);
  if (exposed.length === 0) console.log("NOTE: skills/write-like-me and voice/ hold no files yet, so no task can overlap with them.");
  for (const t of tasks) {
    it(`${t.task.id}: every overlap is a shared fact or listed in evals/contamination.yml, and nothing listed is stale`, () => {
      const found = findTaskOverlaps(t.task, exposed, factsOf(t.task.persona));
      for (const o of found.filter((x) => x.sharedFact)) console.log(`SHARED FACT (allowed, also in ${t.task.persona}/facts.md): ${t.task.id}: ${o.kind} "${o.token}" in ${o.files.join(", ")}`);
      const listed = (allow.tasks[t.task.id] ?? []).map((e) => e.token);
      const { unlisted } = compareWithAllowlist(found.filter((x) => !x.sharedFact).map((x) => x.token), listed);
      const { stale } = compareWithAllowlist(found.map((x) => x.token), listed);
      const describe_ = (tok: string) => {
        const o = found.find((x) => x.token === tok);
        return `${o?.kind ?? "token"} "${tok}" is in ${o?.files.join(", ") ?? "?"}`;
      };
      expect(unlisted.map(describe_), `new overlap for ${t.task.id}: remove it from the skill or profile, or list it with a note in evals/contamination.yml`).toEqual([]);
      expect(stale, `listed in evals/contamination.yml for ${t.task.id} but no longer found: remove the entry`).toEqual([]);
    });
  }
  it("the allowlist names only tasks that exist, once per token", () => {
    const ids = new Set(tasks.map((t) => t.task.id));
    for (const [id, entries] of Object.entries(allow.tasks)) {
      expect(ids.has(id), `evals/contamination.yml lists ${id}, which is not a task`).toBe(true);
      expect(new Set(entries.map((e) => e.token)).size, `${id} lists a token twice`).toBe(entries.length);
    }
  });
});

describe("contamination: voice profile samples against the judge samples", () => {
  for (const persona of PERSONAS) {
    it(`${persona}: no five-word phrase is shared between voice/${persona}.md and its judge samples, unless listed`, () => {
      const prof = profilePath(repo, persona);
      const judge = judgeSamplesPath(repo, persona);
      const listed = (allow.profiles[persona] ?? []).map((e) => e.phrase);
      if (!existsSync(prof) || !existsSync(judge)) {
        console.log(`NOTE: ${!existsSync(prof) ? `voice/${persona}.md` : `evals/personas/${persona}/judge-samples.md`} does not exist yet, so ${persona} is not checked. This passes vacuously.`);
        expect(listed, `evals/contamination.yml lists phrases for ${persona}, but there is nothing to compare`).toEqual([]);
        return;
      }
      const found = profileJudgeOverlaps(readFileSync(prof, "utf8"), readFileSync(judge, "utf8"), `voice/${persona}.md`);
      const { unlisted, stale } = compareWithAllowlist(found, listed);
      expect(unlisted, `voice/${persona}.md shares these phrases with the judge samples: rewrite the profile sample, or list the phrase with a note`).toEqual([]);
      expect(stale, `listed for ${persona} but no longer found: remove the entry`).toEqual([]);
    });
  }
  it("the allowlist names only known personas", () => {
    for (const p of Object.keys(allow.profiles)) expect((PERSONAS as readonly string[]).includes(p), `${p} is not a persona`).toBe(true);
  });
});

// A run file can record another profiles folder (evals prepare --profiles DIR, for profiles built by the onboarding
// pipeline). The packets of such a run showed that folder, so it gets the same checks as voice/ (prepare ran them too).
const claimsPath = join(repo, "evals", "claims.yml");
const otherProfileDirs = existsSync(claimsPath)
  ? [...new Set(readClaims(claimsPath).map((c) => runPath(repo, c.run)))]
      .filter((p) => existsSync(p))
      .map((p) => readRunFile(p).meta.profilesDir ?? DEFAULT_PROFILES_DIR)
      .filter((d, i, all) => d !== DEFAULT_PROFILES_DIR && all.indexOf(d) === i)
  : [];
describe("contamination: other profile folders recorded by claimed run files", () => {
  if (otherProfileDirs.length === 0) it("has none (every claimed run used voice/)", () => expect(otherProfileDirs).toEqual([]));
  for (const dir of otherProfileDirs) {
    it(`${dir}: no unlisted overlap with the tasks or the judge samples`, () => {
      expect(contaminationProblems(repo, tasks.map((t) => t.task), dir)).toEqual([]);
    });
  }
});

describe("the contamination finder", () => {
  it("distinctiveNumbers takes 3+ digit numbers and decimals, and ignores small integers and years", () => {
    expect(distinctiveNumbers("MRR 19,100 vs £170k; up 2.5 times; 12 weeks; 7 days; in 2026; 1999; 60%; 400+ users")).toEqual(["170", "19100", "2.5", "400"]);
    expect(distinctiveNumbers("")).toEqual([]);
  });
  it("words normalises case, punctuation, apostrophes, braces and thousands commas", () => {
    expect(words("Don't round it's 19,100! {first_name} 2.5.")).toEqual(["dont", "round", "its", "19100", "first_name", "2.5"]);
  });
  it("sharedPhrases returns maximal runs of 5 or more words, and nothing for 4", () => {
    expect(sharedPhrases("Please send the new onboarding copy to Jamie by Friday", "Example: send the new onboarding copy to Jamie by Friday, then wait.")).toEqual(["send the new onboarding copy to jamie by friday"]);
    expect(sharedPhrases("one two three four", "one two three four five")).toEqual([]);
    expect(sharedPhrases("a b c d e f", "x b c d e y")).toEqual([]);
    expect(sharedPhrases("a b c d e f", "x b c d e f y")).toEqual(["b c d e f"]);
  });
  it("containsToken matches whole numbers and whole-word phrases only", () => {
    expect(containsToken("total 14,321 and 4321.5", "4321")).toBe(false);
    expect(containsToken("total 4,321.", "4321")).toBe(true);
    expect(containsToken("about £170k a year", "170")).toBe(true);
    expect(containsToken("we met in the old town hall", "met in the old town")).toBe(true);
    expect(containsToken("we met in the old townhall", "in the old town hall")).toBe(false);
  });
  it("findTaskOverlaps flags a planted figure and a copied phrase, and marks shared facts", () => {
    const task = Task.parse({
      id: "dev-x",
      split: "dev",
      persona: "alex-example",
      channel: "email",
      kind: "reply",
      recipient: "Sam",
      request: "Tell Sam the quarterly zebra migration finished two days early",
      facts: ["Revenue was 4,321 this month", "Team of 6 people based in Manchester since 2019"],
    });
    const files: Array<[string, string]> = [
      ["skills/write-like-me/references/example.md", "Example: revenue was 4,321 and the quarterly zebra migration finished two days early."],
      ["voice/alex-example.md", "We are a team of 6 people based in Manchester."],
      ["voice/clean.md", "Nothing here."],
    ];
    const found = findTaskOverlaps(task, files, "- Team of 6 people based in Manchester, UK.");
    const by = new Map(found.map((o) => [o.token, o]));
    expect(by.get("4321")).toMatchObject({ kind: "number", sharedFact: false, files: ["skills/write-like-me/references/example.md"] });
    expect(by.get("the quarterly zebra migration finished two days early")).toMatchObject({ kind: "phrase", sharedFact: false });
    expect(by.get("team of 6 people based in manchester")).toMatchObject({ kind: "phrase", sharedFact: true, files: ["voice/alex-example.md"] });
    expect(compareWithAllowlist(["4321", "a b c d e"], ["4,321", "gone token here now"])).toEqual({ unlisted: ["a b c d e"], stale: ["gone token here now"] });
  });
  it("profileOwnText takes samples, templates and pairs, and profileJudgeOverlaps compares them with each judge sample", () => {
    const profile = `---
schema: write-like-me/v1
samples:
  - channel: dm
    text: "running ten late, start without me and grab the good chair"
templates:
  - id: t
    channel: email
    when: always
    text: "Hey {first_name}, can I send you my CV?"
pairs:
  - bad: "I hope this finds you well"
    good: "Quick one about the slides"
    why: "x"
---
Body text that is not checked: the quarterly zebra migration finished early.
`;
    expect(profileOwnText(profile, "p")).toContain("grab the good chair");
    expect(profileOwnText(profile, "p")).not.toContain("zebra");
    const judge = "channel: dm\nrunning ten late, start without me. also\n---\nchannel: email\nthe quarterly zebra migration finished early today\n";
    expect(profileJudgeOverlaps(profile, judge, "p")).toEqual(["running ten late start without me"]);
    expect(() => profileOwnText("no frontmatter", "p")).toThrow(/frontmatter/);
  });
  it("readAllowlist: a missing file is empty, an invalid one is an error, and notes are required", () => {
    const dir = tmp();
    expect(readAllowlist(join(dir, "none.yml"))).toEqual({ tasks: {}, profiles: {} });
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "bad.yml"), "version: 1\ntasks:\n  dev-x:\n    - token: x\n");
    expect(() => readAllowlist(join(dir, "bad.yml"))).toThrow(/note/);
    writeFileSync(join(dir, "ok.yml"), "version: 1\ntasks:\n  dev-x:\n    - token: '4321'\n      note: shared constant, not a fact\n      answer: true\nprofiles:\n  bosco:\n    - phrase: can i send you my\n      note: his real habit, kept on purpose\n");
    expect(readAllowlist(join(dir, "ok.yml"))).toEqual({ tasks: { "dev-x": [{ token: "4321", note: "shared constant, not a fact", answer: true }] }, profiles: { bosco: [{ phrase: "can i send you my", note: "his real habit, kept on purpose" }] } });
  });
});
