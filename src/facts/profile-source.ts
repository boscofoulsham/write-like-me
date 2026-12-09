// The voice profile as a fact source. The profile may only back who the person is and wording they approved,
// never facts about the message being checked.
//
// Kept: the person's name, the text of every approved template, every channel greeting and sign-off, and the
// person's own phrases. Left out: samples and good/bad pairs (they are other messages, and their facts belong to
// those messages), channel notes, the Markdown body (free notes for the agent) and provenance (the built date is
// not a date in this message). A profile written as a template or own phrase is still never allowed to back a
// relationship claim or a relative date: checkFacts refuses those for any source with this name.
import type { FactSource, VoiceProfile } from "../types.ts";

/** The name checkFacts treats as the profile, with the limits described in check.ts. */
export const PROFILE_SOURCE_NAME = "profile";

/** A fact source holding only the parts of a profile that may back a claim. */
export function profileFactSource(profile: VoiceProfile): FactSource {
  const parts: string[] = [profile.name];
  for (const t of profile.templates) parts.push(t.text);
  for (const style of Object.values(profile.channels)) {
    if (style === undefined) continue;
    for (const line of [style.greeting, style.sign_off]) {
      if (line !== undefined && line.trim().toLowerCase() !== "none") parts.push(line);
    }
  }
  parts.push(...profile.own_phrases);
  return { name: PROFILE_SOURCE_NAME, text: parts.join("\n\n") };
}
