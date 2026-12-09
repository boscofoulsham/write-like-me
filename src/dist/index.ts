// `write-like-me package`: builds a reproducible .skill zip (a zip with one top-level folder) for upload.
import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { parse as parseYaml } from "yaml";
import { parseProfile } from "../profile/load.ts";
import { createZip, type ZipEntry } from "./zip.ts";

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
const NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export class PackageError extends Error {
  readonly issues: string[];
  constructor(message: string, issues: string[] = []) {
    super(message);
    this.name = "PackageError";
    this.issues = issues;
  }
}

export interface PackageOptions {
  skillDir: string;
  profilePath?: string;
  /** Package a profile whose provenance.reviewed_by_person is false. Off by default. */
  allowUnreviewed?: boolean;
}

export interface PackageResult {
  zip: Uint8Array;
  files: string[];
  sha256: string;
  skillName: string;
  includesProfile: boolean;
}

const byteOrder = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Validate SKILL.md frontmatter per the Agent Skills spec. Returns the skill name. */
export function validateSkillMd(text: string, folderName: string): string {
  const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text.replace(/^\uFEFF/, ""));
  if (!m) throw new PackageError("SKILL.md has no YAML frontmatter (it must start with a --- block)");
  let fm: unknown;
  try {
    fm = parseYaml(m[1]!);
  } catch (e) {
    throw new PackageError(`SKILL.md frontmatter is not valid YAML: ${(e as Error).message}`);
  }
  if (fm === null || typeof fm !== "object" || Array.isArray(fm)) {
    throw new PackageError("SKILL.md frontmatter must be a YAML mapping");
  }
  const { name, description } = fm as Record<string, unknown>;
  const issues: string[] = [];
  if (typeof name !== "string" || name === "") issues.push("name: required, a non-empty string");
  else {
    if (name.length > 64) issues.push(`name: ${name.length} characters, the maximum is 64`);
    if (!NAME_RE.test(name)) issues.push("name: use only lowercase letters, digits and single hyphens, not starting or ending with a hyphen");
    if (name !== folderName) issues.push(`name: "${name}" must match the folder name "${folderName}"`);
  }
  if (typeof description !== "string" || description.trim() === "") issues.push("description: required, a non-empty string");
  else if (description.length > 1024) issues.push(`description: ${description.length} characters, the maximum is 1024`);
  if (issues.length > 0) throw new PackageError("SKILL.md frontmatter is invalid", issues);
  return name as string;
}

/** C0 and C1 controls, the Arabic letter mark, zero-width and directional marks, bidi embeddings, overrides and isolates, line and paragraph separators, and the BOM. */
function hasControlOrBidi(name: string): boolean {
  for (let i = 0; i < name.length; i++) {
    const c = name.charCodeAt(i);
    if (
      c <= 0x1f ||
      (c >= 0x7f && c <= 0x9f) ||
      c === 0x061c ||
      (c >= 0x200b && c <= 0x200f) ||
      (c >= 0x2028 && c <= 0x202e) ||
      (c >= 0x2066 && c <= 0x2069) ||
      c === 0xfeff
    ) {
      return true;
    }
  }
  return false;
}

/** A file name safe to print: control and bidi characters shown as \u escapes. */
function shown(name: string): string {
  let out = "";
  for (const ch of name) out += hasControlOrBidi(ch) ? `\\u${(ch.codePointAt(0) ?? 0).toString(16).padStart(4, "0")}` : ch;
  return out;
}

/** Parse a profile for the package: it must be valid and, unless allowed, reviewed by the person. */
function checkProfile(data: Buffer, label: string, allowUnreviewed: boolean): void {
  let reviewed: unknown;
  try {
    reviewed = parseProfile(data.toString("utf8"), label).profile.provenance?.reviewed_by_person;
  } catch (e) {
    const issues = (e as { issues?: unknown }).issues;
    throw new PackageError(`profile is invalid: ${(e as Error).message}`, Array.isArray(issues) ? issues.map(String) : []);
  }
  if (reviewed !== true && !allowUnreviewed) {
    throw new PackageError(
      `refusing ${label}: provenance.reviewed_by_person is not true. Read the whole profile, set it to true, then package again (or pass --allow-unreviewed).`,
    );
  }
}

function collect(skillDir: string): { rel: string; data: Buffer; mode: number }[] {
  const out: { rel: string; data: Buffer; mode: number }[] = [];
  const walk = (abs: string, rel: string): void => {
    for (const name of readdirSync(abs).sort(byteOrder)) {
      const r = rel === "" ? name : `${rel}/${name}`;
      if (hasControlOrBidi(name)) {
        throw new PackageError(`refusing ${shown(r)}: the name has control or bidi characters (rename it)`);
      }
      if (name.startsWith(".")) throw new PackageError(`refusing hidden file: ${r} (remove it or move it out of the skill folder)`);
      const p = join(abs, name);
      const st = lstatSync(p);
      if (st.isSymbolicLink()) throw new PackageError(`refusing symlink: ${r} (replace it with a real file or remove it)`);
      if (st.isDirectory()) walk(p, r);
      else if (st.isFile()) {
        if (st.size > MAX_FILE_BYTES) throw new PackageError(`refusing ${r}: ${st.size} bytes is over the 5 MB limit`);
        out.push({ rel: r, data: readFileSync(p), mode: st.mode & 0o111 ? 0o755 : 0o644 });
      } else throw new PackageError(`refusing ${r}: not a regular file`);
    }
  };
  walk(skillDir, "");
  return out;
}

export function buildPackage(opts: PackageOptions): PackageResult {
  const dir = resolve(opts.skillDir);
  let st;
  try {
    st = lstatSync(dir);
  } catch {
    throw new PackageError(`skill folder not found: ${opts.skillDir}`);
  }
  if (st.isSymbolicLink()) throw new PackageError(`refusing symlink as skill folder: ${opts.skillDir}`);
  if (!st.isDirectory()) throw new PackageError(`not a folder: ${opts.skillDir}`);
  const folder = basename(dir);

  const files = collect(dir);
  const skillMd = files.find((f) => f.rel === "SKILL.md");
  if (!skillMd) throw new PackageError(`SKILL.md not found in ${opts.skillDir}`);
  const skillName = validateSkillMd(skillMd.data.toString("utf8"), folder);

  const allowUnreviewed = opts.allowUnreviewed === true;
  let includesProfile = files.some((f) => f.rel === "profile.md");
  if (opts.profilePath === undefined) {
    // A profile.md already in the skill folder ships too, so it gets the same checks as one passed with --profile.
    const inFolder = files.find((f) => f.rel === "profile.md");
    if (inFolder) checkProfile(inFolder.data, join(opts.skillDir, "profile.md"), allowUnreviewed);
  } else {
    const pp = resolve(opts.profilePath);
    let pst;
    try {
      pst = lstatSync(pp);
    } catch {
      throw new PackageError(`profile not found: ${opts.profilePath}`);
    }
    if (pst.isSymbolicLink()) throw new PackageError(`refusing symlink as profile: ${opts.profilePath}`);
    if (!pst.isFile()) throw new PackageError(`profile is not a file: ${opts.profilePath}`);
    if (pst.size > MAX_FILE_BYTES) throw new PackageError(`refusing profile: ${pst.size} bytes is over the 5 MB limit`);
    const data = readFileSync(pp);
    checkProfile(data, opts.profilePath, allowUnreviewed);
    const i = files.findIndex((f) => f.rel === "profile.md");
    if (i >= 0) files.splice(i, 1);
    files.push({ rel: "profile.md", data, mode: 0o644 });
    includesProfile = true;
  }

  files.sort((a, b) => byteOrder(a.rel, b.rel));
  const entries: ZipEntry[] = files.map((f) => ({ name: `${skillName}/${f.rel}`, data: f.data, mode: f.mode }));
  const zip = createZip(entries);
  return {
    zip,
    files: entries.map((e) => e.name),
    sha256: createHash("sha256").update(zip).digest("hex"),
    skillName,
    includesProfile,
  };
}

const USAGE = `Usage: write-like-me package [--skill-dir <dir>] [--profile <file>] [--out <file>] [--force] [--allow-unreviewed]

  --skill-dir         skill folder to package (default: skills/write-like-me)
  --profile           validate this profile and include it as <name>/profile.md
  --out               output path (default: dist/write-like-me.skill)
  --force             overwrite --out if it already exists
  --allow-unreviewed  package a profile whose provenance.reviewed_by_person is false
`;

export async function runPackageCli(argv: string[], io: { out: (s: string) => void; err: (s: string) => void }): Promise<number> {
  let values: { "skill-dir"?: string; profile?: string; out?: string; force?: boolean; "allow-unreviewed"?: boolean; help?: boolean };
  try {
    const parsed = parseArgs({
      args: argv,
      allowPositionals: false,
      strict: true,
      options: {
        "skill-dir": { type: "string" },
        profile: { type: "string" },
        out: { type: "string" },
        force: { type: "boolean" },
        "allow-unreviewed": { type: "boolean" },
        help: { type: "boolean", short: "h" },
      },
    });
    values = parsed.values;
  } catch (e) {
    io.err(`${(e as Error).message}\n${USAGE}`);
    return 2;
  }
  if (values.help) {
    io.out(USAGE);
    return 0;
  }
  const out = resolve(values.out ?? "dist/write-like-me.skill");
  try {
    if (values.force !== true && existsSync(out)) {
      throw new PackageError(`${out} already exists. Pass --force to overwrite it, or pick another --out.`);
    }
    const r = buildPackage({
      skillDir: values["skill-dir"] ?? "skills/write-like-me",
      profilePath: values.profile,
      allowUnreviewed: values["allow-unreviewed"] === true,
    });
    mkdirSync(dirname(out), { recursive: true });
    try {
      writeFileSync(out, r.zip, { flag: values.force === true ? "w" : "wx" });
    } catch (e) {
      if ((e as { code?: string }).code === "EEXIST") throw new PackageError(`${out} already exists. Pass --force to overwrite it, or pick another --out.`);
      throw e;
    }
    if (r.includesProfile) {
      io.err("warning: this package contains a profile, which includes that person's writing samples. Do not share it publicly.");
    }
    io.out(`output: ${out}`);
    io.out(`files: ${r.files.length}`);
    io.out(`sha256: ${r.sha256}`);
    return 0;
  } catch (e) {
    if (e instanceof PackageError) {
      io.err(`error: ${e.message}`);
      for (const i of e.issues) io.err(`  - ${i}`);
      return 1;
    }
    throw e;
  }
}
