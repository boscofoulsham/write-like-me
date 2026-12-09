// Shared test helpers for onboarding: fixture loading and a deterministic stand-in for styleStats.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { StyleStats } from "../../src/profile/stats.ts";
import type { RawSample } from "../../src/types.ts";

const FIXTURES = fileURLToPath(new URL("../../fixtures/onboarding/", import.meta.url));

export function fixture(name: string): string {
  return readFileSync(FIXTURES + name, "utf8");
}

export const ME = ["jamie.rowe@example.com", "jamie@example.org"];
export const ME_NAME = "Jamie Rowe";
export const SELF = ["Jamie", "Jamie Rowe"];

/** Every fictional person, company and place in the fixtures that must never reach a profile. */
export const FIXTURE_NAMES = [
  "Priya", "Natarajan", "Tom", "Becker", "Ellie", "Marsh", "Daniel", "Okafor", "Sofia", "Lindqvist", "Sam",
  "Fernhill", "Larkspur", "Bramble", "Quillon", "Ostara", "Northwind", "London", "Example Street",
];

/** A stand-in for styleStats: fixed values, so tests see exactly what build does with them. */
export function fakeStats(samples: RawSample[], overrides: Partial<StyleStats> = {}): StyleStats {
  return {
    sampleCount: samples.length,
    sentences: { target_words: 12, max_words: 28 },
    punctuation: { exclamation_marks: "often", em_dashes: "never", semicolons: "rarely", emoji: "never" },
    spelling: "unknown",
    lowercase_channels: [],
    channels: { email: { greeting: "Hi {name},", sign_off: "Jamie" } },
    own_phrases: ["I'd love", "{name} said"],
    firstPersonRate: 0.5,
    ...overrides,
  };
}

/** Run fn and return how long it took in milliseconds. */
export function timed(fn: () => unknown): number {
  const start = performance.now();
  fn();
  return performance.now() - start;
}
