// Runs each command against the real modules. A command is skipped while its modules still throw "not implemented".
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { stringify } from "yaml";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkText } from "../../src/tells/check.ts";
import { formatText } from "../../src/tells/report.ts";
import { renderTellsMarkdown } from "../../src/tells/catalogue.ts";
import { checkFacts } from "../../src/facts/check.ts";
import { parseProfile } from "../../src/profile/load.ts";
import { renderProfile } from "../../src/profile/render.ts";
import { buildProfileDraft } from "../../src/onboarding/build.ts";
import { readPaste } from "../../src/onboarding/sources/index.ts";
import { makeTmp, run } from "./helpers.ts";

function implemented(fn: () => unknown): boolean {
  try {
    fn();
    return true;
  } catch (e) {
    return !(e instanceof Error && e.message === "not implemented");
  }
}

const ready = {
  check: implemented(() => formatText([{ file: "x", result: checkText("hi") }])),
  facts: implemented(() => checkFacts("hi", [])),
  validate: implemented(() => parseProfile("---\n---\n")),
  render: implemented(() => renderProfile({} as never)),
  build: implemented(() => buildProfileDraft({ name: "A", samples: [], today: "2026-12-09" })) && implemented(() => readPaste("x")),
  tells: implemented(() => renderTellsMarkdown()),
};

const profileObject = {
  schema: "write-like-me/v1",
  name: "Sam",
  person: "first",
  spelling: "british",
  register: "warm, informal, direct",
  sentences: { target_words: 10, max_words: 25 },
  punctuation: { exclamation_marks: "often", em_dashes: "never", semicolons: "rarely", emoji: "rarely" },
  provenance: { sources: ["fictional"], anonymised: true, reviewed_by_person: true, built: "2026-12-09" },
};
const profileText = `---\n${stringify(profileObject)}---\n\nNotes for the agent.\n`;

let tmp: Awaited<ReturnType<typeof makeTmp>>;
beforeAll(async () => {
  tmp = await makeTmp();
});
afterAll(() => tmp.cleanup());

describe("real modules", () => {
  it("runs as a script: node src/cli.ts --version", () => {
    const root = fileURLToPath(new URL("../..", import.meta.url));
    const out = execFileSync("node", [join(root, "src", "cli.ts"), "--version"], { encoding: "utf8" });
    expect(out.trim()).toMatch(/^\d+\.\d+\.\d+/);
  });

  it.skipIf(!ready.check)("check: flags an AI-sounding draft and passes a plain one", async () => {
    const bad = await tmp.file("bad.txt", "I hope this finds you well \u2014 I wanted to reach out about a unique opportunity.\n");
    const good = await tmp.file("good.txt", "Hey Sam, can I send you my CV?\n");
    const b = await run(["check", bad]);
    expect(b.code).toBe(1);
    expect(b.out.length).toBeGreaterThan(0);
    const g = await run(["check", good]);
    expect(g.code).toBe(0);
    const j = await run(["check", bad, "--format", "json"]);
    expect(() => JSON.parse(j.out)).not.toThrow();
    const s = await run(["check", bad, "--format", "sarif"]);
    expect(JSON.parse(s.out).version).toBe("2.1.0");
  });

  it.skipIf(!(ready.check && ready.validate))("check: loads a real profile", async () => {
    const p = await tmp.file("profile.md", profileText);
    const f = await tmp.file("draft.txt", "Hey Sam, can I send you my CV?\n");
    const r = await run(["check", f, "--profile", p, "--channel", "linkedin-note"]);
    expect([0, 1]).toContain(r.code);
    expect(r.err).toBe("");
  });

  it.skipIf(!ready.facts)("facts: flags an invented figure and passes a backed one", async () => {
    const draft = await tmp.file("draft.txt", "Hey Sam, we sold 1,500 units last year.\n");
    const empty = await tmp.file("empty.txt", "Nothing useful here.\n");
    const backed = await tmp.file("backed.txt", "Email to Sam. We sold 1,500 units last year.\n");
    const bad = await run(["facts", draft, "--source", `facts=${empty}`]);
    expect(bad.code).toBe(1);
    expect(bad.out).toContain("Ask the person, or cut it");
    const ok = await run(["facts", draft, "--source", `facts=${backed}`]);
    expect(ok.code).toBe(0);
  });

  it.skipIf(!(ready.facts && ready.validate))("facts: the profile backs the sign-off name, never what its samples and notes say", async () => {
    const withSamples = {
      ...profileObject,
      channels: { email: { sign_off: "Best,\nSam" } },
      samples: [{ channel: "email", text: "As we discussed last week, we sold 1,500 units." }],
    };
    const p = await tmp.file("profile-samples.md", `---\n${stringify(withSamples)}---\n\nAs we discussed last week: 1,500 units.\n`);
    const request = await tmp.file("request.txt", "Email Priya about the role.\n");
    const draft = await tmp.file("draft.txt", "Hi Priya,\n\nAs we discussed last week, we sold 1,500 units.\n\nBest,\nSam\n");
    const r = await run(["facts", draft, "--source", `request=${request}`, "--profile", p, "--format", "json"]);
    expect(r.code).toBe(1);
    const out = JSON.parse(r.out) as { supported: { claim: { text: string }; source: string }[]; unsupported: { text: string }[] };
    expect(out.unsupported.map((c) => c.text)).toEqual(["As we discussed", "last week", "1,500"]);
    expect(out.supported.find((s) => s.claim.text === "Sam")?.source).toBe("profile");
  });

  it.skipIf(!ready.validate)("profile validate: accepts a valid profile and rejects a broken one", async () => {
    const good = await tmp.file("good-profile.md", profileText);
    const broken = await tmp.file("broken-profile.md", `---\n${stringify({ ...profileObject, name: "" })}---\n`);
    expect((await run(["profile", "validate", good])).out).toContain(`OK ${good}`);
    const r = await run(["profile", "validate", broken]);
    expect(r.code).toBe(1);
    expect(r.out).toContain(`INVALID ${broken}`);
  });

  it.skipIf(!(ready.build && ready.render))("profile build: previews without saving", async () => {
    const samples = Array.from({ length: 6 }, (_, i) => `Hey! Thanks so much for the intro, really appreciate it. Happy to chat any time this week (${i}).\n\nCheers,\nSam`).join("\n---\n");
    const f = await tmp.file("paste.txt", samples);
    const r = await run(["profile", "build", "--name", "Sam", "--paste", f, "--today", "2026-12-09"]);
    expect(r.code).toBe(0);
    expect(r.out.trimEnd().endsWith("Nothing saved. Read the profile above, edit anything that is wrong, then run again with --write --out <file>.")).toBe(true);
  });

  it.skipIf(!ready.tells)("tells: prints the rule list and writes it under the repo root", async () => {
    const printed = await run(["tells"]);
    expect(printed.code).toBe(0);
    expect(printed.out.length).toBeGreaterThan(0);
    const w = await run(["tells", "--write"], { repoRoot: tmp.dir });
    const target = join(tmp.dir, "skills", "write-like-me", "references", "tells.md");
    expect(w.out.trim()).toBe(target);
    expect((await readFile(target, "utf8")).trim()).toBe(printed.out.trim());
  });

  it.skipIf(!ready.check)("stats: prints numbers", async () => {
    const f = await tmp.file("s.txt", "Hey Sam! I can do Tuesday. Does that work?\n");
    const r = await run(["stats", f]);
    expect(r.code).toBe(0);
    expect(r.out).toContain("Words: 9");
  });
});
