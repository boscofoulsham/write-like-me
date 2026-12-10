import { describe, expect, it } from "vitest";
import { dashHits, draftStats } from "../../src/tells/stats.ts";
import { EM, EN } from "./helpers.ts";

describe("draftStats", () => {
  it("counts words, sentences and lengths", () => {
    const s = draftStats("Hi Max,\nI think so. We can't go! Our plan is fine and it works well");
    expect(s.words).toBe(16);
    expect(s.sentences).toBe(4);
    expect(s.longestSentenceWords).toBe(8);
    expect(s.meanSentenceWords).toBe(4);
  });

  it("measures first-person singular and plural rates", () => {
    const s = draftStats("I went. We stayed. My turn. Fine. The US is big.");
    expect(s.sentences).toBe(5);
    expect(s.firstPersonRate).toBe(0.4);
    expect(s.firstPersonPluralRate).toBe(0.2);
    expect(draftStats("Come with us.").firstPersonPluralRate).toBe(1);
  });

  it("counts exclamation marks and dashes", () => {
    const s = draftStats(`Yes!! ${EM} go -- now ${EN} ok. 9 ${EN} 5`);
    expect(s.exclamations).toBe(2);
    expect(s.emDashes).toBe(3);
  });

  it("is all zero for empty text", () => {
    expect(draftStats("")).toEqual({
      words: 0,
      sentences: 0,
      meanSentenceWords: 0,
      longestSentenceWords: 0,
      firstPersonRate: 0,
      firstPersonPluralRate: 0,
      exclamations: 0,
      emDashes: 0,
    });
  });

  it("counts a URL or placeholder as one word", () => {
    expect(draftStats("Hey {first_name}, see https://example.com/a/b.c now").words).toBe(5);
  });
});

describe("dashHits", () => {
  it("finds em dashes, spaced en dashes and spaced double hyphens, but not ranges", () => {
    expect(dashHits(`a${EM}b`)).toEqual([{ index: 1, length: 1 }]);
    expect(dashHits(`a ${EN} b`)).toEqual([{ index: 2, length: 1 }]);
    expect(dashHits("a -- b")).toEqual([{ index: 2, length: 2 }]);
    expect(dashHits(`2019 ${EN} 2020`)).toEqual([]);
    expect(dashHits(`a${EN}b and a-b and a--b`)).toEqual([]);
  });
});
