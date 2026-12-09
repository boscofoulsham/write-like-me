import { describe, expect, it } from "vitest";
import { detectGreeting, detectSignOff } from "../../src/profile/lines.ts";
import { countSpelling, FOR_AMERICAN, FOR_BRITISH, SPELLING_PAIRS } from "../../src/text/spelling.ts";
import { prepare } from "../../src/tells/text.ts";
import {
  countEmoji,
  countWords,
  endsWithSentencePunctuation,
  hasEmoji,
  isListItem,
  isNameLine,
  isSignatureLine,
  isTableRow,
  splitSentences,
  unwrapLines,
} from "../../src/profile/text.ts";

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
    expect(SPELLING_PAIRS.length).toBeGreaterThanOrEqual(60);
  });

  it("counts both varieties, with inflections", () => {
    expect(countSpelling("The colour of the organised centre")).toEqual({ british: 3, american: 0 });
    expect(countSpelling("The color of the organized center, colors, organizing")).toEqual({ british: 0, american: 5 });
    expect(countSpelling("nothing to see")).toEqual({ british: 0, american: 0 });
  });

  it("uses the checker's list: a word counts only where the checker would flag it for the other variety", () => {
    // program, judgment, license and the plural analyses are fine in British writing; dialogue is fine in American.
    expect(countSpelling("program judgment license analyses dialogue")).toEqual({ british: 0, american: 0 });
    for (const american of FOR_BRITISH.keys()) expect(countSpelling(american), american).toEqual({ british: 0, american: 1 });
    for (const british of FOR_AMERICAN.keys()) expect(countSpelling(british), british).toEqual({ british: 1, american: 0 });
    expect(countSpelling("my favourite colours")).toEqual({ british: 2, american: 0 });
  });
});

describe("one sentence splitter for the profile builder and the checker", () => {
  const texts = [
    "We met in Jan. and talked. Fine.",
    "I spoke to I. Then left.",
    "Sam Jr. said yes. Then no.",
    "We moved to the U.K. Then it rained.",
    "See https://example.com/a.b for more. Mail jo@example.co.uk. Thanks",
    "This is a long line that has been hard wrapped by the mail client\nat about seventy characters. Next.",
    "Hi Max,\nThanks for this\n\nSam",
    "well... maybe. Really?! Yes. Wait\u2026 Now go.",
  ];
  for (const text of texts) {
    it(`splits ${JSON.stringify(text.slice(0, 30))} the same way`, () => {
      expect(splitSentences(text)).toEqual(prepare(text).sentences.map((sp) => sp.text));
    });
  }

  it("keeps month abbreviations and the pronoun I right", () => {
    expect(splitSentences("We met in Jan. and talked. Fine.")).toEqual(["We met in Jan. and talked.", "Fine."]);
    expect(splitSentences("It was me and I. Then we left.")).toEqual(["It was me and I.", "Then we left."]);
  });
});

describe("line shapes", () => {
  it("isListItem: numbered, lettered and bulleted lines", () => {
    for (const line of ["1. Price", "12) Lead time", "(3) Cost", "a) Size", "ii) Colour", "- Sample", "* Box", "+ Lid", "\u2022 Carton", "\u2022Carton", "\u2013 Tube"]) {
      expect(isListItem(line), line).toBe(true);
    }
    for (const line of ["3.5 million is a lot", "-- ", "--- ", "*bold* text", "A. Smith said hi", "Price: 1. Size: 2.", "1.5x faster", ""]) {
      expect(isListItem(line), line).toBe(false);
    }
  });

  it("isTableRow: pipes, markdown rules and tabs", () => {
    for (const line of ["| a | b |", "a | b | c", "| --- | --- |", "|:--|--:|", "Size\tColour\tCount", "a\tb\t"]) expect(isTableRow(line), line).toBe(true);
    for (const line of ["either this | or that", "plain text", ""]) expect(isTableRow(line), line).toBe(false);
  });

  it("isSignatureLine: titles, contacts, links, addresses and company details", () => {
    for (const line of [
      "Founder, Northwind Labs",
      "Head of Operations | Northwind",
      "CEO at Northwind",
      "jamie@example.com",
      "example.com | jamie@example.com | [Northwind on the App Store](https://example.com/app)",
      "www.example.com",
      "+44 7700 900123",
      "M: 07700 900123",
      "Tel. 020 7946 0018",
      "Registered office: 1 Example Street, Exampleton, AB1 2CD",
      "Registered in England and Wales",
      "Company number: 01234567",
      "14-16 Example Road",
      "Exampleton EX1 2AB",
      "linkedin.com/in/example",
      "Follow us on Instagram",
    ]) {
      expect(isSignatureLine(line), line).toBe(true);
    }
    for (const line of [
      "Thanks for the notes, they really helped.",
      "P.S. the deck is at example.com/deck",
      "PS: the deck is at example.com",
      "Could you send it to the founder of the shop when you have a minute?",
      "Lead time.",
      "",
    ]) {
      expect(isSignatureLine(line), line).toBe(false);
    }
  });

  it("isNameLine: one to four capitalised words only", () => {
    for (const line of ["Jamie", "Jamie Rowe", "Northwind Labs", "London, UK", "Jamie Rowe.", "Bramble & Co"]) expect(isNameLine(line), line).toBe(true);
    for (const line of ["see you soon", "Thanks for this.", "One Two Three Four Five", "Jamie rowe", ""]) expect(isNameLine(line), line).toBe(false);
  });

  it("endsWithSentencePunctuation allows closing quotes and brackets", () => {
    expect(endsWithSentencePunctuation("Yes.")).toBe(true);
    expect(endsWithSentencePunctuation('He said "yes!"')).toBe(true);
    expect(endsWithSentencePunctuation("(see above.)")).toBe(true);
    expect(endsWithSentencePunctuation("Packaging:")).toBe(false);
    expect(endsWithSentencePunctuation("Lead time")).toBe(false);
  });

  it("unwrapLines joins hard-wrapped prose and list continuations, and keeps blocks apart", () => {
    expect(
      unwrapLines([
        "Thanks so much for sending the notes over, I read them on the",
        "train this morning.",
        "",
        "1. Clone the repo and check that the name is still",
        "free.",
        "2. Publish it.",
        "Short line",
        "Next line",
        "| a | b |",
        "| c | d |",
      ]),
    ).toEqual([
      "Thanks so much for sending the notes over, I read them on the train this morning.",
      "",
      "1. Clone the repo and check that the name is still free.",
      "2. Publish it.",
      "Short line",
      "Next line",
      "| a | b |",
      "| c | d |",
    ]);
  });

  it("unwrapLines does not join a line that ends a sentence", () => {
    expect(unwrapLines(["This is a long line that ends with a full stop and nothing more.", "next one starts lower"])).toEqual([
      "This is a long line that ends with a full stop and nothing more.",
      "next one starts lower",
    ]);
  });
});
