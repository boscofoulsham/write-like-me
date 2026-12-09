// End to end: every fixture through the readers and buildProfileDraft (the real export, with styleStats mocked
// because it is built separately). Nothing identifying from the fixtures may reach the profile, the body, the review
// notes or any sample handed to styleStats.
import { describe, expect, it, vi } from "vitest";
import type { RawSample } from "../../src/types.ts";
import { fakeStats } from "./helpers.ts";

const seen: RawSample[][] = [];
vi.mock("../../src/profile/stats.ts", () => ({
  styleStats: (samples: RawSample[]) => {
    seen.push(samples);
    return fakeStats(samples);
  },
}));

const { buildProfileDraft } = await import("../../src/onboarding/build.ts");
const { readGmailJson, readLinkedInExport, readMbox, readMemory, readPaste } = await import("../../src/onboarding/sources/index.ts");
const { VoiceProfile } = await import("../../src/profile/schema.ts");
const { FIXTURE_NAMES, ME, ME_NAME, SELF, fixture } = await import("./helpers.ts");

function allSamples(): RawSample[] {
  return [
    ...readGmailJson(fixture("gmail-sent.json"), ME),
    ...readMbox(fixture("takeout-sent.mbox"), ME),
    ...readLinkedInExport({ messagesCsv: fixture("linkedin/messages.csv"), sharesCsv: fixture("linkedin/Shares.csv") }, ME_NAME),
    ...readMemory(fixture("memory.md"), "commonplace"),
    ...readPaste(fixture("paste.txt")),
  ];
}

/** Emails, links, phone numbers and figures that appear anywhere in the raw fixtures. */
function fixtureSecrets(): string[] {
  const raw = [
    fixture("gmail-sent.json"),
    fixture("takeout-sent.mbox"),
    fixture("linkedin/messages.csv"),
    fixture("linkedin/Shares.csv"),
    fixture("memory.md"),
    fixture("paste.txt"),
  ].join("\n");
  const found = new Set<string>();
  for (const m of raw.matchAll(/[A-Za-z0-9._+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){1,5}/g)) found.add(m[0].toLowerCase());
  for (const m of raw.matchAll(/(?:www\.)?example\.(?:com|org)(?:\/[\w-]{1,80})?/g)) found.add(m[0].toLowerCase());
  for (const m of raw.matchAll(/linkedin\.com\/in\/[\w-]{1,80}/g)) found.add(m[0].toLowerCase());
  for (const p of ["07700 900123", "07700 900456", "07700 900789", "7946 0958", "010-0199", "EC1A 1BB", "12-34-56"]) found.add(p.toLowerCase());
  return [...found];
}

function assertNoLeaks(text: string, label: string) {
  const lower = text.toLowerCase();
  for (const secret of fixtureSecrets()) {
    expect(lower.includes(secret), `${label} leaks ${secret}`).toBe(false);
  }
  for (const name of FIXTURE_NAMES) {
    expect(new RegExp(`\\b${name}\\b`, "i").test(text), `${label} leaks the name ${name}`).toBe(false);
  }
  expect(/\d{3}/.test(text), `${label} has a figure with three or more digits`).toBe(false);
  expect(/\d[,.]\d{3}/.test(text), `${label} has a figure with a thousands separator`).toBe(false);
  expect(/[\u00A3$\u20AC]\s?\d/.test(text), `${label} has a money figure`).toBe(false);
  expect(/\d\s?%/.test(text), `${label} has a percentage`).toBe(false);
  expect(/@[A-Za-z0-9]/.test(text), `${label} has an email or handle`).toBe(false);
  expect(/https?:|www\./i.test(text), `${label} has a link`).toBe(false);
}

describe("end to end from fixtures", () => {
  for (const knownNames of [[], FIXTURE_NAMES.map((n) => (["Fernhill", "Larkspur", "Bramble", "Quillon", "Ostara", "Northwind"].includes(n) ? `company:${n}` : n))]) {
    const label = knownNames.length ? "with knownNames" : "without knownNames";
    it(`builds a profile with no identifying details (${label})`, () => {
      seen.length = 0;
      const samples = allSamples();
      expect(samples.length).toBeGreaterThan(20);
      const result = buildProfileDraft({ name: "Jamie", samples, selfNames: SELF, knownNames, today: "2026-12-09" });
      expect(() => VoiceProfile.parse(result.profile)).not.toThrow();
      expect(result.profile.samples.length).toBe(12);
      expect(result.profile.provenance.sources).toEqual(["gmail", "linkedin", "memory", "paste"]);
      // provenance.built is a date (digits by design); everything else is checked.
      const { provenance, ...rest } = result.profile;
      expect(provenance).toEqual({ sources: ["gmail", "linkedin", "memory", "paste"], anonymised: true, reviewed_by_person: false, built: "2026-12-09" });
      assertNoLeaks(JSON.stringify(rest), "profile");
      assertNoLeaks(result.body, "body");
      assertNoLeaks(result.review.join("\n"), "review");
      assertNoLeaks(JSON.stringify(result.redactions), "redactions");
      expect(seen).toHaveLength(1);
      for (const s of seen[0] ?? []) assertNoLeaks(s.text, `sample ${s.id}`);
      // The sensitive fixtures were dropped, not redacted.
      const reasons = result.dropped.map((d) => d.reason);
      expect(reasons.filter((r) => r === "health")).toHaveLength(2);
      expect(reasons).toContain("finance");
      expect(reasons).toContain("credentials");
      const stored = JSON.stringify([result.profile, result.body, seen[0]]);
      expect(stored).not.toMatch(/prescription|salary|password|sort code/i);
    });
  }

  it("keeps the person's own sign-off", () => {
    const result = buildProfileDraft({ name: "Jamie", samples: allSamples(), selfNames: SELF, today: "2026-12-09" });
    expect(result.profile.samples.some((s) => s.text.endsWith("Jamie"))).toBe(true);
  });
});
