// The profile may back the person's identity and approved wording, never facts about this message. Samples are
// other messages: their facts belong to those messages.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkFacts } from "../../src/facts/check.ts";
import { PROFILE_SOURCE_NAME, profileFactSource } from "../../src/facts/profile-source.ts";
import { parseProfile } from "../../src/profile/load.ts";
import { VoiceProfile } from "../../src/profile/schema.ts";
import type { FactSource } from "../../src/types.ts";

const profile = VoiceProfile.parse({
  schema: "write-like-me/v1",
  name: "Bosco",
  person: "first",
  spelling: "british",
  register: "warm, informal, direct",
  sentences: { target_words: 14, max_words: 35 },
  punctuation: { exclamation_marks: "sometimes", em_dashes: "never", semicolons: "never", emoji: "never" },
  channels: {
    email: { greeting: "Hi {first_name},", sign_off: "Best,\nBosco", notes: "As we discussed last week, keep it warm. 7,700 founders." },
    "linkedin-note": { greeting: "Hey {first_name},", sign_off: "none" },
  },
  templates: [
    {
      id: "first-business",
      channel: "application-answer",
      when: "Asked about earlier work.",
      text: "Between 16 and 18 I ran a small business called Demuth & Co.",
    },
    { id: "follow-up", channel: "email", when: "After a call.", text: "As we discussed yesterday, here is my CV." },
  ],
  own_phrases: ["bias to action", "next week works"],
  pairs: [{ bad: "We have 9,100 users.", good: "We met at Web Summit last week.", why: "plainer" }],
  samples: [
    { channel: "email", context: "update to an investor", text: "Hi Sam! As we discussed last week, Motily hit 3,200 users on Tuesday." },
  ],
  provenance: { sources: ["paste"], anonymised: true, reviewed_by_person: true, built: "2026-12-09" },
});

// examples/draft.txt, inlined.
const DRAFT = `Hi Priya,

I hope this email finds you well. Grocery stores run on thin margins, and most automation only reaches brand-new warehouses. Robots that plug into existing stores are how it actually gets to the shop floor. I love that it's something people see working every day. As we discussed last week, I'd bring energy, ownership and focus to the role.

Best,
Bosco
`;
const REQUEST: FactSource = { name: "request", text: "Role: operations associate at Northwind Robotics. Recipient: Priya." };

const unsupportedTexts = (draft: string, sources: FactSource[]) => checkFacts(draft, sources).unsupported.map((c) => c.text);
const sourceOf = (draft: string, sources: FactSource[], text: string) =>
  checkFacts(draft, sources).supported.find((s) => s.claim.text === text)?.source;

describe("profileFactSource", () => {
  const { name, text } = profileFactSource(profile);

  it("is named profile", () => {
    expect(name).toBe("profile");
    expect(PROFILE_SOURCE_NAME).toBe("profile");
  });

  it("holds the name, every template, greeting, sign-off and own phrase", () => {
    for (const part of [
      "Bosco",
      "Between 16 and 18 I ran a small business called Demuth & Co.",
      "As we discussed yesterday, here is my CV.",
      "Hi {first_name},",
      "Hey {first_name},",
      "Best,\nBosco",
      "bias to action",
      "next week works",
    ]) {
      expect(text).toContain(part);
    }
  });

  it("leaves out samples, pairs, channel notes, provenance and the word none", () => {
    for (const absent of ["3,200", "Sam", "9,100", "Web Summit", "7,700", "keep it warm", "2026", "paste", "none"]) {
      expect(text).not.toContain(absent);
    }
  });

  it("works on a real profile file", () => {
    const real = parseProfile(readFileSync(new URL("../../voice/bosco.md", import.meta.url), "utf8"), "voice/bosco.md").profile;
    const source = profileFactSource(real);
    expect(source.text).toContain(real.name);
    for (const s of real.samples) expect(source.text).not.toContain(s.text);
  });
});

describe("checkFacts with the profile as a source", () => {
  it("flags As we discussed and last week in examples/draft.txt without the profile", () => {
    expect(unsupportedTexts(DRAFT, [REQUEST])).toEqual(["As we discussed", "last week", "Bosco"]);
  });

  it("still flags As we discussed and last week with the profile, and backs only the sign-off name", () => {
    const sources = [REQUEST, profileFactSource(profile)];
    expect(unsupportedTexts(DRAFT, sources)).toEqual(["As we discussed", "last week"]);
    expect(sourceOf(DRAFT, sources, "Bosco")).toBe("profile");
    expect(sourceOf(DRAFT, sources, "Priya")).toBe("request");
  });

  it("never lets a source named profile back a relationship or a relative date, even the raw profile file", () => {
    const raw = readFileSync(new URL("../../voice/bosco.md", import.meta.url), "utf8");
    const notes = "As we discussed last week. We met yesterday and spoke on Tuesday. Talk next Tuesday.";
    for (const text of [raw, notes]) {
      const out = unsupportedTexts(DRAFT, [REQUEST, { name: "profile", text }]);
      expect(out).toContain("As we discussed");
      expect(out).toContain("last week");
    }
    const draft = "We met yesterday. Shall we talk next Tuesday, or on Friday?";
    const out = unsupportedTexts(draft, [{ name: "profile", text: `${notes} Friday works.` }]);
    expect(out).toEqual(["We met", "yesterday", "next Tuesday", "Friday"]);
  });

  it("does not back a relationship or relative date that sits in a template or own phrase", () => {
    const out = unsupportedTexts("As we discussed yesterday, next week works.", [profileFactSource(profile)]);
    expect(out).toEqual(["As we discussed", "yesterday", "next week"]);
  });

  it("lets another source back what the profile cannot, whatever the order", () => {
    const thread: FactSource = { name: "thread", text: "Priya: as we discussed on our call last week, send your CV." };
    const result = checkFacts(DRAFT, [profileFactSource(profile), REQUEST, thread]);
    expect(result.unsupported).toEqual([]);
    const by = new Map(result.supported.map((s) => [s.claim.text, s.source]));
    expect(by.get("As we discussed")).toBe("thread");
    expect(by.get("last week")).toBe("thread");
    expect(by.get("Bosco")).toBe("profile");
  });

  it("backs a template's literal words", () => {
    const draft = "Between 16 and 18 I ran a small business called Demuth & Co.";
    const sources = [profileFactSource(profile)];
    expect(unsupportedTexts(draft, sources)).toEqual([]);
    expect(sourceOf(draft, sources, "Demuth & Co")).toBe("profile");
    expect(sourceOf(draft, sources, "16")).toBe("profile");
  });

  it("does not back a figure or name that appears only in a profile sample, pair or note", () => {
    const draft = "I built Motily and it hit 3,200 users. We have 9,100 users and 7,700 founders. Built 2026-12-09.";
    const out = unsupportedTexts(draft, [REQUEST, profileFactSource(profile)]);
    expect(out).toEqual(["Motily", "3,200", "9,100", "7,700", "2026-12-09"]);
  });
});
