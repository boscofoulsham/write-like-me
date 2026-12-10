import { describe, expect, it } from "vitest";
import {
  around,
  bodyStart,
  excerpt,
  isSentenceInitial,
  lineCol,
  lineStartsOf,
  maskText,
  phraseRegex,
  prepare,
  stripControl,
  wordsOf,
} from "../../src/tells/text.ts";
import { sentenceSpans } from "../../src/text/sentences.ts";

function sentences(text: string): string[] {
  return prepare(text).sentences.map((s) => s.text);
}

describe("splitSentences", () => {
  it("splits on full stops, question marks and exclamation marks", () => {
    expect(sentences("One. Two? Three! Four")).toEqual(["One.", "Two?", "Three!", "Four"]);
  });

  it("keeps e.g., i.e., Mr., Mrs. and Dr. inside the sentence", () => {
    expect(sentences("Bring snacks, e.g. crisps. Then go.")).toEqual(["Bring snacks, e.g. crisps.", "Then go."]);
    expect(sentences("One thing, i.e. the main one. Next.")).toEqual(["One thing, i.e. the main one.", "Next."]);
    expect(sentences("I met Mr. Patel and Dr. Jones today. Great.")).toEqual(["I met Mr. Patel and Dr. Jones today.", "Great."]);
    expect(sentences("Ask Mrs. Smith. She knows.")).toEqual(["Ask Mrs. Smith.", "She knows."]);
  });

  it("ends at U.K. and etc. only when the next word is capitalised", () => {
    expect(sentences("We moved to the U.K. Then it rained.")).toEqual(["We moved to the U.K.", "Then it rained."]);
    expect(sentences("Firms in the U.K. and the U.S. agree.")).toEqual(["Firms in the U.K. and the U.S. agree."]);
    expect(sentences("Pens, paper etc. and a ruler. Done.")).toEqual(["Pens, paper etc. and a ruler.", "Done."]);
    expect(sentences("See you at 10 a.m. tomorrow.")).toEqual(["See you at 10 a.m. tomorrow."]);
  });

  it("does not split decimals, URLs or emails", () => {
    expect(sentences("It grew 1.5 times. Nice.")).toEqual(["It grew 1.5 times.", "Nice."]);
    expect(sentences("Go to https://example.com/a.b?c=1. Then sign up.")).toEqual(["Go to https://example.com/a.b?c=1.", "Then sign up."]);
    expect(sentences("Email jo.smith@example.co.uk. Thanks")).toEqual(["Email jo.smith@example.co.uk.", "Thanks"]);
    expect(sentences("It is on motily.app now. Try it")).toEqual(["It is on motily.app now.", "Try it"]);
  });

  it("treats a single capital as an initial", () => {
    expect(sentences("I spoke to J. Smith about it. Fine.")).toEqual(["I spoke to J. Smith about it.", "Fine."]);
  });

  it("handles ellipses", () => {
    expect(sentences("I was thinking... maybe not. Ok")).toEqual(["I was thinking... maybe not.", "Ok"]);
    expect(sentences("Well... Then what?")).toEqual(["Well...", "Then what?"]);
    expect(sentences("Hmm\u2026 Fine.")).toEqual(["Hmm\u2026", "Fine."]);
  });

  it("keeps closing quotes and brackets with the sentence", () => {
    expect(sentences('He said "go." Then left.')).toEqual(['He said "go."', "Then left."]);
    expect(sentences("(It was fine.) Next one.")).toEqual(["(It was fine.)", "Next one."]);
    expect(sentences("Really?! Yes.")).toEqual(["Really?!", "Yes."]);
  });

  it("splits on line breaks, but joins hard-wrapped lines", () => {
    expect(sentences("Hi Max,\nThanks for this\n\nSam")).toEqual(["Hi Max,", "Thanks for this", "Sam"]);
    const wrapped = "This is a long line that has been hard wrapped by the mail client\nat about seventy characters. Next.";
    expect(sentences(wrapped)).toEqual([
      "This is a long line that has been hard wrapped by the mail client\nat about seventy characters.",
      "Next.",
    ]);
    expect(sentences("short line\nanother line")).toEqual(["short line", "another line"]);
  });

  it("returns nothing for empty or blank text", () => {
    expect(sentenceSpans("")).toEqual([]);
    expect(sentenceSpans("   \n\n \t")).toEqual([]);
  });

  it("gives offsets into the original text", () => {
    const text = "  Hello there. Bye.";
    for (const s of prepare(text).sentences) expect(text.slice(s.start, s.end)).toBe(s.text);
  });

  it("ends at the last character with no terminator", () => {
    expect(sentences("no full stop at the end")).toEqual(["no full stop at the end"]);
  });
});

describe("maskText", () => {
  it("masks placeholders, URLs, emails and domains to same-length runs", () => {
    const text = "Hi {first_name}, see https://x.io/a and me@x.com or motily.app";
    const { masked, placeholders } = maskText(text);
    expect(masked.length).toBe(text.length);
    expect(masked).not.toContain("{");
    expect(masked).not.toContain("@");
    expect(masked).not.toContain("motily");
    expect(placeholders).toEqual([{ start: 3, end: 15, text: "{first_name}" }]);
  });

  it("leaves ordinary text alone", () => {
    expect(maskText("A plain sentence. With 1.5 things.").masked).toBe("A plain sentence. With 1.5 things.");
  });
});

describe("wordsOf", () => {
  it("joins apostrophes and hyphens and lower-cases curly apostrophes", () => {
    expect(wordsOf("I\u2019m a well-known don't-stop person").map((w) => w.lower)).toEqual(["i'm", "a", "well-known", "don't-stop", "person"]);
  });
  it("counts a placeholder as one word after masking", () => {
    expect(prepare("Hey {first_name} there").words).toHaveLength(3);
  });
});

describe("lineCol", () => {
  it("is 1-based in lines and columns", () => {
    const text = "ab\ncd\n\nef";
    const starts = lineStartsOf(text);
    expect(lineCol(starts, 0)).toEqual({ line: 1, column: 1 });
    expect(lineCol(starts, 4)).toEqual({ line: 2, column: 2 });
    expect(lineCol(starts, 7)).toEqual({ line: 4, column: 1 });
    expect(lineCol(starts, text.length)).toEqual({ line: 4, column: 3 });
  });
});

describe("excerpt and stripControl", () => {
  it("strips control and bidi characters and folds line breaks", () => {
    expect(stripControl("a\u0000b\u202ec\u2066d\u200be\ufeff\nf\t\tg")).toBe("abcde f g");
    expect(stripControl("\u001b[31mred")).toBe("[31mred");
  });

  it("caps excerpts at 80 characters", () => {
    const e = excerpt("word ".repeat(40));
    expect(Array.from(e).length).toBeLessThanOrEqual(80);
    expect(e.endsWith("...")).toBe(true);
    expect(excerpt("short")).toBe("short");
  });

  it("does not split a surrogate pair", () => {
    const e = excerpt("\u{1F600}".repeat(100));
    expect(Array.from(e).length).toBe(80);
    expect(e).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])/);
  });

  it("around() stays on one line", () => {
    expect(around("first line\nsecond \u2014 line\nthird", 18, 1)).toBe("second \u2014 line");
  });
});

describe("phraseRegex", () => {
  it("matches whole words, any case, any whitespace and either apostrophe", () => {
    const re = phraseRegex("don't hesitate");
    expect("Please DON\u2019T  hesitate".match(re)?.[0]).toBe("DON\u2019T  hesitate");
    expect(phraseRegex("cat").test("concatenate")).toBe(false);
    expect(phraseRegex("cat").test("a cat.")).toBe(true);
  });
  it("escapes regex characters", () => {
    expect(phraseRegex("a.b (c)").test("a.b (c)")).toBe(true);
    expect(phraseRegex("a.b").test("axb")).toBe(false);
  });
});

describe("bodyStart", () => {
  it("skips greeting lines", () => {
    expect(bodyStart("Hi Max,\nBody")).toBe(7);
    expect(bodyStart("Hey!\n\nBody")).toBe(4);
    expect(bodyStart("{first_name},\nBody")).toBe(13);
    expect(bodyStart("Dear Ms Smith,\nBody")).toBe(14);
  });
  it("does not skip a line that is the body", () => {
    expect(bodyStart("Grocery stores run on thin margins.")).toBe(0);
    expect(bodyStart("\n\nThanks for the call earlier, really helpful.")).toBe(2);
  });
});

describe("isSentenceInitial", () => {
  it("knows the first word after a full stop or line break", () => {
    const s = "Hi. Colour is nice.\nGrey too, and Colour";
    expect(isSentenceInitial(s, 4)).toBe(true);
    expect(isSentenceInitial(s, 20)).toBe(true);
    expect(isSentenceInitial(s, s.lastIndexOf("Colour"))).toBe(false);
    expect(isSentenceInitial(s, 0)).toBe(true);
  });
});
