// Personal-data guard for the public repo.
// 1. Terms from .denylist (git-ignored) or env WLM_DENYLIST (newline separated), matched case-insensitively
//    on word boundaries. Hits print file:line and the term masked, never the full term.
// 2. Built-in patterns that need no denylist: UK mobile numbers and email addresses outside example domains.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const ALLOWED_EMAIL_DOMAINS: readonly string[] = [
  "example.com",
  "example.org",
  "example.net",
  "anthropic.com",
  "users.noreply.github.com",
];
/** The built-in patterns skip these folders (fixtures and tests use example domains). Denylist terms never skip. */
export const PATTERN_SKIP_PREFIXES: readonly string[] = ["fixtures/onboarding/", "tests/"];

const UK_MOBILE = /(?<![\w+])(?:\+44[ -]?(?:\(0\))?[ -]?|0)7\d{3}[ -]?\d{3}[ -]?\d{3}(?!\d)/;
const EMAIL = /[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)/g;

export interface Hit {
  file: string;
  line: number;
  what: string;
}

export function parseTerms(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("#"));
}

export function maskTerm(term: string): string {
  const first = [...term][0] ?? "";
  return `${first}****`;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function termRegex(term: string): RegExp {
  const body = term
    .split(/\s+/)
    .map(escapeRegex)
    .join("[ \\t]+");
  return new RegExp(`(?<![\\p{L}\\p{N}_])${body}(?![\\p{L}\\p{N}_])`, "iu");
}

export function scanFile(file: string, text: string, terms: { mask: string; re: RegExp }[]): Hit[] {
  const hits: Hit[] = [];
  const skipPatterns = PATTERN_SKIP_PREFIXES.some((p) => file.startsWith(p));
  text.split("\n").forEach((l, i) => {
    const line = i + 1;
    for (const t of terms) if (t.re.test(l)) hits.push({ file, line, what: `denylist term ${t.mask}` });
    if (skipPatterns) return;
    if (UK_MOBILE.test(l)) hits.push({ file, line, what: "UK mobile number" });
    for (const m of l.matchAll(EMAIL)) {
      const domain = (m[1] ?? "").toLowerCase();
      if (!ALLOWED_EMAIL_DOMAINS.includes(domain)) hits.push({ file, line, what: "email address outside the allowed example domains" });
    }
  });
  return hits;
}

function loadTerms(cwd: string, env: NodeJS.ProcessEnv): string[] | undefined {
  const parts: string[] = [];
  let found = false;
  const file = `${cwd}/.denylist`;
  if (existsSync(file)) {
    found = true;
    parts.push(...parseTerms(readFileSync(file, "utf8")));
  }
  if (env.WLM_DENYLIST !== undefined && env.WLM_DENYLIST.trim() !== "") {
    found = true;
    parts.push(...parseTerms(env.WLM_DENYLIST));
  }
  return found ? [...new Set(parts)] : undefined;
}

export function run(cwd: string, env: NodeJS.ProcessEnv = process.env, log: (s: string) => void = (s) => console.log(s)): number {
  const terms = loadTerms(cwd, env);
  if (terms === undefined) {
    log("No denylist found, skipping (set WLM_DENYLIST in CI)");
    if (env.WLM_DENYLIST_REQUIRED === "true") return 1;
  }
  const compiled = (terms ?? []).map((t) => ({ mask: maskTerm(t), re: termRegex(t) }));

  let files: string[];
  try {
    const raw = execFileSync("git", ["ls-files", "-z"], { cwd, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
    files = raw.split("\0").filter((f) => f.length > 0);
  } catch {
    log("denylist-check: could not list files with git ls-files (is this a git repo?)");
    return 2;
  }
  const hits: Hit[] = [];
  for (const file of files) {
    let buf: Buffer;
    try {
      buf = readFileSync(`${cwd}/${file}`);
    } catch {
      continue;
    }
    if (buf.subarray(0, 8000).includes(0)) continue;
    hits.push(...scanFile(file, buf.toString("utf8"), compiled));
  }
  for (const h of hits) log(`${h.file}:${h.line}: ${h.what}`);
  if (hits.length > 0) {
    log(`denylist-check: ${hits.length} hit${hits.length === 1 ? "" : "s"}`);
    return 1;
  }
  log(`denylist-check: ok (${files.length} tracked files, ${terms?.length ?? 0} terms)`);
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
