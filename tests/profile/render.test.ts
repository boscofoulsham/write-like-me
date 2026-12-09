import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseProfile } from "../../src/profile/load.ts";
import { renderProfile } from "../../src/profile/render.ts";
import { CHANNELS, MAX_NAME_LENGTH, NAME_RE } from "../../src/profile/schema.ts";
import type { Channel, VoiceProfile } from "../../src/profile/schema.ts";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "../../fixtures/profile/jamie.md");

/** Small seeded generator so failures can be reproduced. */
function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)),
    bool: () => next() < 0.5,
    pick: <T>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)] as T,
    some: <T>(xs: readonly T[], max: number): T[] => xs.filter(() => next() < 0.5).slice(0, max),
  };
}

const TRICKY = [
  "plain words",
  "Hi {first_name},",
  "none",
  "yes",
  "true",
  "null",
  "123",
  "2026-12-09",
  "key: value",
  "# not a comment",
  "- not a list",
  "she said \"hi\" and 'bye'",
  "a & b, c * d, e ? f | g > h",
  "@handle and `code` and %percent",
  "colon at end:",
  "  leading spaces",
  "trailing spaces  ",
  "tab\there",
  "line one\nline two",
  "line one\n\nline three",
  "ends with newline\n",
  "\nstarts with newline",
  "  indented first line\nsecond line",
  "---",
  "text\n---\nmore text",
  "...",
  "caf\u00E9 \u00FCber na\u00EFve",
  "emoji \uD83D\uDC4D and family \uD83D\uDC68\u200D\uD83D\uDC69\u200D\uD83D\uDC67",
  "{ braces } and [ brackets ]",
  "line with \\ backslash and \"quotes\"",
  "very long line ".repeat(30).trim(),
  "x",
];

function randomProfile(seed: number): VoiceProfile {
  const r = rng(seed);
  const text = () => r.pick(TRICKY);
  const freq = () => r.pick(["never", "rarely", "sometimes", "often"] as const);
  const target = r.int(3, 30);
  const channels: Partial<Record<Channel, Record<string, unknown>>> = {};
  for (const c of r.some(CHANNELS, 8)) {
    const style: Record<string, unknown> = {};
    if (r.bool()) style["greeting"] = text();
    if (r.bool()) style["sign_off"] = text();
    if (r.bool()) style["max_words"] = r.int(1, 500);
    if (r.bool()) style["max_chars"] = r.int(1, 3000);
    if (r.bool()) style["notes"] = text();
    channels[c] = style;
  }
  const templates = Array.from({ length: r.int(0, 3) }, (_, i) => ({
    id: `tpl-${i}-${r.int(0, 99)}`,
    channel: r.pick(CHANNELS),
    when: text(),
    text: text(),
  }));
  const pairs = Array.from({ length: r.int(0, 3) }, () => ({ bad: text(), good: text(), why: text() }));
  const samples = Array.from({ length: r.int(0, 3) }, () => {
    const s: Record<string, unknown> = { channel: r.pick(CHANNELS), text: text() };
    if (r.bool()) s["context"] = text();
    return s;
  });
  const profile = {
    schema: "write-like-me/v1" as const,
    // A name is one line of at most 60 characters, so only the one-line tricky strings qualify.
    name: r.pick(TRICKY.filter((t) => t.length <= MAX_NAME_LENGTH && NAME_RE.test(t))),
    person: r.pick(["first", "first-plural"] as const),
    spelling: r.pick(["british", "american"] as const),
    register: text(),
    sentences: { target_words: target, max_words: target + r.int(0, 40) },
    punctuation: {
      exclamation_marks: freq(),
      em_dashes: r.pick(["never", "allowed"] as const),
      semicolons: freq(),
      emoji: freq(),
    },
    lowercase_channels: r.some(CHANNELS, 8),
    channels,
    templates,
    banned_phrases: Array.from({ length: r.int(0, 4) }, text).map((t) => (t.length < 2 ? "xx" : t)),
    own_phrases: Array.from({ length: r.int(0, 4) }, text).map((t) => (t.length < 2 ? "xx" : t)),
    pairs,
    samples,
    provenance: {
      sources: r.some(["gmail", "linkedin", "memory", "paste", "fictional"] as const, 5).concat(["paste"]),
      anonymised: r.bool(),
      reviewed_by_person: r.bool(),
      built: `20${r.int(20, 29)}-0${r.int(1, 9)}-1${r.int(0, 9)}`,
    },
  };
  return profile as VoiceProfile;
}

const BODIES = [
  "",
  "Notes.",
  "# Notes\n\nOne line.\n",
  "\n\nLeading blank lines\n",
  "Has a rule:\n---\nand text after\n",
  "Trailing blank lines\n\n\n",
  "caf\u00E9 \uD83D\uDC4D\n",
  "---\nstarts with a rule\n",
];

describe("renderProfile", () => {
  it("round-trips 60 randomised profiles with varied bodies", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const profile = randomProfile(seed);
      const body = BODIES[seed % BODIES.length] as string;
      const rendered = renderProfile(profile, body);
      let parsed;
      try {
        parsed = parseProfile(rendered, `seed ${seed}`);
      } catch (e) {
        throw new Error(`seed ${seed} failed to parse:\n${rendered}\n${String(e)}`, { cause: e });
      }
      expect(parsed, `seed ${seed}`).toEqual({ profile, body });
    }
  });

  it("round-trips the example fixture byte for byte", () => {
    const text = readFileSync(FIXTURE, "utf8");
    const { profile, body } = parseProfile(text);
    expect(renderProfile(profile, body)).toBe(text);
  });

  it("is stable: rendering a parsed render gives the same text", () => {
    const profile = randomProfile(7);
    const once = renderProfile(profile, "Body\n");
    const parsed = parseProfile(once);
    expect(renderProfile(parsed.profile, parsed.body)).toBe(once);
  });

  it("writes keys in schema order whatever the input order", () => {
    const profile = randomProfile(3);
    const shuffled = Object.fromEntries(Object.entries(profile).reverse()) as VoiceProfile;
    const text = renderProfile(shuffled);
    const keys = [...text.matchAll(/^([a-z_]+):/gm)].map((m) => m[1]);
    const top = ["schema", "name", "person", "spelling", "register", "sentences", "punctuation", "lowercase_channels", "channels", "templates", "banned_phrases", "own_phrases", "pairs", "samples", "provenance"];
    const seen = top.filter((k) => keys.includes(k));
    expect(keys.filter((k) => top.includes(k as string))).toEqual(seen);
    expect(text).toBe(renderProfile(profile));
  });

  it("uses block scalars for multi-line text and no anchors", () => {
    const text = renderProfile(parseProfile(readFileSync(FIXTURE, "utf8")).profile);
    expect(text).toMatch(/sign_off: \|-?\n/);
    expect(text).not.toMatch(/[&*][a-z0-9]+\s/i);
    expect(text.startsWith("---\nschema: write-like-me/v1\nname: Jamie\n")).toBe(true);
  });

  it("does not make aliases when the same object appears twice", () => {
    const base = parseProfile(readFileSync(FIXTURE, "utf8")).profile;
    const shared = { channel: "dm" as const, text: "same" };
    const text = renderProfile({ ...base, samples: [shared, shared] });
    expect(text).not.toContain("*a");
    expect(parseProfile(text).profile.samples).toEqual([shared, shared]);
  });

  it("writes a body-less file that ends after the closing line", () => {
    const text = renderProfile(parseProfile(readFileSync(FIXTURE, "utf8")).profile);
    expect(text.endsWith("\n---\n")).toBe(true);
  });
});
