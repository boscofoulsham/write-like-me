// STUB (owned by the onboarding builder). Signatures are a contract.
import type { DroppedSample, RawSample, Redaction } from "../types.ts";
import type { VoiceProfile } from "../profile/schema.ts";

export interface BuildInput {
  name: string;
  samples: RawSample[];
  /** Names of people and companies the person mentioned, to anonymise even when the heuristics miss them. */
  knownNames?: string[];
  /** The person's own names, kept as they are (their first name in a sign-off is their voice). */
  selfNames?: string[];
  /** YYYY-MM-DD, injected for reproducible tests. */
  today: string;
}

export interface BuildResult {
  profile: VoiceProfile;
  body: string;
  kept: number;
  dropped: DroppedSample[];
  redactions: Redaction[];
  /** Plain-English review notes shown to the person before saving. */
  review: string[];
}

export function buildProfileDraft(_input: BuildInput): BuildResult {
  throw new Error("not implemented");
}
