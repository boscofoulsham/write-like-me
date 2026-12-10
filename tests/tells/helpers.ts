// Shared helpers for the tell checker tests.
import { checkText } from "../../src/tells/check.ts";
import { VoiceProfile } from "../../src/profile/schema.ts";
import type { Channel, Finding, RuleContext } from "../../src/types.ts";

/** Em dash and en dash, written as escapes so no source file holds the literal characters. */
export const EM = "\u2014";
export const EN = "\u2013";

/** The ids of every finding for text. */
export function ids(text: string, ctx: RuleContext = {}): string[] {
  return checkText(text, ctx).findings.map((f) => f.ruleId);
}

export function findingsFor(ruleId: string, text: string, ctx: RuleContext = {}): Finding[] {
  return checkText(text, ctx).findings.filter((f) => f.ruleId === ruleId);
}

export function fires(ruleId: string, text: string, ctx: RuleContext = {}): boolean {
  return findingsFor(ruleId, text, ctx).length > 0;
}

/** A valid profile, with overrides merged in at the top level. */
export function makeProfile(overrides: Record<string, unknown> = {}): VoiceProfile {
  return VoiceProfile.parse({
    schema: "write-like-me/v1",
    name: "Sam",
    person: "first",
    spelling: "british",
    register: "warm, informal, direct",
    sentences: { target_words: 12, max_words: 25 },
    punctuation: { exclamation_marks: "sometimes", em_dashes: "never", semicolons: "rarely", emoji: "rarely" },
    provenance: { sources: ["fictional"], anonymised: true, reviewed_by_person: true, built: "2026-12-01" },
    ...overrides,
  });
}

export function ctxWith(overrides: Record<string, unknown> = {}, channel?: Channel): RuleContext {
  return { profile: makeProfile(overrides), channel };
}
