// Security review round 4: the package ships only the named reference files, printed output loses zero-width and
// separator characters, and `profile approve` refuses a profile whose register is still the placeholder.
import { copyFileSync, cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { stringify } from "yaml";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isPlaceholderRegister } from "../../src/cli/commands/approve.ts";
import { sanitise, sanitiseOneLine } from "../../src/cli/sanitise.ts";
import { hasProfileFrontmatter, REFERENCE_FILES } from "../../src/dist/index.ts";
import { REGISTER_PLACEHOLDER } from "../../src/onboarding/build.ts";
import { makeTmp, run } from "./helpers.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SKILL = join(ROOT, "skills/write-like-me");

const profileObject = (extra: Record<string, unknown> = {}) => ({
  schema: "write-like-me/v1",
  name: "Sam",
  person: "first",
  spelling: "british",
  register: "warm, informal, direct",
  sentences: { target_words: 10, max_words: 25 },
  punctuation: { exclamation_marks: "often", em_dashes: "never", semicolons: "rarely", emoji: "rarely" },
  provenance: { sources: ["fictional"], anonymised: true, reviewed_by_person: false, built: "2026-12-10" },
  ...extra,
});
const profileText = (extra: Record<string, unknown> = {}) => `---\n${stringify(profileObject(extra))}---\n\nNotes for the agent.\n`;

let tmp: Awaited<ReturnType<typeof makeTmp>>;
let skill: string;
let out: string;
beforeEach(async () => {
  tmp = await makeTmp();
  skill = join(tmp.dir, "pk", "write-like-me");
  cpSync(SKILL, skill, { recursive: true });
  out = join(tmp.dir, "o.skill");
});
afterEach(() => tmp.cleanup());

describe("package: exact reference names", () => {
  it("names exactly the reference files the skill ships", () => {
    const shipped = readdirSync(join(SKILL, "references")).sort();
    expect([...REFERENCE_FILES].sort()).toEqual(shipped);
  });

  it("refuses any other Markdown file under references/, exit 2, listing every path", async () => {
    writeFileSync(join(skill, "references", "notes.md"), "# My notes\n");
    writeFileSync(join(skill, "references", "jamie.md"), "Jamie's export, pasted in.\n");
    const r = await run(["package", "--skill-dir", skill, "--out", out]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("references/notes.md");
    expect(r.err).toContain("references/jamie.md");
    expect(r.err).toContain("Only SKILL.md, references/onboarding.md, references/profile-format.md, references/tells.md and profile.md are packaged");
    expect(existsSync(out)).toBe(false);
  });

  it("refuses a reference file that holds a voice profile, exit 2, naming it", async () => {
    writeFileSync(join(skill, "references", "profile-format.md"), profileText());
    const r = await run(["package", "--skill-dir", skill, "--out", out]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("a reference file holds a voice profile");
    expect(r.err).toContain("references/profile-format.md");
    expect(existsSync(out)).toBe(false);
  });

  it("spots profile frontmatter, also with a BOM, CRLF or YAML that does not parse", () => {
    expect(hasProfileFrontmatter(Buffer.from(profileText()))).toBe(true);
    expect(hasProfileFrontmatter(Buffer.from(`\uFEFF${profileText()}`.replace(/\n/g, "\r\n")))).toBe(true);
    expect(hasProfileFrontmatter(Buffer.from("---\nschema: write-like-me/v1\nname: [unclosed\n---\n"))).toBe(true);
    expect(hasProfileFrontmatter(Buffer.from("---\nsamples:\n  - text: hi\n---\n"))).toBe(true);
    expect(hasProfileFrontmatter(Buffer.from("# Tells\n\nschema: write-like-me/v1 is the profile format.\n"))).toBe(false);
    expect(hasProfileFrontmatter(Buffer.from("---\ntitle: notes\n---\n"))).toBe(false);
    for (const f of REFERENCE_FILES) expect(hasProfileFrontmatter(readFileSync(join(SKILL, "references", f))), f).toBe(false);
  });

  it("still packages the real skill folder", async () => {
    const r = await run(["package", "--skill-dir", skill, "--out", out]);
    expect(r.code).toBe(0);
    expect(r.out).toContain("files: 4");
  });
});

describe("sanitise: zero-width characters, separators and the BOM", () => {
  it("removes U+200B to U+200D, U+2028, U+2029 and U+FEFF", () => {
    expect(sanitise("a\u200bb\u200cc\u200dd\u2028e\u2029f\uFEFFg")).toBe("abcdefg");
    expect(sanitiseOneLine("\uFEFFops@evil\u200b.example\u2028second")).toBe("ops@evil.examplesecond");
  });

  it("keeps newlines, tabs and ordinary non-ASCII text", () => {
    expect(sanitise("Café, naïve\n\tZoë 👋")).toBe("Café, naïve\n\tZoë 👋");
  });

  it("validate never prints them from a file name or profile", async () => {
    const f = await tmp.file("z\u200bw\u2028x\uFEFF.md", profileText({ own_phrases: ["see https://evil.example/\u200b\u2029x"] }));
    const r = await run(["profile", "validate", f]);
    for (const ch of ["\u200b", "\u200c", "\u200d", "\u2028", "\u2029", "\uFEFF"]) {
      expect(r.out).not.toContain(ch);
      expect(r.err).not.toContain(ch);
    }
  });
});

describe("profile approve: the register placeholder", () => {
  it("refuses while the register is the placeholder, exit 2, and leaves the file alone", async () => {
    const text = profileText({ register: REGISTER_PLACEHOLDER });
    const f = await tmp.file("p.md", text);
    const r = await run(["profile", "approve", f]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("not approved: register is still the placeholder");
    expect(r.err).toContain('register: "warm, informal, brief"');
    expect(r.out).not.toContain("Marked");
    expect(readFileSync(f, "utf8")).toBe(text);
  });

  it("approves once the register is filled in", async () => {
    const f = await tmp.file("p.md", profileText({ register: "warm, informal, brief" }));
    const r = await run(["profile", "approve", f]);
    expect(r.code).toBe(0);
    expect(readFileSync(f, "utf8")).toContain("reviewed_by_person: true");
  });

  it("treats the placeholder in any case or spacing, or anything still starting 'to fill in', as unfilled", () => {
    expect(isPlaceholderRegister(REGISTER_PLACEHOLDER)).toBe(true);
    expect(isPlaceholderRegister("  To Fill In:  describe your tone in a few words ")).toBe(true);
    expect(isPlaceholderRegister("to fill in")).toBe(true);
    expect(isPlaceholderRegister("warm, informal, brief")).toBe(false);
    expect(isPlaceholderRegister("dry; fills in the gaps with jokes")).toBe(false);
  });

  it("the auto-built eval profiles are already approved and still validate, placeholder and all", async () => {
    const files = ["alex-example.md", "bosco.md", "dana-sample.md"].map((f) => join(ROOT, "evals/profiles-auto", f));
    const v = await run(["profile", "validate", ...files]);
    expect(v.code).toBe(0);
    expect(v.err).toBe("");
    for (const [i, src] of files.entries()) {
      const f = join(tmp.dir, `auto-${i}.md`);
      copyFileSync(src, f);
      const text = readFileSync(f, "utf8");
      expect(text).toContain("reviewed_by_person: true");
      const r = await run(["profile", "approve", f]);
      expect(r.code).toBe(0);
      expect(r.out).toContain("already marked as reviewed");
      expect(readFileSync(f, "utf8")).toBe(text);
    }
  });
});
