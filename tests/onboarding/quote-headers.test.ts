// Security review round 5: short quote headers typed by hand ("Priya Natarajan wrote on Monday:", "Quoting Sam:",
// "Sam said:") cut what follows, so a friend's words never reach a sample.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readGmailJson } from "../../src/onboarding/sources/index.ts";
import { cleanBody, isQuoteHeader, isTooShort, MAX_QUOTE_HEADER_CHARS } from "../../src/onboarding/strip.ts";

const MINE = "Hi Sam,\n\nThanks for this, Thursday at ten works for me and I'll bring the deck.\n\nJamie";
const PRIVATE = "I've told nobody else yet but my divorce papers came through last week and I can't face the office.";

describe("isQuoteHeader", () => {
  it.each([
    "priya natarajan wrote on monday:",
    "sam wrote on 3 dec 2026, 09:14:",
    "sam wrote:",
    "sam said:",
    "and then priya said:",
    "quoting sam:",
    "quoting sam jones: we should talk",
  ])("is a header: %j", (line) => {
    expect(isQuoteHeader(line)).toBe(true);
  });

  it.each([
    "as my old boss said: ship it and see",
    "quoting from the brief, the deadline is friday.",
    "i wrote on the back of the card",
    "said:",
    "the long version of the story, as everyone who was in the room that day later said:",
  ])("is not a header: %j", (line) => {
    expect(isQuoteHeader(line)).toBe(false);
  });

  it("never matches a line over the limit", () => {
    expect(isQuoteHeader(`${"x".repeat(MAX_QUOTE_HEADER_CHARS)} said:`)).toBe(false);
  });
});

describe("cleanBody cuts what follows a short quote header", () => {
  it.each(["Priya Natarajan wrote on Monday:", "Quoting Sam:", "Sam said:", "Sam wrote on 3 Dec 2026, 09:14:"])("%j", (header) => {
    const out = cleanBody(`${MINE}\n\n${header}\n${PRIVATE}`);
    expect(out).toBe(MINE);
    expect(out).not.toContain("divorce");
  });

  it("also with the quote on the same line as 'Quoting <name>:'", () => {
    expect(cleanBody(`${MINE}\n\nQuoting Sam: ${PRIVATE}`)).toBe(MINE);
  });

  it("keeps the person's own lines that only mention someone saying something", () => {
    const text = "Hi Sam,\n\nAs my old boss said: ship it and see what happens. I still think that's right for the launch.\n\nJamie";
    expect(cleanBody(text)).toBe(text);
  });

  it("a message that is only a quote is dropped as too short", () => {
    expect(isTooShort(cleanBody(`Sam said:\n${PRIVATE}`))).toBe(true);
  });

  it("the friend's words do not survive a Gmail export", () => {
    const json = JSON.stringify([
      { id: "m1", from: "Jamie <jamie@example.com>", body: `${MINE}\n\nPriya Natarajan wrote on Monday:\n${PRIVATE}` },
    ]);
    const samples = readGmailJson(json, ["jamie@example.com"]);
    expect(samples.map((s) => s.text).join("\n")).not.toContain("divorce");
  });
});

describe("the human corpus", () => {
  it("no sample is cut by the new headers (measured: 0 of 469 changed, 0 dropped as too short before and after)", () => {
    const dir = fileURLToPath(new URL("../../evals/corpus/human/", import.meta.url));
    let total = 0;
    let headers = 0;
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".jsonl"))) {
      for (const line of readFileSync(dir + f, "utf8").split("\n")) {
        if (line.trim() === "") continue;
        const { text } = JSON.parse(line) as { text: string };
        total++;
        if (text.split("\n").some((l) => isQuoteHeader(l.trim().toLowerCase()))) headers++;
      }
    }
    expect(total).toBe(469);
    expect(headers).toBe(0);
  });
});
