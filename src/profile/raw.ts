// The frontmatter each profile returned by parseProfile was parsed from, as YAML parsed it (before schema validation).
// profileRisks(parsed.profile, ...) scans this rather than the validated profile, so nothing the schema drops or
// reshapes escapes the scan. It is kept beside the profile object rather than in ParsedProfile so the returned shape
// (which callers compare and render) does not change. A module of its own so the risk scan does not depend on the
// loader.

const RAW_FRONTMATTER = new WeakMap<object, Record<string, unknown>>();

/** Records the frontmatter a validated profile object came from. */
export function recordRawFrontmatter(profile: object, frontmatter: Record<string, unknown>): void {
  RAW_FRONTMATTER.set(profile, frontmatter);
}

/** The frontmatter a parsed profile came from, as YAML parsed it, or undefined for a profile not made by parseProfile. */
export function rawFrontmatterOf(profile: object): Record<string, unknown> | undefined {
  return RAW_FRONTMATTER.get(profile);
}
