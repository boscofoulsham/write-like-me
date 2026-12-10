// `write-like-me package`: builds a reproducible .skill zip (a zip with one top-level folder) for upload.
import { createHash } from "node:crypto";
import { closeSync, constants, existsSync, fstatSync, lstatSync, mkdirSync, openSync, readdirSync, readSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { parse as parseYaml } from "yaml";
import { parseProfile } from "../profile/load.ts";
import { bodyFirstLine, BLOCKING_RISKS, describeRisk, profileRisks } from "../profile/risks.ts";
import { createZip, type ZipEntry } from "./zip.ts";

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
/** The reference files the skill ships, by exact name. Any other file under references/ is refused. */
export const REFERENCE_FILES: readonly string[] = ["onboarding.md", "profile-format.md", "tells.md"];
/** The only files a package holds: SKILL.md, the named reference files and profile.md. */
export const ALLOWED_FILES = `SKILL.md, ${REFERENCE_FILES.map((f) => `references/${f}`).join(", ")} and profile.md`;
/** Most unexpected paths listed in the refusal; the rest are counted. */
const MAX_LISTED = 50;
/** Most entries looked at under a folder that should not be there, so a huge tree cannot stall the command. */
const MAX_WALKED = 10_000;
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
  /** Package a profile with payment wording, instructions to an AI or hidden characters in it. Off by default. */
  allowRisky?: boolean;
}

export interface PackageResult {
  zip: Uint8Array;
  files: string[];
  sha256: string;
  skillName: string;
  includesProfile: boolean;
  /** Links, contact details, payment wording or instructions to an AI found in the profile, one line each. */
  warnings: string[];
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

/**
 * Parse a profile for the package: it must be valid and, unless allowed, reviewed by the person. Returns a warning
 * line for each link, email address, phone number, payment wording or instruction to an AI in it, and refuses a
 * profile with payment wording, instructions to an AI or hidden characters unless allowRisky.
 */
function checkProfile(data: Buffer, label: string, allowUnreviewed: boolean, allowRisky: boolean): string[] {
  let reviewed: unknown;
  let risks;
  try {
    const text = data.toString("utf8");
    const parsed = parseProfile(text, label);
    reviewed = parsed.profile.provenance?.reviewed_by_person;
    const normalised = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
    risks = profileRisks(parsed.profile, parsed.body, { bodyFirstLine: bodyFirstLine(normalised, parsed.body) });
  } catch (e) {
    const issues = (e as { issues?: unknown }).issues;
    throw new PackageError(`profile is invalid: ${(e as Error).message}`, Array.isArray(issues) ? issues.map(String) : []);
  }
  if (reviewed !== true && !allowUnreviewed) {
    throw new PackageError(
      `refusing ${label}: provenance.reviewed_by_person is not true. Read the whole profile, run "write-like-me profile approve ${label}" yourself, then package again (or pass --allow-unreviewed).`,
    );
  }
  const blocking = risks.filter((r) => BLOCKING_RISKS.has(r.kind));
  if (blocking.length > 0 && !allowRisky) {
    throw new PackageError(
      `refusing ${label}: it has payment wording or instructions to an AI, or hidden characters a reader cannot see, which an agent could act on. Remove them, or pass --allow-risky if they are meant to be there:`,
      blocking.map(describeRisk),
    );
  }
  return risks.map((r) => `${label}: ${describeRisk(r)}`);
}

/**
 * Reads a regular file without following a symlink, after checking (on the open file) that it is a regular file
 * with one link and at most MAX_FILE_BYTES. A hard link is refused: the file has another name elsewhere on disk
 * (`ln /etc/hostname hard.txt`), so its content is not really part of the skill folder.
 */
function readChecked(path: string, rel: string): { data: Buffer; mode: number } {
  let fd: number;
  try {
    fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  } catch (e) {
    if ((e as { code?: string }).code === "ELOOP") throw new PackageError(`refusing symlink: ${rel} (replace it with a real file or remove it)`);
    throw new PackageError(`cannot read ${rel}: ${(e as { code?: string }).code ?? "unknown error"}`);
  }
  try {
    const st = fstatSync(fd);
    if (!st.isFile()) throw new PackageError(`refusing ${rel}: not a regular file`);
    if (st.nlink > 1) {
      throw new PackageError(`refusing ${rel}: it is a hard link (the same file has ${st.nlink} names on disk). Replace it with a plain copy.`);
    }
    if (st.size > MAX_FILE_BYTES) throw new PackageError(`refusing ${rel}: ${st.size} bytes is over the 5 MB limit`);
    const buf = Buffer.alloc(st.size + 1);
    let filled = 0;
    while (filled < buf.length) {
      const n = readSync(fd, buf, filled, buf.length - filled, filled);
      if (n === 0) break;
      filled += n;
    }
    if (filled > MAX_FILE_BYTES) throw new PackageError(`refusing ${rel}: over the 5 MB limit`);
    return { data: buf.subarray(0, filled), mode: st.mode & 0o111 ? 0o755 : 0o644 };
  } finally {
    closeSync(fd);
  }
}

/** True for a path the package may hold: SKILL.md, one of REFERENCE_FILES under references/, or profile.md. */
function isAllowed(rel: string): boolean {
  if (rel === "SKILL.md" || rel === "profile.md") return true;
  const parts = rel.split("/");
  return parts.length === 2 && parts[0] === "references" && REFERENCE_FILES.includes(parts[1] ?? "");
}

/**
 * True when a reference file starts with voice profile frontmatter (a `schema: write-like-me/...` line in a leading
 * --- block): a profile renamed to a reference name would otherwise ship without the profile checks.
 */
export function hasProfileFrontmatter(data: Buffer): boolean {
  const text = data.toString("utf8").replace(/^\uFEFF/, "");
  const m = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  if (!m) return false;
  let fm: unknown;
  try {
    fm = parseYaml(m[1]!);
  } catch {
    // Frontmatter that does not parse is checked by eye for the schema line.
    return /^\s*["']?schema["']?\s*:\s*["']?write-like-me\//m.test(m[1]!);
  }
  if (fm === null || typeof fm !== "object" || Array.isArray(fm)) return false;
  const schema = (fm as Record<string, unknown>).schema;
  return (typeof schema === "string" && schema.startsWith("write-like-me/")) || "provenance" in fm || "samples" in fm;
}

/** Every path under a folder that should not be in the skill, for the refusal message. Bounded by MAX_WALKED. */
function listUnder(abs: string, rel: string, out: string[], budget: { left: number }): void {
  let names: string[];
  try {
    names = readdirSync(abs).sort(byteOrder);
  } catch {
    out.push(`${shown(rel)}/`);
    return;
  }
  if (names.length === 0) out.push(`${shown(rel)}/ (empty folder)`);
  for (const name of names) {
    if (budget.left-- <= 0) return;
    const r = `${rel}/${name}`;
    const p = join(abs, name);
    let st;
    try {
      st = lstatSync(p);
    } catch {
      out.push(shown(r));
      continue;
    }
    if (st.isDirectory() && !st.isSymbolicLink()) listUnder(p, r, out, budget);
    else out.push(shown(r));
  }
}

function collect(skillDir: string): { rel: string; data: Buffer; mode: number }[] {
  const out: { rel: string; data: Buffer; mode: number }[] = [];
  const unexpected: string[] = [];
  const budget = { left: MAX_WALKED };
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
      if (st.isDirectory()) {
        // Only references/ may hold files; anything under another folder is listed, not read.
        if (r === "references") walk(p, r);
        else listUnder(p, r, unexpected, budget);
      } else if (!isAllowed(r)) {
        unexpected.push(st.isFile() && st.nlink > 1 ? `${r} (a hard link)` : st.isFile() ? r : `${r} (not a regular file)`);
      } else if (st.isFile()) {
        // readChecked refuses hard links and files over 5 MB, checked again on the open file.
        out.push({ rel: r, ...readChecked(p, r) });
      } else throw new PackageError(`refusing ${r}: not a regular file`);
    }
  };
  walk(skillDir, "");
  if (unexpected.length > 0) {
    const listed = unexpected.slice(0, MAX_LISTED);
    if (unexpected.length > MAX_LISTED) listed.push(`... and ${unexpected.length - MAX_LISTED} more`);
    throw new PackageError(
      `refusing to package: the skill folder holds ${unexpected.length === 1 ? "a file" : "files"} that ${unexpected.length === 1 ? "is" : "are"} not part of the skill. Only ${ALLOWED_FILES} are packaged. Move ${unexpected.length === 1 ? "it" : "these"} out of the folder (raw exports and other profiles must never ship):`,
      listed,
    );
  }
  const profiles = out.filter((f) => f.rel.startsWith("references/") && hasProfileFrontmatter(f.data)).map((f) => f.rel);
  if (profiles.length > 0) {
    throw new PackageError(
      "refusing to package: a reference file holds a voice profile (it has profile frontmatter). A profile ships only as profile.md (in the skill folder or through --profile), where it gets the review and risk checks. Move it out of references/:",
      profiles,
    );
  }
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
  const allowRisky = opts.allowRisky === true;
  let includesProfile = files.some((f) => f.rel === "profile.md");
  let warnings: string[] = [];
  if (opts.profilePath === undefined) {
    // A profile.md already in the skill folder ships too, so it gets the same checks as one passed with --profile.
    const inFolder = files.find((f) => f.rel === "profile.md");
    if (inFolder) warnings = checkProfile(inFolder.data, join(opts.skillDir, "profile.md"), allowUnreviewed, allowRisky);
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
    const { data } = readChecked(pp, opts.profilePath);
    warnings = checkProfile(data, opts.profilePath, allowUnreviewed, allowRisky);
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
    warnings,
  };
}

const USAGE = `Usage: write-like-me package [--skill-dir <dir>] [--profile <file>] [--out <file>] [--force] [--allow-unreviewed] [--allow-risky]

Packages only ${ALLOWED_FILES}.
Refuses a skill folder that holds anything else (raw exports, other profiles, any other reference
file), a reference file with profile frontmatter, hard links, symlinks, hidden files and files
over 5 MB.

  --skill-dir         skill folder to package (default: skills/write-like-me)
  --profile           validate this profile and include it as <name>/profile.md
  --out               output path (default: dist/write-like-me.skill)
  --force             overwrite --out if it already exists
  --allow-unreviewed  package a profile whose provenance.reviewed_by_person is false
  --allow-risky       package a profile with payment wording, instructions to an AI or hidden
                      characters (tag, private-use, bidi or format characters) in it

Exit codes: 0 packaged, 2 refused or bad usage.
`;

export async function runPackageCli(argv: string[], io: { out: (s: string) => void; err: (s: string) => void }): Promise<number> {
  let values: {
    "skill-dir"?: string;
    profile?: string;
    out?: string;
    force?: boolean;
    "allow-unreviewed"?: boolean;
    "allow-risky"?: boolean;
    help?: boolean;
  };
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
        "allow-risky": { type: "boolean" },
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
      allowRisky: values["allow-risky"] === true,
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
    for (const w of r.warnings) io.err(`warning: ${w}`);
    io.out(`output: ${out}`);
    io.out(`files: ${r.files.length}`);
    io.out(`sha256: ${r.sha256}`);
    return 0;
  } catch (e) {
    if (e instanceof PackageError) {
      io.err(`error: ${e.message}`);
      for (const i of e.issues) io.err(`  - ${i}`);
      return 2;
    }
    throw e;
  }
}
