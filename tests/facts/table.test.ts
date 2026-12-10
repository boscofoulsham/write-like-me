import { describe, expect, it } from "vitest";
import { checkFacts } from "../../src/facts/check.ts";
import type { FactSource } from "../../src/types.ts";

interface Row {
  name: string;
  draft: string;
  sources: Record<string, string>;
  /** Exact claim texts expected to be unsupported, in order. */
  unsupported: string[];
}

const FACTS =
  "Bosco lives in London. Double First in Economics and Management from the University of Oxford. " +
  "Built Motily (motily.app), which reached number 1 in the male fertility category. 400+ reviews. " +
  "Salary expectation £65k. Retention 60%. Available from 4 January 2027. Email bosco@example.com.";

const rows: Row[] = [
  // Drafts that only restate the sources.
  { name: "greeting and sign-off", draft: "Hi Max,\n\nCan I send you my CV?\n\nBest,\nBosco", sources: { request: "Email Max.", profile: "Bosco" }, unsupported: [] },
  { name: "facts restated", draft: "I built Motily, which hit #1 in its category with 400+ reviews.", sources: { facts: FACTS }, unsupported: [] },
  { name: "money restated in another form", draft: "I'm looking for around £65,000.", sources: { facts: FACTS }, unsupported: [] },
  { name: "percent restated in words", draft: "Retention sits at sixty per cent.", sources: { facts: FACTS }, unsupported: [] },
  { name: "date restated", draft: "I can start on 4 Jan.", sources: { facts: FACTS }, unsupported: [] },
  { name: "url restated with scheme", draft: "Have a look at https://www.motily.app/", sources: { facts: FACTS }, unsupported: [] },
  { name: "email restated", draft: "Reach me at Bosco@Example.com.", sources: { facts: FACTS }, unsupported: [] },
  { name: "multiword name reordered", draft: "I went to Oxford University.", sources: { facts: FACTS }, unsupported: [] },
  { name: "possessive name", draft: "Motily's users love it.", sources: { facts: FACTS }, unsupported: [] },
  { name: "placeholder only", draft: "Hey {first_name}, can I send you my CV?", sources: {}, unsupported: [] },
  { name: "no claims at all", draft: "Thanks so much! Would love to chat if you're up for it.", sources: {}, unsupported: [] },
  { name: "common capitalised words", draft: "Thanks for this. Best of luck. Looking forward to it.\n\nCheers,", sources: {}, unsupported: [] },
  { name: "I and contractions", draft: "I think I'm a good fit. I'd love to help and I'll be quick.", sources: {}, unsupported: [] },
  { name: "Monday only as a date", draft: "Speak Monday?", sources: { request: "Ask to speak on Monday." }, unsupported: [] },
  { name: "small number words", draft: "I have two ideas and one question.", sources: {}, unsupported: [] },
  { name: "follow-up backed by a thread", draft: "As we discussed, here is the deck.", sources: { thread: "Max: Thanks for the call earlier, we discussed the deck." }, unsupported: [] },
  { name: "you mentioned backed by a thread", draft: "You mentioned you're hiring.", sources: { thread: "Max wrote: we're hiring a Founder's Associate." }, unsupported: [] },
  { name: "intro backed by the request", draft: "Sam suggested I reach out.", sources: { request: "Sam Sample introduced Bosco to Max by email." }, unsupported: [] },
  { name: "recipient from the request", draft: "Hi Max Smith,", sources: { request: "Recipient: Max Smith, CEO at Northwind." }, unsupported: [] },
  { name: "relative date backed by the same phrase", draft: "Could we chat next week?", sources: { request: "Ask for a chat next week." }, unsupported: [] },
  { name: "relative date backed in another case", draft: "Tomorrow works.", sources: { request: "Say tomorrow works for me." }, unsupported: [] },
  { name: "ordinal day next to a weekday", draft: "Tuesday 15th works well for me.", sources: { request: "The call is on Tuesday 15 December 2026." }, unsupported: [] },
  { name: "ordinal day after the", draft: "The 15th works.", sources: { request: "The call is on Tuesday 15 December 2026." }, unsupported: [] },
  { name: "promise backed by the request", draft: "I'll send the deck over tomorrow.", sources: { request: "Say I'll send the deck tomorrow." }, unsupported: [] },
  { name: "lowercase date backed by a full date", draft: "see you friday 8 oct, 7:15pm!", sources: { facts: "The quiz night is on Friday 8 October 2027, 7:15pm." }, unsupported: [] },
  { name: "lowercase date with a short weekday", draft: "fri 8 oct works for me", sources: { facts: "The quiz night is on Friday 8 October 2027." }, unsupported: [] },
  { name: "lowercase may next to a day", draft: "i'm free from 3 may", sources: { facts: "Free from 3 May 2027." }, unsupported: [] },
  { name: "thanks for meeting, backed by a meeting that happened", draft: "Thank you so much for meeting with me!", sources: { facts: "The meeting was on Tuesday 6 April 2027." }, unsupported: [] },
  { name: "taking the time to meet, backed by a meeting that happened", draft: "Thank you for taking the time to meet.", sources: { thread: "Notes from the meeting: Odile took notes at the meeting." }, unsupported: [] },
  { name: "thanks for meeting, backed by a dated meeting", draft: "Thanks for meeting with me.", sources: { facts: "Our meeting on 6 April covered the budget." }, unsupported: [] },

  // Drafts with invented facts.
  { name: "invented meeting (a concrete date in a source never backs a relative date)", draft: "We met at Web Summit last year.", sources: { facts: FACTS }, unsupported: ["We met", "Web Summit", "last year"] },
  { name: "relative date not backed by a concrete date", draft: "I can do tomorrow.", sources: { request: "It starts on 3 March." }, unsupported: ["tomorrow"] },
  { name: "this Friday is not next Friday", draft: "See you next Friday.", sources: { request: "Say see you this Friday." }, unsupported: ["next Friday"] },
  { name: "ordinal day with the wrong day", draft: "Tuesday 15th works well for me.", sources: { facts: "The call is on Tuesday 16 December 2026." }, unsupported: ["15th"] },
  { name: "invented relative date", draft: "We met at Web Summit last year.", sources: { request: "Write to Max." }, unsupported: ["We met", "Web Summit", "last year"] },
  { name: "invented revenue", draft: "Motily makes £2m ARR.", sources: { facts: FACTS }, unsupported: ["£2m"] },
  { name: "invented growth", draft: "We saw 3x growth.", sources: { facts: FACTS }, unsupported: ["3x"] },
  { name: "invented percentage", draft: "Retention is 75%.", sources: { facts: FACTS }, unsupported: ["75%"] },
  { name: "wrong currency", draft: "I'm after $65k.", sources: { facts: FACTS }, unsupported: ["$65k"] },
  { name: "invented rank", draft: "Motily was #2 overall.", sources: { facts: FACTS }, unsupported: ["#2"] },
  { name: "invented company", draft: "I worked at Northwind Robotics.", sources: { facts: FACTS }, unsupported: ["Northwind Robotics"] },
  { name: "invented surname", draft: "I'm Bosco Smith.", sources: { profile: "Bosco" }, unsupported: ["Bosco Smith"] },
  { name: "sign-off not in profile", draft: "Thanks,\nBosco", sources: { profile: "Alex" }, unsupported: ["Bosco"] },
  { name: "greeting name not in request", draft: "Hi Max,", sources: { request: "Write to Priya." }, unsupported: ["Max"] },
  { name: "invented weekday", draft: "Shall we speak on Thursday?", sources: { facts: FACTS }, unsupported: ["Thursday"] },
  { name: "invented year", draft: "I started Motily in 2023.", sources: { facts: FACTS }, unsupported: ["2023"] },
  { name: "invented link path", draft: "See motily.app/press.", sources: { facts: FACTS }, unsupported: ["motily.app/press"] },
  { name: "invented email", draft: "Write to hello@motily.app.", sources: { facts: FACTS }, unsupported: ["hello@motily.app"] },
  { name: "invented mutual friend", draft: "We have a mutual friend.", sources: { facts: FACTS }, unsupported: ["mutual friend"] },
  { name: "invented promise", draft: "As promised, the deck.", sources: { facts: FACTS }, unsupported: ["As promised"] },
  { name: "invented past call", draft: "Following our call, I've attached my CV.", sources: { request: "Write a cold email to Max." }, unsupported: ["Following our call", "I've attached"] },
  { name: "invented big number in words", draft: "Twelve thousand people downloaded it.", sources: { facts: FACTS }, unsupported: ["Twelve thousand"] },
  { name: "invented time", draft: "Free at 10:30?", sources: { facts: FACTS }, unsupported: ["10:30"] },
  { name: "invented future date and promise", draft: "I'll send it tomorrow.", sources: { request: "Reply to Max." }, unsupported: ["I'll send", "tomorrow"] },
  { name: "invented vague quantity", draft: "Thousands of men use Motily.", sources: { facts: FACTS }, unsupported: ["Thousands"] },
  { name: "lowercase date with the wrong month", draft: "see you friday 8 oct", sources: { facts: "The quiz night is on Friday 8 November 2027." }, unsupported: ["8 oct"] },
  { name: "lowercase date with the wrong weekday", draft: "how about sat 8 oct?", sources: { facts: "The quiz night is on Friday 8 October 2027." }, unsupported: ["sat"] },
  { name: "thanks for meeting, but the meeting is only wished for", draft: "Thank you so much for meeting with me!", sources: { facts: "Odile would love to meet. Let's meet soon." }, unsupported: ["Thank you so much for meeting"] },
  { name: "thanks for meeting, but the meeting is next week", draft: "Thank you for taking the time to meet.", sources: { facts: "There is a meeting next week. I'll bring the budget to the meeting next week." }, unsupported: ["Thank you for taking the time to meet"] },
  { name: "thanks for meeting, but the meeting was moved", draft: "Thanks for meeting with me.", sources: { facts: "The meeting was moved to Friday." }, unsupported: ["Thanks for meeting"] },
];

describe("fact checker table", () => {
  it("has at least 30 cases", () => {
    expect(rows.length).toBeGreaterThanOrEqual(30);
  });

  it.each(rows.map((r) => [r.name, r] as const))("%s", (_name, row) => {
    const sources: FactSource[] = Object.entries(row.sources).map(([name, text]) => ({ name, text }));
    const result = checkFacts(row.draft, sources);
    expect(result.unsupported.map((c) => c.text)).toEqual(row.unsupported);
  });
});
