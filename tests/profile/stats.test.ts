import { describe, expect, it } from "vitest";
import type { RawSample } from "../../src/types.ts";
import type { Channel } from "../../src/profile/schema.ts";
import { styleStats } from "../../src/profile/stats.ts";

let n = 0;
function s(text: string, channel: Channel = "email"): RawSample {
  n++;
  return { id: `s${n}`, source: "paste", channel, text };
}
/** count samples with the mark and count without */
function mixed(withMark: number, without: number, mark: string, channel: Channel = "email"): RawSample[] {
  return [
    ...Array.from({ length: withMark }, (_, i) => s(`Sample number ${i} ${mark} ok`, channel)),
    ...Array.from({ length: without }, (_, i) => s(`Plain sample number ${i} ok`, channel)),
  ];
}

describe("frequencies", () => {
  it("exclamation marks: 6 of 10 is often", () => {
    expect(styleStats(mixed(6, 4, "!")).punctuation.exclamation_marks).toBe("often");
  });

  it("covers every threshold edge", () => {
    const f = (a: number, b: number) => styleStats(mixed(a, b, "!")).punctuation.exclamation_marks;
    expect(f(0, 10)).toBe("never");
    expect(f(1, 9)).toBe("rarely"); // 10%
    expect(f(14, 86)).toBe("rarely"); // 14%
    expect(f(15, 85)).toBe("sometimes"); // exactly 15%
    expect(f(4, 6)).toBe("sometimes"); // 40%
    expect(f(49, 51)).toBe("sometimes");
    expect(f(5, 5)).toBe("often"); // exactly 50%
    expect(f(10, 0)).toBe("often");
  });

  it("counts a sample once however many marks it has", () => {
    const samples = [s("Wow!!! Great!!! Yes!!!"), ...Array.from({ length: 9 }, () => s("Fine."))];
    expect(styleStats(samples).punctuation.exclamation_marks).toBe("rarely");
  });

  it("uses the same thresholds for semicolons and emoji", () => {
    expect(styleStats(mixed(6, 4, ";")).punctuation.semicolons).toBe("often");
    expect(styleStats(mixed(2, 8, ";")).punctuation.semicolons).toBe("sometimes");
    expect(styleStats(mixed(6, 4, "\uD83D\uDC4D")).punctuation.emoji).toBe("often");
    expect(styleStats(mixed(1, 9, "\uD83D\uDC4D")).punctuation.emoji).toBe("rarely");
    expect(styleStats(mixed(0, 9, "x")).punctuation.emoji).toBe("never");
  });

  it("does not count a winking smiley as a semicolon", () => {
    expect(styleStats([s("see you soon ;)"), s("ok ;-) bye")]).punctuation.semicolons).toBe("never");
  });

  it("detects emoji built from surrogate pairs and ZWJ sequences", () => {
    const family = "\uD83D\uDC68\u200D\uD83D\uDC69\u200D\uD83D\uDC67";
    const stats = styleStats([s(`Home ${family}`), s("Flag \uD83C\uDDEC\uD83C\uDDE7"), s("Thumbs \uD83D\uDC4D\uD83C\uDFFD"), s("Plain text \u00A9 \u2122")]);
    expect(stats.punctuation.emoji).toBe("often"); // 3 of 4
  });

  it("em dashes: allowed when any sample has a dash or a spaced en dash", () => {
    expect(styleStats([s("Fine."), s("Well \u2014 yes.")]).punctuation.em_dashes).toBe("allowed");
    expect(styleStats([s("Fine."), s("Well \u2013 yes.")]).punctuation.em_dashes).toBe("allowed");
    expect(styleStats([s("Fine."), s("Pages 10\u201312 and a-b.")]).punctuation.em_dashes).toBe("never");
  });
});

describe("sentence length", () => {
  const sentence = (words: number) => Array(words).fill("word").join(" ") + ".";
  const lengths = [2, 4, 4, 6, 8, 10, 12, 14, 16, 40];

  it("uses the median for the target and the 90th percentile for the maximum", () => {
    const stats = styleStats([s(lengths.map(sentence).join(" "))]);
    expect(stats.sentences).toEqual({ target_words: 9, max_words: 16 });
  });

  it("measures across samples and leaves greeting and sign-off out", () => {
    const text = `Hi Sam,\n\n${sentence(6)} ${sentence(6)} ${sentence(6)}\n\nThanks,\nJamie`;
    const stats = styleStats([s(text), s(text)]);
    expect(stats.sentences).toEqual({ target_words: 6, max_words: 6 });
  });

  it("keeps max at least target", () => {
    const stats = styleStats([s(Array(5).fill(sentence(5)).join(" "))]);
    expect(stats.sentences).toEqual({ target_words: 5, max_words: 5 });
  });

  it("does not break sentences at abbreviations or decimals", () => {
    const stats = styleStats([s(Array(5).fill("Dr. Lee paid 3.5 million at 5 p.m. today.").join(" "))]);
    expect(stats.sentences.target_words).toBe(9);
  });

  it("keeps the defaults with fewer than five prose sentences", () => {
    expect(styleStats([s(Array(4).fill(sentence(7)).join(" "))]).sentences).toEqual({ target_words: 12, max_words: 20 });
    expect(styleStats([s(Array(5).fill(sentence(7)).join(" "))]).sentences).toEqual({ target_words: 7, max_words: 7 });
  });

  it("measures prose only: list items, tables, labels and signatures are left out", () => {
    const prose = `${sentence(10)} ${sentence(10)}`;
    const text = [
      "Hi Sam,",
      "",
      prose,
      "Answers to your questions below:",
      "",
      "1. Price per unit.",
      "2) Lead time",
      "- Sample cost",
      "* Packaging options and inserts",
      "\u2022 Delivery terms",
      "",
      "| Item | Price | Qty |",
      "| --- | --- | --- |",
      "| Tubes | {number} | {number} |",
      "Size\tColour\tCount",
      "",
      "Lead time",
      "Packaging:",
      "",
      `${sentence(10)} ${sentence(10)}`,
      "",
      "Best regards,",
      "Jamie",
      "",
      "Jamie Rowe",
      "Founder, Northwind Labs",
      "jamie@example.com",
      "example.com | jamie@example.com | [Northwind on the App Store](https://example.com/app)",
      "Registered office: 1 Example Street, Exampleton, AB1 2CD",
    ].join("\n");
    const stats = styleStats([s(text)]);
    // Four ten-word sentences and the five-word line ending in a colon: the median is ten.
    expect(stats.sentences.target_words).toBe(10);
    expect(stats.sentences.max_words).toBe(10);
  });

  it("joins hard-wrapped lines before splitting sentences", () => {
    const wrapped = [
      "Thanks so much for sending the notes over, I read them on the",
      "train this morning and they were really helpful for the plan.",
      "I think we should keep the first part as it is and move the",
      "second part to next week so the team has time to look at it.",
      "Let me know what you think and I will update the doc tonight.",
      "Happy to talk it through on a call if that is easier for you.",
      "Speak soon and thanks again for all the help with this one.",
    ].join("\n");
    const stats = styleStats([s(wrapped)]);
    expect(stats.sentences.target_words).toBeGreaterThanOrEqual(12);
  });

  it("treats a wrapped list item's continuation as part of the list", () => {
    const text = [
      "1. Clone the repo and check that the package name is still free on the",
      "registry before you publish anything at all.",
      "2. Publish it from the shared account.",
      "3. Make the repo public.",
      "4. Add it to the calendar.",
    ].join("\n");
    expect(styleStats([s(text)]).sentences).toEqual({ target_words: 12, max_words: 20 });
  });
});

describe("spelling", () => {
  it("is british with three or more british hits", () => {
    expect(styleStats([s("The colour was nice. I organised the centre.")]).spelling).toBe("british");
  });

  it("is american with three or more american hits", () => {
    expect(styleStats([s("The color was nice."), s("I organized the center.")]).spelling).toBe("american");
  });

  it("is unknown with fewer than three hits", () => {
    expect(styleStats([s("The colour was nice."), s("A centre.")]).spelling).toBe("unknown");
  });

  it("is unknown on a tie", () => {
    expect(styleStats([s("colour centre organise color center organize")]).spelling).toBe("unknown");
  });

  it("goes with the majority when mixed", () => {
    expect(styleStats([s("colour centre organise realise color")]).spelling).toBe("british");
  });
});

describe("lowercase channels", () => {
  const lower = (c: Channel, k: number) => Array.from({ length: k }, (_, i) => s(`hey, sounds good. see you at ${i}`, c));

  it("needs at least three samples", () => {
    expect(styleStats([...lower("dm", 2)]).lowercase_channels).toEqual([]);
    expect(styleStats([...lower("dm", 3)]).lowercase_channels).toEqual(["dm"]);
  });

  it("needs 80 percent of samples with no sentence-start capital", () => {
    const four = [...lower("post", 4), s("Capitalised start. Yes.", "post")];
    expect(styleStats(four).lowercase_channels).toEqual(["post"]);
    const three = [...lower("post", 3), s("Capitalised start.", "post"), s("Another one.", "post")];
    expect(styleStats(three).lowercase_channels).toEqual([]);
  });

  it("ignores capitals that are not at a sentence start", () => {
    const samples = Array.from({ length: 3 }, () => s("met Sam in London. then left", "dm"));
    expect(styleStats(samples).lowercase_channels).toEqual(["dm"]);
  });

  it("treats a capital I at a sentence start as a capital", () => {
    const samples = Array.from({ length: 3 }, () => s("ok. I think so", "dm"));
    expect(styleStats(samples).lowercase_channels).toEqual([]);
  });

  it("judges each channel separately", () => {
    const samples = [...lower("dm", 3), ...Array.from({ length: 3 }, () => s("Hello. Fine.", "email"))];
    expect(styleStats(samples).lowercase_channels).toEqual(["dm"]);
  });
});

describe("greetings and sign-offs", () => {
  const email = (name: string, sign: string) => s(`Hi ${name},\n\nThe notes are attached for review.\n\n${sign}`);

  it("keeps the most common greeting and sign-off when seen in two samples", () => {
    const stats = styleStats([email("Priya", "Thanks,\nJamie"), email("Tom", "Thanks,\nJamie"), email("Ana", "Best,\nJamie")]);
    expect(stats.channels.email).toEqual({ greeting: "Hi {first_name},", sign_off: "Thanks,\nJamie" });
  });

  it("drops a greeting or sign-off seen once", () => {
    const stats = styleStats([email("Priya", "Thanks,\nJamie"), email("Tom", "Best,\nJamie")]);
    expect(stats.channels.email).toEqual({ greeting: "Hi {first_name}," });
    const single = styleStats([email("Priya", "Thanks,\nJamie")]);
    expect(single.channels).toEqual({});
  });

  it("works per channel", () => {
    const dm = (name: string) => s(`Hey ${name}!\nsee you there`, "dm");
    const stats = styleStats([dm("Al"), dm("Bo"), email("Cy", "Cheers,\nJamie")]);
    expect(stats.channels.dm).toEqual({ greeting: "Hey {first_name}!" });
    expect(stats.channels.email).toBeUndefined();
  });

  it("handles samples that are only a greeting", () => {
    const stats = styleStats([s("Hi Sam,"), s("Hi Tom,"), s("Hi Ann,")]);
    expect(stats.channels.email).toEqual({ greeting: "Hi {first_name}," });
    expect(stats.sentences).toEqual({ target_words: 12, max_words: 20 });
    expect(stats.firstPersonRate).toBe(0);
  });
});

describe("own phrases", () => {
  it("finds phrases used in three different samples and drops sub-phrases with the same count", () => {
    const stats = styleStats([
      s("Happy to chat about it."),
      s("I'm happy to chat soon."),
      s("Always happy to chat."),
      s("Happy to help."),
    ]);
    // "happy to" is in four samples, "happy to chat" in three, "to chat" is inside "happy to chat" at the same count.
    expect(stats.own_phrases).toEqual(["happy to", "happy to chat"]);
  });

  it("needs three different samples, not three uses in one", () => {
    const stats = styleStats([s("Sounds good. Sounds good. Sounds good."), s("Sounds good.")]);
    expect(stats.own_phrases).toEqual([]);
  });

  it("excludes phrases made only of stopwords", () => {
    const stats = styleStats([s("Because of the rain."), s("A map of the world."), s("The end of the road.")]);
    expect(stats.own_phrases).toEqual([]);
  });

  it("does not cross sentence or comma boundaries and ignores greetings", () => {
    const stats = styleStats([s("Hi Sam,\nRight, then. Next"), s("Hi Sam,\nSure, then. Later"), s("Hi Sam,\nWell, then. Soon")]);
    expect(stats.own_phrases).toEqual([]);
  });

  it("returns at most 15, most frequent first", () => {
    const words = Array.from({ length: 20 }, (_, i) => `alpha${String.fromCharCode(97 + i)} beta${String.fromCharCode(97 + i)}`);
    const text = words.join(", ");
    const stats = styleStats([s(text), s(text), s(text), s(`${words[0]}, extra`), s(`${words[0]}, more`)]);
    expect(stats.own_phrases).toHaveLength(15);
    expect(stats.own_phrases[0]).toBe("alphaa betaa");
  });
});

describe("first person rate", () => {
  it("is the share of sentences with I, me or my", () => {
    const stats = styleStats([s("I like it. It is fine. Tell me more. The cat sat. My turn. We go. I'm in. Done.")]);
    expect(stats.firstPersonRate).toBe(0.5);
  });

  it("does not match inside other words", () => {
    expect(styleStats([s("It is mine to give. Time is tight. Mighty fine.")]).firstPersonRate).toBe(0.333);
  });
});

describe("edge cases", () => {
  it("copes with no samples", () => {
    expect(styleStats([])).toEqual({
      sampleCount: 0,
      sentences: { target_words: 12, max_words: 20 },
      punctuation: { exclamation_marks: "never", em_dashes: "never", semicolons: "never", emoji: "never" },
      spelling: "unknown",
      lowercase_channels: [],
      channels: {},
      own_phrases: [],
      firstPersonRate: 0,
    });
  });

  it("copes with one sample", () => {
    const stats = styleStats([s("I think so! It is 3 words. Really nice colour.")]);
    expect(stats.sampleCount).toBe(1);
    expect(stats.punctuation.exclamation_marks).toBe("often");
    // Three sentences are too few to measure.
    expect(stats.sentences).toEqual({ target_words: 12, max_words: 20 });
    expect(stats.spelling).toBe("unknown");
    expect(stats.channels).toEqual({});
    expect(stats.own_phrases).toEqual([]);
  });

  it("copes with empty and whitespace-only samples", () => {
    const stats = styleStats([s(""), s("   \n "), s("\uD83D\uDC4D")]);
    expect(stats.sampleCount).toBe(3);
    expect(stats.sentences).toEqual({ target_words: 12, max_words: 20 });
    expect(stats.lowercase_channels).toEqual([]);
  });

  it("is pure: the same input gives the same output and the input is not changed", () => {
    const input = [s("Hi Sam,\nI like it! Thanks,\nJamie"), s("Hey.")];
    const copy = structuredClone(input);
    expect(styleStats(input)).toEqual(styleStats(input));
    expect(input).toEqual(copy);
  });
});

describe("greeting detection after anonymisation", () => {
  it("reads 'Hi {name},' as a greeting, so anonymised samples still teach the greeting", async () => {
    const { detectGreeting } = await import("../../src/profile/lines.ts");
    expect(detectGreeting("Hi {name},")).toBe("Hi {first_name},");
    expect(detectGreeting("Dear {name}")).toBe("Dear {first_name}");
  });
});

// Second review: the email pattern in phrase finding had no lookbehind, so a long run of word characters with no "@"
// was scanned once per character (quadratic). A 1 MB sample took minutes.
describe("styleStats: run time", () => {
  it.each([
    ["one long word", "a".repeat(1_000_000)],
    ["dots", "a.".repeat(500_000)],
    ["plus signs", "+a".repeat(500_000)],
  ])("measures a 1 MB sample (%s) in under five seconds", (_label, text) => {
    // About 0.3 s locally; the quadratic version took minutes. The margin is for slow shared CI runners.
    const start = performance.now();
    styleStats([s(text)]);
    expect(performance.now() - start).toBeLessThan(5000);
  });

  it("still leaves email addresses out of own phrases", () => {
    const text = "Drop me a line at sam.smith+x@example.com any time you like.";
    const stats = styleStats([s(text), s(text), s(text)]);
    expect(stats.own_phrases.join(" ")).not.toMatch(/example|smith/);
  });
});
