import { describe, expect, it } from "vitest";
import { detectGreeting, detectSignOff } from "../../src/profile/lines.ts";
import { countSpelling, SPELLING_PAIR_COUNT } from "../../src/profile/spelling.ts";
import { countEmoji, countWords, hasEmoji, splitSentences } from "../../src/profile/text.ts";

describe("splitSentences", () => {
  it("splits plain sentences", () => {
    expect(splitSentences("I went home. Then I slept! Did you? Yes.")).toEqual(["I went home.", "Then I slept!", "Did you?", "Yes."]);
  });

  it("keeps abbreviations together", () => {
    expect(splitSentences("Dr. Smith met Mr. Jones at 5 p.m. today. Fine.")).toEqual(["Dr. Smith met Mr. Jones at 5 p.m. today.", "Fine."]);
    expect(splitSentences("Bring snacks, e.g. crisps, i.e. something light. Thanks.")).toEqual([
      "Bring snacks, e.g. crisps, i.e. something light.",
      "Thanks.",
    ]);
  });

  it("splits after etc. only when a capital follows", () => {
    expect(splitSentences("We sell pens, paper, etc. and more.")).toEqual(["We sell pens, paper, etc. and more."]);
    expect(splitSentences("We sell pens, paper, etc. Then we ship.")).toEqual(["We sell pens, paper, etc.", "Then we ship."]);
  });

  it("keeps decimals, URLs and emails whole", () => {
    expect(splitSentences("It cost 3.5 million. See https://example.com/a.b for more. Mail me at jo@example.co.uk.")).toEqual([
      "It cost 3.5 million.",
      "See https://example.com/a.b for more.",
      "Mail me at jo@example.co.uk.",
    ]);
    expect(splitSentences("Visit www.example.com. Then call.")).toEqual(["Visit www.example.com.", "Then call."]);
  });

  it("does not split after initials", () => {
    expect(splitSentences("I met J. Smith yesterday.")).toEqual(["I met J. Smith yesterday."]);
  });

  it("handles ellipses and mixed punctuation", () => {
    expect(splitSentences("well... maybe. Really?! Yes.")).toEqual(["well... maybe.", "Really?!", "Yes."]);
    expect(splitSentences("Wait... Now go.")).toEqual(["Wait...", "Now go."]);
  });

  it("ends a sentence at a line break and handles quotes", () => {
    expect(splitSentences('Hi Sam,\nThanks for that\n\nShe said "go." Then left.')).toEqual([
      "Hi Sam,",
      "Thanks for that",
      'She said "go."',
      "Then left.",
    ]);
  });

  it("copes with empty text and no final stop", () => {
    expect(splitSentences("")).toEqual([]);
    expect(splitSentences("   \n \n")).toEqual([]);
    expect(splitSentences("no full stop")).toEqual(["no full stop"]);
  });

  it("does not split numbered references", () => {
    expect(splitSentences("See No. 5 on the list. Done.")).toEqual(["See No. 5 on the list.", "Done."]);
  });
});

describe("countWords", () => {
  it("counts words and ignores bare punctuation and emoji", () => {
    expect(countWords("Hello, world - \uD83D\uDC4D ! it's 5 o'clock")).toBe(5);
    expect(countWords("")).toBe(0);
  });
});

describe("emoji", () => {
  it("detects emoji with surrogate pairs", () => {
    expect(hasEmoji("great \uD83D\uDC4D")).toBe(true);
    expect(countEmoji("\uD83D\uDE00\uD83D\uDE00")).toBe(2);
  });

  it("counts a ZWJ family as one emoji", () => {
    const family = "\uD83D\uDC68\u200D\uD83D\uDC69\u200D\uD83D\uDC67";
    expect(hasEmoji(family)).toBe(true);
    expect(countEmoji(`a ${family} b`)).toBe(1);
  });

  it("counts a skin-tone emoji and a flag as one each", () => {
    expect(countEmoji("\uD83D\uDC4D\uD83C\uDFFD")).toBe(1);
    expect(countEmoji("\uD83C\uDDEC\uD83C\uDDE7")).toBe(1);
  });

  it("detects variation-selector emoji", () => {
    expect(hasEmoji("love \u2764\uFE0F")).toBe(true);
  });

  it("does not treat symbols and plain text as emoji", () => {
    expect(hasEmoji("\u00A9 2026 \u2122 \u2192 100% :) ;) <3")).toBe(false);
    expect(hasEmoji("plain text, nothing else")).toBe(false);
    expect(countEmoji("")).toBe(0);
  });
});

describe("detectGreeting", () => {
  it("turns the name into {first_name}", () => {
    expect(detectGreeting("Hi Sam,")).toBe("Hi {first_name},");
    expect(detectGreeting("Hey Priya!")).toBe("Hey {first_name}!");
    expect(detectGreeting("Dear Mr Jones,")).toBe("Dear {first_name},");
    expect(detectGreeting("hey sam,")).toBe("hey {first_name},");
    expect(detectGreeting("Hello Anna-Marie")).toBe("Hello {first_name}");
  });

  it("keeps greetings that have no name", () => {
    expect(detectGreeting("Hey!")).toBe("Hey!");
    expect(detectGreeting("Hi there,")).toBe("Hi there,");
    expect(detectGreeting("Morning all,")).toBe("Morning all,");
    expect(detectGreeting("Hello")).toBe("Hello");
  });

  it("rejects lines that only start like a greeting", () => {
    expect(detectGreeting("Hi Sam, thanks for the note")).toBeUndefined();
    expect(detectGreeting("hi thanks")).toBeUndefined();
    expect(detectGreeting("Hello world of many words here")).toBeUndefined();
    expect(detectGreeting("Thanks for coming")).toBeUndefined();
    expect(detectGreeting("")).toBeUndefined();
  });
});

describe("detectSignOff", () => {
  it("finds a phrase and a name", () => {
    expect(detectSignOff("Body text here.\n\nThanks,\nJamie\n")).toEqual({ text: "Thanks,\nJamie", lines: 2 });
  });

  it("finds three short lines", () => {
    expect(detectSignOff("Body.\nThanks!\nBest,\nJamie")).toEqual({ text: "Thanks!\nBest,\nJamie", lines: 3 });
  });

  it("finds a lone name or a lone phrase after a body", () => {
    expect(detectSignOff("Body text.\nJamie")).toEqual({ text: "Jamie", lines: 1 });
    expect(detectSignOff("Body text.\nCheers")).toEqual({ text: "Cheers", lines: 1 });
  });

  it("is not fooled by a normal last line or a lone line", () => {
    expect(detectSignOff("Body text.\nSee you on Tuesday.")).toBeUndefined();
    expect(detectSignOff("Thanks!")).toBeUndefined();
    expect(detectSignOff("")).toBeUndefined();
  });
});

describe("countSpelling", () => {
  it("has about 60 pairs", () => {
    expect(SPELLING_PAIR_COUNT).toBeGreaterThanOrEqual(60);
  });

  it("counts both varieties, with inflections", () => {
    expect(countSpelling("The colour of the organised centre")).toEqual({ british: 3, american: 0 });
    expect(countSpelling("The color of the organized center, colors, organizing")).toEqual({ british: 0, american: 5 });
    expect(countSpelling("nothing to see")).toEqual({ british: 0, american: 0 });
  });
});
