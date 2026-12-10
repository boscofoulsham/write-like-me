// Every regex in the checker must be linear time: hostile 200 KB inputs must each finish in under three seconds (about 0.2 s locally; the budget allows for slow shared CI runners, and a quadratic regex takes minutes).
import { describe, expect, it } from "vitest";
import { checkText } from "../../src/tells/check.ts";
import { formatSarif } from "../../src/tells/report.ts";
import { ctxWith } from "./helpers.ts";

const N = 200_000;
const rep = (s: string): string => s.repeat(Math.ceil(N / s.length)).slice(0, N);

const INPUTS: Record<string, string> = {
  "one long word": "a".repeat(N),
  spaces: " ".repeat(N),
  newlines: "\n".repeat(N),
  "full stops": ".".repeat(N),
  "exclamation marks": "!".repeat(N),
  "question marks": "?".repeat(N),
  "em dashes": "\u2014".repeat(N),
  "spaced en dashes": rep(" \u2013 "),
  "spaced double hyphens": rep(" -- "),
  "a.": rep("a."),
  "a. ": rep("a. "),
  "e.g. ": rep("e.g. "),
  "not just ": rep("not just "),
  "it isn't x": rep("it isn't x"),
  "x, y and ": rep("x, y and "),
  "clarity, focus and ": rep("clarity, focus and "),
  ", ": rep(", "),
  "are how ": rep("are how "),
  "I love that ": rep("I love that "),
  "hope this ": rep("hope this "),
  "email-like run": rep("a.b+c"),
  "a@": rep("a@"),
  "domain-like run": rep("a.b."),
  "http://": rep("http://"),
  "{a": rep("{a"),
  "{": "{".repeat(N),
  "stacked adjectives": rep("incredible, "),
  "name and verb": rep("Sam is "),
  semicolons: rep(";"),
  "emoji with joiners": rep("\u{1F44B}\u200d"),
  "apostrophes": rep("a'"),
  "hyphens": rep("a-"),
  "colon reveal": rep("The result: "),
  "navigate the long word": "navigate the " + "a".repeat(N),
  leverage: rep("leverage "),
  "hard-wrapped lines": rep("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\nb"),
  "mixed tells": rep("Hi Max,\nI hope this email finds you well \u2014 not just X, but Y. The result: clarity, focus and momentum!! "),
};

describe("linear time on hostile input", () => {
  const ctx = ctxWith(
    {
      punctuation: { exclamation_marks: "never", em_dashes: "never", semicolons: "never", emoji: "never" },
      lowercase_channels: ["dm"],
      banned_phrases: ["just a quick one", "circle back"],
      channels: { dm: { max_words: 50, max_chars: 300, greeting: "Hey {first_name}", sign_off: "Sam" } },
    },
    "dm",
  );
  for (const [name, text] of Object.entries(INPUTS)) {
    it(`${name} (200 KB) in under three seconds`, () => {
      for (const c of [{}, ctx]) {
        const t0 = performance.now();
        const r = checkText(text, c);
        formatSarif([{ file: "x.txt", result: r }]);
        expect(performance.now() - t0).toBeLessThan(3000);
      }
    });
  }

  it("caps findings at 1000 per rule", () => {
    const r = checkText("\u2014".repeat(5000));
    expect(r.findings.filter((f) => f.ruleId === "em-dash")).toHaveLength(1000);
    expect(r.stats.emDashes).toBe(5000);
  });
});
