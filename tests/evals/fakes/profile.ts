// A stand-in for src/profile/load.ts: parses the YAML frontmatter with the real profile schema.
import { parse } from "yaml";
import { VoiceProfile } from "../../../src/profile/schema.ts";

export class ProfileError extends Error {
  readonly issues: string[];
  constructor(message: string, issues: string[]) {
    super(message);
    this.name = "ProfileError";
    this.issues = issues;
  }
}

export function parseProfile(markdown: string, source = "<profile>") {
  const m = /^---\n([\s\S]*?)\n---\s*(?:\n|$)/.exec(markdown);
  if (!m) throw new ProfileError(`${source}: no frontmatter`, ["no frontmatter"]);
  const r = VoiceProfile.safeParse(parse(m[1] ?? ""));
  if (!r.success) throw new ProfileError(`${source}: invalid profile`, r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`));
  return { profile: r.data, body: markdown.slice(m[0].length) };
}

export async function loadProfile(): Promise<never> {
  throw new Error("not used in tests");
}
