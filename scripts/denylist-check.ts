// Personal-data guard for the public repo.
// 1. Terms from .denylist (git-ignored) or env WLM_DENYLIST (newline separated), matched case-insensitively
//    on word boundaries. Hits print file:line and the term masked, never the full term.
// 2. Built-in patterns that need no denylist: UK mobile numbers, international mobile numbers (+<country code> then
//    8 to 12 digits) and email addresses outside example domains.
// 3. Tracked files that are raw exports by their name: .zip, .mbox and .eml (outside the synthetic fixtures).
// With --history it scans the lines added in every commit on every ref, and every commit message (git log --all -m
// -p) instead of the working tree, since a detail removed from the files is still public in the history.
// In GitHub Actions on a push to main with no denylist, it prints a ::warning:: annotation: the personal terms were
// not checked. It still exits 0 unless WLM_DENYLIST_REQUIRED=true.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const ALLOWED_EMAIL_DOMAINS: readonly string[] = [
  "example.com",
  "example.org",
  "example.net",
  "users.noreply.github.com",
];
/**
 * Exact addresses allowed outside those domains: the commit trailer and author every commit in this repo carries, and
 * the committer GitHub puts on its own merge commits.
 */
export const ALLOWED_EMAILS: readonly string[] = ["noreply@anthropic.com", "noreply@github.com"];
/** The built-in patterns skip these folders (fixtures and tests use example domains). Denylist terms never skip. */
export const PATTERN_SKIP_PREFIXES: readonly string[] = ["fixtures/onboarding/", "tests/"];

const UK_MOBILE = /(?<![\w+])(?:\+44[ -]?(?:\(0\))?[ -]?|0)7\d{3}[ -]?\d{3}[ -]?\d{3}(?!\d)/g;
/** Ofcom's range reserved for drama and examples (07700 900000 to 900999): never a real phone. */
const OFCOM_DRAMA = /^(?:\+44[ -]?(?:\(0\))?[ -]?|0)7700[ -]?900[ -]?\d{3}$/;
/** "+" and a 1 to 3 digit country code, then 8 to 12 digits with optional single spaces or hyphens between them. */
const INTL_MOBILE = /(?<![\w+])\+[1-9]\d{0,2}(?:[ -]?\d){8,12}(?![\d])/g;
const EMAIL = /[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)/g;

/** File types that are raw mail or data exports. Flagged by name, whatever they contain (zips are binary). */
const EXPORT_FILE = /\.(?:zip|mbox|eml)$/i;

/** A tracked file that looks like a raw export by its name (reported with line 0), unless it sits under a fixture or test folder. */
export function exportFileHit(file: string): Hit | undefined {
  if (!EXPORT_FILE.test(file) || PATTERN_SKIP_PREFIXES.some((p) => file.startsWith(p))) return undefined;
  return { file, line: 0, what: "raw export file (.zip, .mbox or .eml) is tracked: remove it with git rm --cached and keep it under private/" };
}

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

type Term = { mask: string; re: RegExp };

export function scanFile(file: string, text: string, terms: Term[]): Hit[] {
  return scanLines(
    file,
    text.split("\n").map((l, i) => ({ text: l, line: i + 1 })),
    terms,
  );
}

/** Scans the given lines of one file. line is the line number to report. */
export function scanLines(file: string, lines: { text: string; line: number }[], terms: Term[]): Hit[] {
  const hits: Hit[] = [];
  const skipPatterns = PATTERN_SKIP_PREFIXES.some((p) => file.startsWith(p));
  lines.forEach(({ text: l, line }) => {
    for (const t of terms) if (t.re.test(l)) hits.push({ file, line, what: `denylist term ${t.mask}` });
    if (skipPatterns) return;
    if ([...l.matchAll(UK_MOBILE)].some((m) => !OFCOM_DRAMA.test(m[0]))) hits.push({ file, line, what: "UK mobile number" });
    else if ([...l.matchAll(INTL_MOBILE)].some((m) => !OFCOM_DRAMA.test(m[0]))) hits.push({ file, line, what: "international phone number" });
    for (const m of l.matchAll(EMAIL)) {
      const domain = (m[1] ?? "").toLowerCase();
      if (!ALLOWED_EMAIL_DOMAINS.includes(domain) && !ALLOWED_EMAILS.includes(m[0].toLowerCase())) hits.push({ file, line, what: "email address outside the allowed example domains" });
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

/** In GitHub Actions, on a push to main. */
export function isPushToMain(env: NodeJS.ProcessEnv): boolean {
  return env.GITHUB_ACTIONS === "true" && env.GITHUB_EVENT_NAME === "push" && env.GITHUB_REF === "refs/heads/main";
}

/**
 * The lines each commit added, from git log -p, grouped by commit and file, with their line numbers in that commit,
 * plus each commit's author, committer and message (as the file "(commit message)"). Every ref (--all) and merge commits (-m) are included,
 * and each annotated tag's tagger and message (as the file "(tag message)").
 * Binary files have no added lines in the patch, so they are skipped.
 */
export function addedLines(cwd: string): { commit: string; file: string; lines: { text: string; line: number }[] }[] {
  const r = spawnSync(
    "git",
    ["-c", "core.quotePath=false", "log", "--all", "-m", "-p", "-U0", "--no-color", "--no-ext-diff", "--no-renames", "--format=%x00commit %H%nAuthor: %an <%ae>%nCommitter: %cn <%ce>%n%B%x01"],
    { cwd, encoding: "utf8", maxBuffer: 1024 * 1024 * 1024 },
  );
  if (r.status !== 0 || r.error) throw new Error("git log failed");
  const out: { commit: string; file: string; lines: { text: string; line: number }[] }[] = [];
  let commit = "";
  let current: { commit: string; file: string; lines: { text: string; line: number }[] } | undefined;
  let next = 0;
  // Between "diff --git" and the first hunk, "+++ " names the file; inside a hunk it is an added line ("++ x").
  let inHeader = false;
  let message: { commit: string; file: string; lines: { text: string; line: number }[] } | undefined;
  for (const raw of r.stdout.split("\n")) {
    if (raw.startsWith("\0commit ")) {
      commit = raw.slice(8, 20);
      current = undefined;
      inHeader = false;
      // With -m a merge commit appears once per parent; its message is scanned once.
      message = out.some((o) => o.commit === commit && o.file === "(commit message)") ? undefined : { commit, file: "(commit message)", lines: [] };
      if (message) out.push(message);
      continue;
    }
    if (message) {
      const end = raw.indexOf("\x01");
      const text = end >= 0 ? raw.slice(0, end) : raw;
      if (text !== "") message.lines.push({ text, line: message.lines.length + 1 });
      if (end >= 0) message = undefined;
      continue;
    }
    if (raw.startsWith("diff --git ")) {
      current = undefined;
      inHeader = true;
      continue;
    }
    if (inHeader && raw.startsWith("+++ ")) {
      const path = raw.slice(4).replace(/^"(.*)"$/, "$1");
      current = path === "/dev/null" ? undefined : { commit, file: path.replace(/^b\//, ""), lines: [] };
      if (current) out.push(current);
      continue;
    }
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
    if (hunk) {
      next = Number(hunk[1]);
      inHeader = false;
      continue;
    }
    if (current && !inHeader && raw.startsWith("+")) {
      current.lines.push({ text: raw.slice(1), line: next });
      next++;
    }
  }
  // Annotated tags carry their own tagger and message, which git log does not show.
  const tags = spawnSync("git", ["for-each-ref", "refs/tags", "--format=%00tag %(refname:short)%0aTagger: %(taggername) %(taggeremail)%0a%(contents)%01"], { cwd, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  if (tags.status !== 0 || tags.error) throw new Error("git for-each-ref failed");
  for (const block of tags.stdout.split("\0tag ").slice(1)) {
    const body = block.split("\x01")[0] ?? "";
    const [name = "", ...rest] = body.split("\n");
    const lines = rest.map((text, k) => ({ text, line: k + 1 })).filter((l) => l.text !== "" && l.text !== "Tagger:  ");
    if (lines.length > 0) out.push({ commit: `tag ${name}`.slice(0, 40), file: "(tag message)", lines });
  }
  return out;
}

export interface RunOptions {
  /** Scan the lines added in every commit (git log -p) instead of the tracked files. */
  history?: boolean;
}

export function run(
  cwd: string,
  env: NodeJS.ProcessEnv = process.env,
  log: (s: string) => void = (s) => console.log(s),
  opts: RunOptions = {},
): number {
  const terms = loadTerms(cwd, env);
  if (terms === undefined) {
    log("No denylist found, skipping (set WLM_DENYLIST in CI)");
    if (isPushToMain(env)) {
      log("::warning title=Denylist not set::The WLM_DENYLIST secret is not set, so personal terms were not checked on this push to main. Only the built-in contact patterns ran.");
    }
    if (env.WLM_DENYLIST_REQUIRED === "true") return 1;
  }
  const compiled = (terms ?? []).map((t) => ({ mask: maskTerm(t), re: termRegex(t) }));

  if (opts.history) {
    let commits: ReturnType<typeof addedLines>;
    try {
      commits = addedLines(cwd);
    } catch {
      log("denylist-check: could not read the history with git log (is this a git repo with commits?)");
      return 2;
    }
    const hits: Hit[] = [];
    for (const c of commits) for (const h of scanLines(c.file, c.lines, compiled)) hits.push({ ...h, file: `${c.commit}:${h.file}` });
    for (const h of hits) log(`${h.file}:${h.line}: ${h.what}`);
    const shas = new Set(commits.map((c) => c.commit)).size;
    if (hits.length > 0) {
      log(`denylist-check --history: ${hits.length} hit${hits.length === 1 ? "" : "s"}`);
      return 1;
    }
    const n = terms?.length ?? 0;
    log(`denylist-check --history: ok (${shas} commit${shas === 1 ? "" : "s"} with changes, ${n} term${n === 1 ? "" : "s"})`);
    return 0;
  }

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
    const exportHit = exportFileHit(file);
    if (exportHit) hits.push(exportHit);
    let buf: Buffer;
    try {
      buf = readFileSync(`${cwd}/${file}`);
    } catch {
      continue;
    }
    if (buf.subarray(0, 8000).includes(0)) continue;
    hits.push(...scanFile(file, buf.toString("utf8"), compiled));
  }
  for (const h of hits) log(h.line > 0 ? `${h.file}:${h.line}: ${h.what}` : `${h.file}: ${h.what}`);
  if (hits.length > 0) {
    log(`denylist-check: ${hits.length} hit${hits.length === 1 ? "" : "s"}`);
    return 1;
  }
  const n = terms?.length ?? 0;
  log(`denylist-check: ok (${files.length} tracked file${files.length === 1 ? "" : "s"}, ${n} term${n === 1 ? "" : "s"})`);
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

const USAGE = "Usage: node scripts/denylist-check.ts [--history]";

if (isMain()) {
  const args = process.argv.slice(2);
  const unknown = args.filter((a) => a !== "--history");
  if (unknown.length > 0) {
    console.error(`denylist-check: unknown argument ${JSON.stringify(unknown[0])}\n${USAGE}`);
    process.exitCode = 2;
  } else {
    process.exitCode = run(process.cwd(), process.env, (s) => console.log(s), { history: args.includes("--history") });
  }
}
