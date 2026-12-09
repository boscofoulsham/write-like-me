import { describe, expect, it } from "vitest";
import { checkText } from "../../src/tells/check.ts";
import { formatJson, formatSarif, formatText, type FileResult } from "../../src/tells/report.ts";
import { PROFILE_RULE_INFO, RULES } from "../../src/tells/rules.ts";
import { EM, ctxWith } from "./helpers.ts";

const bad: FileResult = { file: "drafts/bad.txt", result: checkText(`Hi,\nI hope this email finds you well ${EM} truly.`) };
const clean: FileResult = { file: "drafts/clean.txt", result: checkText("Hey Max, can I send you my CV?") };
const profiled: FileResult = { file: "p.txt", result: checkText("My favorite color.", ctxWith()) };

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/;

describe("formatText", () => {
  it("prints file:line:col severity rule-id message and a summary", () => {
    const out = formatText([bad, clean]);
    const lines = out.trimEnd().split("\n");
    expect(lines[0]).toMatch(/^drafts\/bad\.txt:2:1 error hope-this-finds-you-well /);
    expect(lines[1]).toMatch(/^drafts\/bad\.txt:2:34 warning em-dash Dash used as an em dash/);
    expect(lines[lines.length - 1]).toBe("2 problems (1 error, 1 warning, 0 info) in 2 files.");
  });
  it("says so when there is nothing to report", () => {
    expect(formatText([clean])).toBe("No tells found in 1 file.\n");
    expect(formatText([])).toBe("No tells found in 0 files.\n");
  });
  it("strips control characters from file names, messages and excerpts", () => {
    const evil: FileResult = {
      file: "a\u001b[2Jb\n.txt",
      result: {
        ...bad.result,
        findings: [{ ...bad.result.findings[0]!, message: "m\u202e\u0007sg", excerpt: "ex\u0000\u2066cerpt" }],
      },
    };
    const out = formatText([evil]);
    expect(out).not.toMatch(CONTROL);
    expect(out).toContain('a[2Jb .txt:2:1 error hope-this-finds-you-well msg "excerpt"');
  });
});

describe("formatJson", () => {
  it("is stable and includes stats and counts", () => {
    const a = formatJson([bad, clean]);
    expect(formatJson([bad, clean])).toBe(a);
    const parsed = JSON.parse(a);
    expect(Object.keys(parsed)).toEqual(["tool", "version", "counts", "files"]);
    expect(parsed.counts).toEqual({ error: 1, warning: 1, info: 0 });
    expect(Object.keys(parsed.files[0])).toEqual(["file", "counts", "stats", "findings"]);
    expect(parsed.files[0].stats.emDashes).toBe(1);
    expect(Object.keys(parsed.files[0].findings[0])).toEqual(["ruleId", "source", "severity", "line", "column", "message", "excerpt", "fix"]);
    expect(parsed.files[1].findings).toEqual([]);
  });
  it("strips control characters", () => {
    const evil: FileResult = { file: "x\u0007.txt", result: { ...bad.result, findings: [{ ...bad.result.findings[0]!, message: "a\u202eb" }] } };
    const parsed = JSON.parse(formatJson([evil]));
    expect(parsed.files[0].file).toBe("x.txt");
    expect(parsed.files[0].findings[0].message).toBe("ab");
  });
});

describe("formatSarif", () => {
  const sarif = JSON.parse(formatSarif([bad, clean, profiled]));
  const run = sarif.runs[0];

  it("has the SARIF 2.1.0 envelope", () => {
    expect(sarif.version).toBe("2.1.0");
    expect(sarif.$schema).toMatch(/sarif-2\.1\.0/);
    expect(sarif.runs).toHaveLength(1);
    expect(run.tool.driver.name).toBe("write-like-me");
    expect(typeof run.tool.driver.version).toBe("string");
  });

  it("describes every generic and profile rule once, with help text and a level", () => {
    const ruleIds = run.tool.driver.rules.map((r: { id: string }) => r.id);
    expect(new Set(ruleIds).size).toBe(ruleIds.length);
    expect(ruleIds).toEqual([...RULES.map((r) => r.id), ...PROFILE_RULE_INFO.map((r) => r.id)]);
    for (const r of run.tool.driver.rules) {
      expect(r.shortDescription.text.length).toBeGreaterThan(0);
      expect(r.fullDescription.text.length).toBeGreaterThan(0);
      expect(r.help.text).toContain("Fix:");
      expect(["error", "warning", "note"]).toContain(r.defaultConfiguration.level);
      expect(["generic", "profile"]).toContain(r.properties.source);
    }
  });

  it("reports each finding with a level, message and physical location", () => {
    expect(run.results).toHaveLength(bad.result.findings.length + profiled.result.findings.length);
    for (const res of run.results) {
      expect(run.tool.driver.rules[res.ruleIndex].id).toBe(res.ruleId);
      expect(["error", "warning", "note"]).toContain(res.level);
      expect(res.message.text.length).toBeGreaterThan(0);
      const loc = res.locations[0].physicalLocation;
      expect(typeof loc.artifactLocation.uri).toBe("string");
      expect(loc.region.startLine).toBeGreaterThanOrEqual(1);
      expect(loc.region.startColumn).toBeGreaterThanOrEqual(1);
    }
    const spelling = run.results.find((r: { ruleId: string }) => r.ruleId === "spelling");
    expect(spelling.level).toBe("warning");
    expect(spelling.properties.source).toBe("profile");
    expect(spelling.locations[0].physicalLocation.artifactLocation.uri).toBe("p.txt");
  });

  it("maps info to note and encodes file paths as URIs", () => {
    const info: FileResult = { file: "dir\\my draft.txt", result: checkText("Wow!!", {}) };
    const out = JSON.parse(formatSarif([info]));
    expect(out.runs[0].results[0].level).toBe("note");
    expect(out.runs[0].results[0].locations[0].physicalLocation.artifactLocation.uri).toBe("dir/my%20draft.txt");
  });

  it("adds a descriptor for an unknown rule rather than pointing at the wrong one", () => {
    const odd: FileResult = { file: "o.txt", result: { ...clean.result, findings: [{ ...bad.result.findings[0]!, ruleId: "made-up" }] } };
    const out = JSON.parse(formatSarif([odd]));
    const res = out.runs[0].results[0];
    expect(out.runs[0].tool.driver.rules[res.ruleIndex].id).toBe("made-up");
  });

  it("has no control characters anywhere", () => {
    expect(formatSarif([bad, profiled])).not.toMatch(CONTROL);
  });
});
