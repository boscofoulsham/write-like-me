import { describe, expect, it } from "vitest";
import { checkFacts } from "../../src/facts/check.ts";
import {
  monthIndex,
  normaliseEmail,
  normaliseNameToken,
  normaliseUrl,
  numberKey,
  parseNumberWords,
  prepare,
  relativeKey,
  timeKey,
  weekdayOf,
} from "../../src/facts/normalise.ts";

/** True when the draft's only claims are all backed by the one source. */
function backs(source: string, draft: string): boolean {
  const r = checkFacts(draft, [{ name: "s", text: source }]);
  return r.claims.length > 0 && r.unsupported.length === 0;
}

describe("normalise helpers", () => {
  it("parses number words", () => {
    expect(parseNumberWords("three hundred and fifty")).toBe(350);
    expect(parseNumberWords("twenty-five")).toBe(25);
    expect(parseNumberWords("a million")).toBe(1e6);
    expect(parseNumberWords("two thousand four hundred")).toBe(2400);
    expect(parseNumberWords("sixty")).toBe(60);
    expect(parseNumberWords("nothing here")).toBeNull();
  });

  it("gives stable number keys", () => {
    expect(numberKey(1500)).toBe("1500");
    expect(numberKey(1.5e3)).toBe("1500");
    expect(numberKey(2.5)).toBe("2.5");
    expect(numberKey(0.1 + 0.2)).toBe("0.3");
  });

  it("normalises urls, emails and name tokens", () => {
    expect(normaliseUrl("HTTPS://www.Motily.app/")).toBe("motily.app");
    expect(normaliseUrl("github.com/boscofoulsham//")).toBe("github.com/boscofoulsham");
    expect(normaliseEmail("mailto:Bosco@Example.com")).toBe("bosco@example.com");
    expect(normaliseNameToken("Motily's")).toBe("motily");
    expect(normaliseNameToken("Jose\u0301")).toBe("jos\u00E9");
  });

  it("normalises dates and times", () => {
    expect(monthIndex("Sept")).toBe(9);
    expect(monthIndex("Dec.")).toBe(12);
    expect(relativeKey("In two  Weeks")).toBe(relativeKey("in 2 weeks"));
    expect(relativeKey("in a week")).toBe("in 1 week");
    expect(timeKey(15, 0)).toBe(timeKey(3, 0));
    expect(weekdayOf(2026, 12, 8)).toBe(2);
    expect(weekdayOf(2026, 2, 30)).toBe(-1);
  });

  it("prepares text with an index map back to the original", () => {
    const p = prepare("a\u200Bb\u2019c\r\nd");
    expect(p.text).toBe("ab'c\nd");
    expect(Array.from(p.map)).toEqual([0, 2, 3, 4, 5, 7, 8]);
  });
});

describe("equivalent claims match", () => {
  it.each([
    ["£170,000", "Salary around £170k."],
    ["£170k", "Salary around £170,000."],
    ["170k", "Salary around £170k."],
    ["salary of 170,000", "Salary around £170k."],
    ["$65,000", "Paid 65k USD."],
    ["2 million pounds", "We raised £2m."],
    ["two million pounds", "We raised £2m."],
    ["1,500+ users", "We have 1500 users."],
    ["1500", "We have 1,500+ users."],
    ["60%", "Retention is sixty per cent."],
    ["60 percent", "Retention is 60%."],
    ["number 1 in the category", "We were #1 on the chart."],
    ["No. 1 in the UK", "We hit number one on the chart."],
    ["came first in his year", "I was first in my year."],
    ["top of the class", "It reached #1 in the charts."],
    ["five years", "I spent 5 years there."],
    ["tripled revenue", "Revenue went up 3x."],
    ["3 times bigger", "Revenue grew 3x."],
    ["Motily's growth", "I built Motily."],
    ["MOTILY", "I built Motily."],
    ["University of Oxford", "I went to Oxford University."],
    ["https://www.motily.app/", "See motily.app."],
    ["motily.app", "See https://motily.app/."],
    ["BOSCO@example.com", "Email bosco@example.com."],
    ["14 December 2026", "Free on 14th Dec."],
    ["Dec 14", "Free on 14 December 2026."],
    ["Tuesday 8 December 2026", "See you on Tuesday."],
    ["8 December 2026", "See you on Tuesday."],
    ["next week", "Next week works."],
    ["See you NEXT WEEK", "Can you do next week?"],
    ["The call is on Tuesday 15 December 2026.", "Tuesday 15th works well for me."],
    ["The call is on Tuesday 15 December 2026.", "The 15th works."],
    ["The call is on 15 December 2026.", "Tue the 15th?"],
    ["Call me on +44 7700 900123.", "My number is 07700 900123."],
    ["3pm", "Call at 15:00."],
    ["March 2026", "Since March things have moved."],
    ["14 March 2026", "Since March 2026 things have moved."],
    ["on 14 December", "Free on 14 December 2026."],
    ["Q4", "Launching in Q4 2026."],
    ["Q4 2026", "Launching in Q4."],
    ["2019 to 2021", "I was there 2019-21."],
    ["I messaged 300 founders", "Hundreds of founders replied."],
    ["hundreds of founders", "Hundreds of founders replied."],
  ])("source %j backs draft %j", (source, draft) => {
    expect(backs(source, draft)).toBe(true);
  });
});

describe("different claims do not match", () => {
  it.each([
    ["£170k", "Salary around $170k."],
    ["£170k", "Salary around £175k."],
    ["60%", "We have 60 users."],
    ["60 users", "Retention is 60%."],
    ["came first in his year", "We were #2 on the chart."],
    ["1 week's notice", "We were #1 on the chart."],
    ["number 1", "Revenue grew 1x."],
    ["3x growth", "We have 3 people."],
    ["14 December 2025", "Free on 14 December 2026."],
    ["14 December", "Free on 15 December."],
    ["March 2025", "Since March 2026 things have moved."],
    ["Q3 2026", "Launching in Q4."],
    ["github.com/boscofoulsham", "See github.com/boscofoulsham/secret-repo."],
    ["Sam", "Thanks Sam Sample."],
    ["Oxford", "I went to Cambridge."],
    ["last week", "Can you do next week?"],
    ["9 December 2026", "Can you do next week?"],
    ["It starts on 3 March.", "Tomorrow works."],
    ["See you this Friday.", "See you next Friday."],
    ["See you Friday 12 December 2026.", "See you next Friday."],
    ["The call is on 16 December 2026.", "Tuesday 15th works well for me."],
    ["The call is on 15 November 2026.", "The 15th of December works."],
    ["Call me on 07700 900123.", "My number is 07700 900124."],
    ["dozens of founders", "Thousands of founders use it."],
    ["hundreds of founders", "I messaged 300 founders."],
  ])("source %j does not back draft %j", (source, draft) => {
    expect(backs(source, draft)).toBe(false);
  });
});
