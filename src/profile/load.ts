// STUB (owned by the profile builder). Signatures are a contract.
import type { VoiceProfile } from "./schema.ts";

export interface ParsedProfile {
  profile: VoiceProfile;
  /** Markdown after the frontmatter. */
  body: string;
}

export class ProfileError extends Error {
  readonly issues: string[];
  constructor(message: string, issues: string[]) {
    super(message);
    this.name = "ProfileError";
    this.issues = issues;
  }
}

/** Throws ProfileError with readable issues ("channels.email.max_words: expected a positive integer"). */
export function parseProfile(_markdown: string, _source = "<profile>"): ParsedProfile {
  throw new Error("not implemented");
}
export async function loadProfile(_path: string): Promise<ParsedProfile> {
  throw new Error("not implemented");
}
