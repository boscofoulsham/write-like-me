// Regression tests for defects found by a live run on real sent mail, reproduced with fictional mail in
// fixtures/onboarding/live-regression.json. Runs the real readers, the real style measurement and the real builder.
import { describe, expect, it } from "vitest";
import { buildProfileDraft, type BuildInput } from "../../src/onboarding/build.ts";
import { readGmailJson } from "../../src/onboarding/sources/index.ts";
import { VoiceProfile } from "../../src/profile/schema.ts";
import { fixture } from "./helpers.ts";

const ME = ["jamie.rowe@example.com"];

function build(extra: Partial<BuildInput> = {}) {
  const samples = readGmailJson(fixture("live-regression.json"), ME);
  return buildProfileDraft({
    name: "Jamie",
    samples,
    selfNames: ["Jamie"],
    selfAddresses: ME,
    selfFullNames: ["Jamie Rowe"],
    today: "2026-12-09",
    ...extra,
  });
}

const allText = (r: ReturnType<typeof build>) => r.profile.samples.map((s) => s.text).join("\n=====\n");

describe("live-run regressions (fictional mail)", () => {
  it("builds a valid profile", () => {
    const r = build();
    expect(() => VoiceProfile.parse(r.profile)).not.toThrow();
  });

  it("cuts signature blocks, registered office lines and the surname from sign-offs", () => {
    const text = allText(build());
    for (const leak of ["Founder", "Co-founder", "Registered office", "Company number", "Google Play", "|", "Rowe", "rowe"]) {
      expect(text, `samples still contain ${leak}`).not.toContain(leak);
    }
    expect(text).toContain("Kind regards,\nJamie");
    expect(text).toContain("Warm regards,\nJamie");
    expect(build().profile.channels.email?.sign_off).toBe("Kind regards,\nJamie");
  });

  it("leaves no email address, phone number, postcode, house number or surname anywhere in the profile", () => {
    const r = build();
    const json = JSON.stringify({ ...r.profile, provenance: undefined }) + r.body + r.review.join("\n");
    expect(json).not.toMatch(/@/);
    expect(json).not.toMatch(/\d{3}/);
    expect(json).not.toMatch(/\b[A-Z]{1,2}\d[A-Z\d]?\b/);
    expect(json).not.toMatch(/\d-\{address\}|\d \{address\}/);
    expect(json.toLowerCase()).not.toContain("rowe");
    expect(json).not.toContain("Kestrelle");
    expect(json).not.toContain("Shopname2U");
    expect(json).not.toContain("seller4yourself");
  });

  it("keeps trade and compliance acronyms", () => {
    const text = allText(build());
    for (const acronym of ["MOQ", "EXW", "DDP", "FOB", "SKU", "UKCA", "SDS", "COA", "MSDS", "OEM", "ODM"]) {
      expect(text, `${acronym} was redacted`).toMatch(new RegExp(`\\b${acronym}\\b`));
    }
    expect(text).toContain("Shipping: please quote DDP");
    expect(text).toContain("Brand: {name} is a new home goods brand");
  });

  it("measures sentence length on prose, not on list items and labels", () => {
    const { target_words, max_words } = build().profile.sentences;
    expect(target_words).toBeGreaterThanOrEqual(10);
    expect(max_words).toBeGreaterThan(target_words);
  });

  it("leaves out AI-drafted mail and says so, unless asked to keep it", () => {
    const r = build();
    expect(r.aiDrafted).toBe(2);
    expect(r.review).toContain(
      "Left out 2 samples that read as AI-drafted (for example they use phrases like 'I hope this finds you well'). If you wrote them yourself, add them back by pasting them.",
    );
    expect(allText(r)).not.toContain("I hope this finds you well");
    expect(allText(r)).not.toContain("Just checking in");
    const kept = build({ keepAiDrafted: true });
    expect(kept.aiDrafted).toBe(0);
    expect(kept.kept).toBe(r.kept + 2);
    expect(kept.review.some((n) => n.startsWith("Left out"))).toBe(false);
  });

  it("does not show a sample that is mostly a table, but still counts it", () => {
    const r = build();
    expect(allText(r)).not.toContain("| Item |");
    expect(r.kept).toBe(9);
    expect(r.profile.samples).toHaveLength(8);
  });

  it("puts samples over 300 words last", () => {
    const words = build().profile.samples.map((s) => s.text.split(/\s+/).length);
    expect(words[words.length - 1]).toBeGreaterThan(300);
    expect(words.slice(0, -1).every((w) => w <= 200)).toBe(true);
  });

  it("drops a health business sample by default and keeps it with keepTopics", () => {
    const r = build();
    expect(r.dropped).toEqual([{ id: "gmail-lr06", reason: "health" }]);
    expect(allText(r)).not.toContain("blood pressure");
    const kept = build({ keepTopics: ["health"] });
    expect(kept.dropped).toEqual([]);
    expect(kept.keptTopics).toEqual({ health: 1 });
    expect(allText(kept)).toContain("blood pressure monitor");
    expect(kept.review).toContain("Kept 1 sample about health because you asked to (--keep-topic health). Check it before saving.");
    // Kept samples are still anonymised.
    expect(allText(kept)).not.toMatch(/Hi Sam\b/);
  });
});
