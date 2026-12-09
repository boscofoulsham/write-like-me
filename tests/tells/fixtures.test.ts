// Precision and recall on hand-written fixtures, plus the real before-and-after pair from an application answer.
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkText } from "../../src/tells/check.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../fixtures/tells");

function load(kind: "human" | "ai"): [string, string][] {
  return readdirSync(join(ROOT, kind))
    .filter((f) => f.endsWith(".txt"))
    .sort()
    .map((f) => [f, readFileSync(join(ROOT, kind, f), "utf8")]);
}

describe("human fixtures", () => {
  const human = load("human");
  it("has at least 25 messages", () => expect(human.length).toBeGreaterThanOrEqual(25));
  for (const [name, text] of human) {
    it(`${name} has no error-level findings`, () => {
      const r = checkText(text);
      expect(r.findings.filter((f) => f.severity === "error"), JSON.stringify(r.findings)).toEqual([]);
    });
  }
});

describe("AI fixtures", () => {
  const ai = load("ai");
  it("has at least 15 messages", () => expect(ai.length).toBeGreaterThanOrEqual(15));
  for (const [name, text] of ai) {
    it(`${name} has at least one error or warning`, () => {
      const r = checkText(text);
      expect(r.counts.error + r.counts.warning).toBeGreaterThan(0);
    });
  }
});

describe("the grocery robots pair", () => {
  const BAD =
    "Grocery stores run on thin margins and shifts that are hard to fill, and most automation only reaches brand-new warehouses. Robots that plug into the stores that already exist are how it actually gets to the shop floor. I love that it's something physical people see working every day, and that the first hires get to be on site when the robots go live.";
  const GOOD =
    "I want to work on something physical that people actually see and use. I'd love to be one of the people on site when the robots go live in a store for the first time, and then help get them into lots more stores after that.";

  it("flags the AI version for its opener, its framing and its enthusiasm", () => {
    const got = checkText(BAD, { channel: "application-answer" }).findings.map((f) => f.ruleId);
    expect(got).toContain("scene-setting-opener");
    expect(got).toContain("is-how-it-actually-happens");
    expect(got).toContain("i-love-that");
  });

  it("passes the human version with no errors and no warnings", () => {
    const r = checkText(GOOD, { channel: "application-answer" });
    expect(r.counts.error).toBe(0);
    expect(r.counts.warning).toBe(0);
  });
});
