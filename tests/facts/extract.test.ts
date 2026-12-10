import { describe, expect, it } from "vitest";
import { extractClaims } from "../../src/facts/extract.ts";
import type { ClaimKind } from "../../src/types.ts";

/** "kind:text" for every claim, in order. */
function pairs(draft: string): string[] {
  return extractClaims(draft).map((c) => `${c.kind}:${c.text}`);
}

function texts(draft: string, kind: ClaimKind): string[] {
  return extractClaims(draft)
    .filter((c) => c.kind === kind)
    .map((c) => c.text);
}

describe("numbers", () => {
  it("finds digits with separators and suffixes", () => {
    expect(texts("We had 1,500 sign-ups, then 400+ and 17 more, a 2.5 rating and 3x growth.", "number")).toEqual([
      "1,500",
      "400+",
      "17",
      "2.5",
      "3x",
    ]);
    expect(texts("Over 1500+ people.", "number")).toEqual(["1500+"]);
  });

  it("finds ordinals and magnitudes", () => {
    expect(texts("Our 3rd hire joined, we hit 400k users and 1.5m downloads.", "number")).toEqual(["3rd", "400k", "1.5m"]);
  });

  it("finds number words above ten and any phrase with a magnitude", () => {
    expect(texts("I spent twelve months on it with a hundred testers and two thousand downloads.", "number")).toEqual([
      "twelve",
      "a hundred",
      "two thousand",
    ]);
    expect(texts("Three hundred people came. Twenty-five stayed.", "number")).toEqual(["Three hundred", "Twenty-five"]);
  });

  it("ignores one to ten as words and the pronoun one", () => {
    expect(texts("One of the five things I learnt in two years: no one cares about the first one.", "number")).toEqual([]);
  });

  it("treats rank 1 phrasings as rank claims", () => {
    expect(texts("It was #1 in the category.", "number")).toEqual(["#1"]);
    expect(texts("It hit number 1 on the chart.", "number")).toEqual(["number 1"]);
    expect(texts("It was No. 1 for a week.", "number")).toEqual(["No. 1"]);
    expect(texts("I came first overall.", "number")).toEqual(["came first"]);
    expect(texts("I took first place.", "number")).toEqual(["first place"]);
    expect(texts("I was first in my year for Management.", "number")).toEqual(["first in my year"]);
    expect(texts("She finished top of her class.", "number")).toEqual(["top of her class"]);
  });

  it("does not treat ordinary uses of first, top or number as ranks", () => {
    expect(texts("My first job was great. I got a first in Economics. Top tip: the number of users grew.", "number"))
      .toEqual([]);
    expect(texts("It is my number one priority.", "number")).toEqual([]);
  });

  it("finds vague quantities and multipliers", () => {
    expect(texts("Hundreds of founders tried it and we doubled revenue, a tenfold jump.", "number")).toEqual([
      "Hundreds",
      "doubled",
      "tenfold",
    ]);
  });

  it("skips list markers and identifiers", () => {
    expect(texts("1. Built the app\n2) Shipped it\nWe use 2FA on 4G phones and GPT-4 and COVID-19 tests.", "number"))
      .toEqual([]);
  });

  it("skips idioms like 24/7 and 1:1", () => {
    expect(extractClaims("I'm around 24/7 for a 1:1 chat.")).toEqual([]);
  });
});

describe("money and percentages", () => {
  it("finds money in every common form", () => {
    expect(texts("£170k, $65,000, €2m, 3 million pounds, 75k USD, GBP 400, five grand, US$3bn", "money")).toEqual([
      "£170k",
      "$65,000",
      "€2m",
      "3 million pounds",
      "75k USD",
      "GBP 400",
      "five grand",
      "US$3bn",
    ]);
  });

  it("finds percentages in digits and words", () => {
    expect(texts("60%, 70 percent, eighty per cent and 2.5 per cent", "percent")).toEqual([
      "60%",
      "70 percent",
      "eighty per cent",
      "2.5 per cent",
    ]);
  });
});

describe("dates", () => {
  it("finds day, month and year in common formats", () => {
    expect(
      texts("14 Dec 2026, 15th of December, December 16, 2026, 2026-12-17, 18/12/2026, 3.1.27, March 2026", "date"),
    ).toEqual(["14 Dec 2026", "15th of December", "December 16, 2026", "2026-12-17", "18/12/2026", "3.1.27", "March 2026"]);
  });

  it("finds weekdays, months, years, times and relative dates", () => {
    expect(
      texts(
        "Shall we talk on Tuesday at 10:30 or 3pm? I started in March 2019. In May I moved. Next week works, or in two weeks. I saw it yesterday.",
        "date",
      ),
    ).toEqual(["Tuesday", "10:30", "3pm", "March 2019", "May", "Next week", "in two weeks", "yesterday"]);
    expect(texts("Back in 2019 and again in Q4 2026, then 2019/20.", "date")).toEqual(["2019", "Q4 2026", "2019/20"]);
  });

  it("does not read may or march as a month when lowercase or a verb", () => {
    expect(texts("You may like it. May I ask? We march on.", "date")).toEqual([]);
  });

  it("reads month and weekday names in any case", () => {
    expect(texts("see you friday 9 oct, 7:15pm at the hall", "date")).toEqual(["friday", "9 oct", "7:15pm"]);
    expect(texts("FRIDAY works, or sept 22, or 2nd feb 2028 or april 2027. back in august.", "date")).toEqual([
      "FRIDAY",
      "sept 22",
      "2nd feb 2028",
      "april 2027",
      "august",
    ]);
    // The bare day is no longer read as a number.
    expect(texts("see you friday 9 oct", "number")).toEqual([]);
  });

  it("reads lowercase may and march as months only next to a day number or a weekday", () => {
    expect(texts("on may 12 we can talk. sunday 4 march works. 21 may at 10am is fine. in march 2028 too.", "date"))
      .toEqual(["may 12", "sunday", "4 march", "21 may", "10am", "march 2028"]);
    expect(texts("see you 9 may.", "date")).toEqual(["9 may."]);
    // Verbs, not months.
    expect(texts("these 3 may help, and we march 12 miles. we march on. it may rain.", "date")).toEqual([]);
    expect(texts("these 3 may help, and we march 12 miles.", "number")).toEqual(["3", "12"]);
  });

  it("reads a short weekday only right before a dated day", () => {
    expect(texts("sat 9 oct or Thu, 14 Oct or wed. 20 oct", "date")).toEqual([
      "sat",
      "9 oct",
      "Thu",
      "14 Oct",
      "wed",
      "20 oct",
    ]);
    // Not weekdays: the verb, the star, or a short form with no dated day after it.
    expect(texts("I sat 9 exams. the sun 3 dec. we sat outside in the sun.", "date")).toEqual(["3 dec."]);
    expect(texts("I sat 9 exams.", "number")).toEqual(["9"]);
  });

  it("finds a day on its own after on/by", () => {
    expect(texts("Can we speak on the 14th?", "date")).toEqual(["14th"]);
  });

  it("reads an ordinal next to a weekday or after the as a day of the month, not a number", () => {
    expect(pairs("Tuesday 15th works well for me.")).toEqual(["date:Tuesday", "date:15th"]);
    expect(pairs("Tue the 3rd?")).toEqual(["date:Tue", "date:3rd"]);
    expect(pairs("Friday, 21st at 3pm")).toEqual(["date:Friday", "date:21st", "date:3pm"]);
    expect(pairs("The 15th works.")).toEqual(["date:15th"]);
    expect(pairs("How about the 2nd?")).toEqual(["date:2nd"]);
    expect(pairs("Is the 15th of next month ok?")).toEqual(["date:15th", "date:next month"]);
  });

  it("leaves an ordinal before a noun as a number", () => {
    expect(pairs("It is on the 15th floor.")).toEqual(["number:15th"]);
    expect(pairs("For the 3rd time, in the 21st century.")).toEqual(["number:3rd", "number:21st"]);
    expect(pairs("It is the 2nd-largest app.")).toEqual(["number:2nd"]);
    expect(pairs("I sat the 3rd exam.")).toEqual(["number:3rd"]);
  });
});

describe("phone numbers", () => {
  it("keeps a phone number whole", () => {
    for (const phone of ["+44 7700 900123", "07700 900123", "07700900123", "(0161) 496 0000", "+44 (0)20 7946 0958", "555-123-4567", "(555) 123-4567"]) {
      expect(pairs(`Call me on ${phone} please.`), phone).toEqual([`number:${phone}`]);
    }
  });

  it("does not take dates, sort codes or short numbers", () => {
    expect(pairs("On 04.12.2026 we sold 0800 units, code 02-45-77.")).toEqual([
      "date:04.12.2026",
      "number:0800",
      "number:02-45-77",
    ]);
  });
});

describe("links and emails", () => {
  it("finds urls with and without a scheme", () => {
    expect(
      texts("See https://motily.app/about, github.com/boscofoulsham and www.example.co.uk/x. (motily.app)", "url"),
    ).toEqual(["https://motily.app/about", "github.com/boscofoulsham", "www.example.co.uk/x", "motily.app"]);
  });

  it("does not treat abbreviations or file names as links", () => {
    expect(texts("e.g. this, i.e. that, a.m., README.md, index.ts, Node.js and etc.", "url")).toEqual([]);
  });

  it("finds emails", () => {
    expect(texts("Write to bosco@example.com or mailto:Max.Smith+jobs@north-wind.io.", "email")).toEqual([
      "bosco@example.com",
      "mailto:Max.Smith+jobs@north-wind.io",
    ]);
  });
});

describe("proper nouns", () => {
  it("finds names mid-sentence and multiword names", () => {
    expect(texts("I studied at the University of Oxford and worked at Demuth & Co with Sam Sample.", "proper-noun"))
      .toEqual(["University of Oxford", "Demuth & Co", "Sam Sample"]);
  });

  it("keeps a multiword name at the start of a sentence", () => {
    expect(texts("Northwind Robotics is hiring.", "proper-noun")).toEqual(["Northwind Robotics"]);
  });

  it("skips single capitalised sentence starts and stopwords", () => {
    expect(texts("Thanks for this. Best of luck. Looking forward to it! I think I'm in.", "proper-noun")).toEqual([]);
  });

  it("keeps the greeting name, the sign-off name and names after a greeting word", () => {
    expect(texts("Hi Max,\n\nThanks Priya for the note.\n\nCheers,\nBosco", "proper-noun")).toEqual([
      "Max",
      "Priya",
      "Bosco",
    ]);
  });

  it("keeps a sign-off name followed by a kiss", () => {
    expect(texts("Good times.\n\nBosco x", "proper-noun")).toEqual(["Bosco"]);
  });

  it("ignores file types and Q&A", () => {
    expect(texts("I've attached my CV (PDF). Happy to do a Q&A.", "proper-noun")).toEqual([]);
  });

  it("strips titles and ignores generic greetings", () => {
    expect(texts("Dear Dr Smith,", "proper-noun")).toEqual(["Smith"]);
    expect(texts("Hi all,\nHi Team,\nDear Hiring Manager,", "proper-noun")).toEqual([]);
  });

  it("does not make days or months proper nouns", () => {
    expect(texts("See you Monday. Let's meet on Monday in March.", "proper-noun")).toEqual([]);
    expect(texts("See you Monday.", "date")).toEqual(["Monday"]);
  });

  it("skips text inside placeholders", () => {
    expect(extractClaims("Hey {first_name}, congrats on {Recent Raise} at {{Company Name}}!")).toEqual([]);
  });

  it("keeps a sentence-start name followed by a verb that marks a person", () => {
    expect(texts("Priya suggested I reach out.", "proper-noun")).toEqual(["Priya"]);
  });

  it("drops an ordinary sentence-start word in front of a name", () => {
    expect(texts("Sadly Max couldn't make it.", "proper-noun")).toEqual(["Max"]);
  });

  it("skips the subject line", () => {
    expect(texts("Subject: Quick Question About The Role\n\nHi Max,", "proper-noun")).toEqual(["Max"]);
  });

  it("treats an abbreviation's full stop as mid-sentence", () => {
    expect(texts("Tools I use, e.g. Figma and Notion.", "proper-noun")).toEqual(["Figma", "Notion"]);
  });

  it("keeps camel-case product names and a funding round letter", () => {
    expect(texts("It runs on the iPhone and we closed a Series B.", "proper-noun")).toEqual(["iPhone", "Series B"]);
  });
});

describe("relationships", () => {
  it.each([
    ["As we discussed, here is the deck.", "As we discussed"],
    ["Great to meet you last week.", "Great to meet you"],
    ["Lovely to meet you!", "Lovely to meet you"],
    ["Following our call, I've attached it.", "Following our call"],
    ["You mentioned you're hiring.", "You mentioned"],
    ["As promised, the link.", "As promised"],
    ["We have a mutual friend in Sam.", "mutual friend"],
    ["Sam suggested I reach out.", "suggested I reach out"],
    ["We met at the founder dinner.", "We met"],
    ["Thanks for your time yesterday.", "Thanks for your time yesterday"],
    ["It's been a while since we last spoke.", "since we last spoke"],
    ["Per our conversation, here it is.", "Per our conversation"],
  ])("finds %j", (draft, phrase) => {
    expect(texts(draft, "relationship")).toEqual([phrase]);
  });

  it("does not flag wishes or a closing thank-you", () => {
    expect(texts("It would be great to meet you. Thanks for your time! Good to see you're hiring.", "relationship"))
      .toEqual([]);
  });
});

describe("positions and unicode", () => {
  it("reports UTF-16 offsets and 1-based lines into the original text", () => {
    const draft = "Hi Max,\n\nWe have 400+ users.";
    const claim = extractClaims(draft).find((c) => c.text === "400+");
    expect(claim).toMatchObject({ index: draft.indexOf("400+"), line: 3 });
  });

  it("handles curly quotes, non-breaking spaces and zero-width characters", () => {
    const draft = "Motily\u2019s users love it. We\u2019re at\u00A0£170k and 60\u00A0% with Sam\u200B Sample.";
    const claims = extractClaims(draft);
    expect(claims.map((c) => `${c.kind}:${c.text}`)).toEqual([
      "money:£170k",
      "percent:60\u00A0%",
      "proper-noun:Sam\u200B Sample",
    ]);
    const money = claims[0];
    expect(money && draft.slice(money.index, money.index + money.text.length)).toBe("£170k");
  });

  it("handles euro amounts and accented names", () => {
    expect(pairs("We raised €2m with Jos\u00E9 Mart\u00EDnez.")).toEqual([
      "money:€2m",
      "proper-noun:Jos\u00E9 Mart\u00EDnez",
    ]);
  });

  it("deduplicates repeated claims and keeps the first", () => {
    const claims = extractClaims("Max, I'm emailing Max. We have 1,500 users, yes 1500.");
    expect(claims.map((c) => c.text)).toEqual(["Max", "1,500"]);
  });
});
