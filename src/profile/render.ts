// STUB (owned by the profile builder). Signature is a contract.
import type { VoiceProfile } from "./schema.ts";

/** Frontmatter with a stable key order and block scalars for multi-line text, then the body. parseProfile(renderProfile(p, b)) round-trips. */
export function renderProfile(_profile: VoiceProfile, _body = ""): string {
  throw new Error("not implemented");
}
