import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ProfileError, loadProfile, parseProfile } from "../../src/profile/load.ts";

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "../../fixtures/profile");
const valid = readFileSync(join(FIXTURES, "jamie.md"), "utf8");

function issuesOf(markdown: string): string[] {
  try {
    parseProfile(markdown, "test.md");
  } catch (e) {
    if (e instanceof ProfileError) return e.issues;
    throw e;
  }
  throw new Error("expected parseProfile to throw");
}

describe("parseProfile", () => {
  it("parses the full example", () => {
    const { profile, body } = parseProfile(valid);
    expect(profile.name).toBe("Jamie");
    expect(profile.channels.email?.sign_off).toBe("Thanks,\nJamie");
    expect(profile.channels["linkedin-note"]?.max_chars).toBe(300);
    expect(profile.templates[0]?.id).toBe("cv-offer");
    expect(profile.provenance.built).toBe("2026-12-09");
    expect(body).toContain("# Notes for the agent");
  });

  it("applies schema defaults for optional lists", () => {
    const min = [
      "---",
      "schema: write-like-me/v1",
      "name: Sam",
      "person: first",
      "spelling: american",
      "register: plain",
      "sentences: {target_words: 8, max_words: 14}",
      "punctuation: {exclamation_marks: never, em_dashes: never, semicolons: never, emoji: never}",
      "provenance: {sources: [paste], anonymised: true, reviewed_by_person: false, built: '2026-01-02'}",
      "---",
      "",
    ].join("\n");
    const { profile, body } = parseProfile(min);
    expect(profile.channels).toEqual({});
    expect(profile.samples).toEqual([]);
    expect(profile.lowercase_channels).toEqual([]);
    expect(body).toBe("");
  });

  it("handles CRLF line endings", () => {
    const a = parseProfile(valid);
    const b = parseProfile(valid.replace(/\n/g, "\r\n"));
    expect(b).toEqual(a);
  });

  it("handles a byte order mark", () => {
    expect(parseProfile("\uFEFF" + valid)).toEqual(parseProfile(valid));
  });

  it("keeps a body that contains --- lines", () => {
    const { body } = parseProfile(valid + "\n---\nmore\n");
    expect(body.endsWith("\n---\nmore\n")).toBe(true);
  });

  it("keeps the example in docs/profile-format.md identical to the fixture", () => {
    const doc = readFileSync(join(FIXTURES, "../../docs/profile-format.md"), "utf8");
    const example = /```markdown\n([\s\S]*?)```/.exec(doc)?.[1];
    expect(example).toBe(valid);
  });

  it("loads a file from disk", async () => {
    const { profile } = await loadProfile(join(FIXTURES, "jamie.md"));
    expect(profile.name).toBe("Jamie");
  });

  it("uses the path as the source in errors", async () => {
    const path = join(FIXTURES, "invalid", "empty.md");
    await expect(loadProfile(path)).rejects.toThrow(path);
  });

  it("rejects documents over 256 KB", () => {
    const big = valid + "x".repeat(256 * 1024);
    expect(issuesOf(big)).toEqual(["file is larger than 256 KB"]);
  });

  it("checks the file before reading it: a device, a folder or a file over 256 KB is refused", async () => {
    const dir = mkdtempSync(join(tmpdir(), "wlm-load-"));
    try {
      const big = join(dir, "big.md");
      writeFileSync(big, valid + "x".repeat(256 * 1024));
      for (const [path, issue] of [
        ["/dev/zero", "not a regular file"],
        [dir, "not a regular file"],
        [big, "file is larger than 256 KB"],
      ] as const) {
        const err = await loadProfile(path).then(
          () => undefined,
          (e: unknown) => e,
        );
        expect(err, path).toBeInstanceOf(ProfileError);
        expect((err as ProfileError).issues).toEqual([issue]);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("name", () => {
  it("must be 1 to 60 characters on one line with no control characters", () => {
    const withName = (name: string) => valid.replace(/^name: .*$/m, `name: ${JSON.stringify(name)}`);
    for (const good of ["Jamie", "Jamie-Lee O'Neil", "Zo\u00eb", "x".repeat(60)]) expect(parseProfile(withName(good)).profile.name).toBe(good);
    expect(issuesOf(withName("x".repeat(61)))).toEqual(["name: must be at most 60 characters"]);
    for (const bad of ["Jamie\n---\nschema: x", "a\rb", "tab\there", "esc\u001b[2J", "c1\u0085x", "del\u007f"]) {
      expect(issuesOf(withName(bad)), JSON.stringify(bad)).toEqual(["name: must be one line with no control characters"]);
    }
  });

  it("rejects bidi controls and marks, which can make a name display as other text", () => {
    const withName = (name: string) => valid.replace(/^name: .*$/m, `name: ${JSON.stringify(name)}`);
    const bidi = ["\u202A", "\u202B", "\u202C", "\u202D", "\u202E", "\u2066", "\u2067", "\u2068", "\u2069", "\u200E", "\u200F", "\u061C"];
    for (const c of bidi) {
      expect(issuesOf(withName(`Jam${c}ie`)), JSON.stringify(c)).toEqual(["name: must be one line with no control characters"]);
    }
    expect(parseProfile(withName("\u062C\u064A\u0645\u064A")).profile.name).toBe("\u062C\u064A\u0645\u064A");
  });
});

describe("invalid fixtures", () => {
  const expected: Record<string, string[]> = {
    "empty.md": ["file is empty"],
    "no-frontmatter.md": ["missing frontmatter: the first line of the file must be --- on its own"],
    "unclosed.md": ["frontmatter is not closed: add a line with only --- after the settings"],
    "bad-yaml.md": ["frontmatter (line 3): Flow sequence in block collection must be sufficiently indented and end with a ]"],
    "not-a-mapping.md": ["frontmatter must be a list of settings (key: value)"],
    "duplicate-key.md": ["frontmatter (line 4): Map keys must be unique"],
    "bad-max-words.md": ["channels.email.max_words: expected a positive integer"],
    "fractional-max-words.md": ["channels.email.max_words: expected an integer"],
    "unknown-key.md": ["nickname: unknown key"],
    "bad-enum.md": ['spelling: expected one of "british", "american"'],
    "missing-field.md": ["register: required"],
    "bad-channel.md": ["channels.telegram: unknown key"],
    "bad-sentences.md": ["sentences: max_words must be at least target_words"],
    "duplicate-template.md": ["templates.1.id: duplicate template id cv-offer"],
    "bad-built.md": ["provenance.built: does not match the required format (/^\\d{4}-\\d{2}-\\d{2}$/)"],
    "alias-bomb.md": ["frontmatter: Excessive alias count indicates a resource exhaustion attack"],
    "custom-tag.md": ["name: expected a string"],
  };

  it("has a test for every invalid fixture", () => {
    expect(readdirSync(join(FIXTURES, "invalid")).sort()).toEqual(Object.keys(expected).sort());
  });

  for (const [file, issues] of Object.entries(expected)) {
    it(`${file} gives the expected error`, () => {
      expect(issuesOf(readFileSync(join(FIXTURES, "invalid", file), "utf8"))).toEqual(issues);
    });
  }

  it("puts every issue in the error message", () => {
    const text = valid.replace("max_words: 150", "max_words: 0").replace("spelling: british", "spelling: x");
    try {
      parseProfile(text, "p.md");
      expect.unreachable();
    } catch (e) {
      const err = e as ProfileError;
      expect(err.name).toBe("ProfileError");
      expect(err.issues).toHaveLength(2);
      expect(err.message).toContain("p.md: invalid voice profile (2 issues)");
      expect(err.message).toContain("channels.email.max_words: expected a positive integer");
    }
  });

  it("rejects a closing line that has trailing words", () => {
    expect(issuesOf("---\nname: x\n--- not closed\n")).toEqual([
      "frontmatter is not closed: add a line with only --- after the settings",
    ]);
  });

  it("rejects whitespace-only files", () => {
    expect(issuesOf("  \n\n")).toEqual(["file is empty"]);
  });

  it("rejects empty frontmatter", () => {
    expect(issuesOf("---\n---\nbody\n")).toEqual(["frontmatter is empty"]);
  });
});
