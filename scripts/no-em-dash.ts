// Fails when a git-tracked text file contains an em dash (U+2014), or an en dash used as a spaced dash.
// Tests that need the character write it as an escape sequence, never literally.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { realpathSync } from "node:fs";

/** Paths (as git prints them) that may contain the character: only the real human corpus. */
// Real human texts keep their punctuation exactly as written: measuring false positives is their whole point.
export const ALLOW: readonly string[] = ["evals/corpus/human/"];

const EM_DASH = "\u2014";
const SPACED_EN_DASH = " \u2013 ";

export interface Violation {
  file: string;
  line: number;
  message: string;
}

export function scanText(file: string, text: string): Violation[] {
  const out: Violation[] = [];
  const lines = text.split("\n");
  lines.forEach((l, i) => {
    if (l.includes(EM_DASH)) out.push({ file, line: i + 1, message: "em dash (U+2014): use a comma, colon or full stop" });
    if (l.includes(SPACED_EN_DASH)) out.push({ file, line: i + 1, message: "spaced en dash (U+2013): use a comma, colon or full stop" });
  });
  return out;
}

export function isBinary(buf: Buffer): boolean {
  return buf.subarray(0, 8000).includes(0);
}

export function trackedFiles(cwd: string): string[] {
  const raw = execFileSync("git", ["ls-files", "-z"], { cwd, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  return raw.split("\0").filter((f) => f.length > 0);
}

export function run(cwd: string, log: (s: string) => void = (s) => console.log(s)): number {
  let files: string[];
  try {
    files = trackedFiles(cwd);
  } catch {
    log("no-em-dash: could not list files with git ls-files (is this a git repo?)");
    return 2;
  }
  const violations: Violation[] = [];
  for (const file of files) {
    if (ALLOW.some((a) => (a.endsWith("/") ? file.startsWith(a) : file === a))) continue;
    let buf: Buffer;
    try {
      buf = readFileSync(`${cwd}/${file}`);
    } catch {
      continue; // deleted in the working tree, or a directory (submodule)
    }
    if (isBinary(buf)) continue;
    violations.push(...scanText(file, buf.toString("utf8")));
  }
  for (const v of violations) log(`${v.file}:${v.line}: ${v.message}`);
  if (violations.length > 0) {
    log(`no-em-dash: ${violations.length} problem${violations.length === 1 ? "" : "s"} found`);
    return 1;
  }
  log(`no-em-dash: ok (${files.length} tracked file${files.length === 1 ? "" : "s"} checked)`);
  return 0;
}

function isMain(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMain()) process.exitCode = run(process.cwd());
