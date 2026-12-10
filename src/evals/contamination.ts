// Contamination check. The skill and the voice profiles must not carry an eval task's distinctive tokens (a figure, a
// five-word phrase), or the skill condition has seen part of the task. A profile's samples, templates and pairs must not
// share a five-word phrase with the same persona's held-out judge samples, or the style judge is comparing a draft with
// its own source. Tokens that are also in the persona's facts.md are shared facts: allowed, and reported.
// Known overlaps are listed with a note in evals/contamination.yml; a listed token that is no longer found fails too.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import { DEFAULT_PROFILES_DIR, factsPath, judgeSamplesPath, parseJudgeSamples, profilePath, profilesDirPath } from "./personas.ts";
import type { Task } from "./task-schema.ts";
import { EvalError } from "./util.ts";

const MIN_PHRASE_WORDS = 5;

/** Numbers without thousands commas, so 19,100 and 19100 are one token. */
const stripCommas = (s: string) => s.replace(/(?<=\d),(?=\d{3}(?!\d))/g, "");

/** A number, with an optional k, m or bn suffix (170k), not part of a longer word or number. Group 1 is the number. */
const NUMBER = /(?<![\w.])(\d+(?:\.\d+)?)(?:k|m|bn)?(?![\w]|\.\d)/gi;

/**
 * Distinctive numbers: three or more digits (170, 19,100) or a decimal (2.5, 93.7). Years (1900 to 2099) are left out:
 * they are too common to show contamination. Commas are dropped; a unit suffix (170k) or a percent sign is not part of
 * the token.
 */
export function distinctiveNumbers(text: string): string[] {
  const found = new Set<string>();
  for (const m of stripCommas(text).matchAll(NUMBER)) {
    const raw = m[1] ?? "";
    const digits = raw.replace(/\D/g, "").length;
    if (digits < 3 && !raw.includes(".")) continue;
    if (/^(19|20)\d\d$/.test(raw)) continue;
    found.add(raw);
  }
  return [...found].sort();
}

/** Lowercase words with punctuation, markdown and placeholder braces removed ({first_name} becomes first_name). Numbers keep their digits and decimal point. */
export function words(text: string): string[] {
  return stripCommas(text)
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[^\p{L}\p{N}_.']+/gu, " ")
    .replace(/(?<!\p{N})\.|\.(?!\p{N})/gu, " ")
    .replace(/'/g, "")
    .split(/\s+/)
    .filter(Boolean);
}

/** Maximal runs of at least n words found in both texts, as normalised words joined by spaces. */
export function sharedPhrases(a: string, b: string, n = MIN_PHRASE_WORDS): string[] {
  const aw = words(a);
  const bw = words(b);
  if (aw.length < n || bw.length < n) return [];
  const grams = new Set<string>();
  for (let i = 0; i + n <= bw.length; i++) grams.add(bw.slice(i, i + n).join(" "));
  const hit = aw.map(() => false);
  for (let i = 0; i + n <= aw.length; i++) if (grams.has(aw.slice(i, i + n).join(" "))) for (let j = i; j < i + n; j++) hit[j] = true;
  const out: string[] = [];
  for (let i = 0; i < aw.length; ) {
    if (!hit[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j < aw.length && hit[j]) j++;
    out.push(aw.slice(i, j).join(" "));
    i = j;
  }
  return [...new Set(out)].sort();
}

const isNumberToken = (t: string) => /^\d[\d,]*(?:\.\d+)?$/.test(t);

/** True when token occurs in text: as a whole number if it is one, else as a run of whole words. */
export function containsToken(text: string, token: string): boolean {
  if (isNumberToken(token)) {
    const num = stripCommas(token).replace(/\./g, "\\.");
    return new RegExp(`(?<![\\w.])${num}(?:k|m|bn)?(?![\\w]|\\.\\d)`, "i").test(stripCommas(text));
  }
  return ` ${words(text).join(" ")} `.includes(` ${words(token).join(" ")} `);
}

/** Every text file under dir as [path relative to base, text]. Skips binary-looking files. */
function textFiles(dir: string, base: string): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  if (!existsSync(dir)) return out;
  const walk = (d: string) => {
    for (const name of readdirSync(d).sort()) {
      const p = join(d, name);
      const st = statSync(p);
      if (st.isDirectory()) walk(p);
      else if (st.isFile()) {
        const text = readFileSync(p, "utf8");
        if (!text.includes("\0")) out.push([relative(base, p).split("\\").join("/"), text]);
      }
    }
  };
  walk(dir);
  return out;
}

/**
 * The files the skill condition sees: everything in skills/write-like-me/ and every *.md in the profiles folder
 * (relative to root, default voice), labelled by their path relative to root.
 */
export function exposedFiles(root: string, profilesDir: string = DEFAULT_PROFILES_DIR): Array<[string, string]> {
  const dir = profilesDirPath(root, profilesDir);
  const label = relative(root, dir).split("\\").join("/");
  const profiles = existsSync(dir)
    ? readdirSync(dir)
        .filter((n) => n.endsWith(".md"))
        .sort()
        .map((n): [string, string] => [`${label}/${n}`, readFileSync(join(dir, n), "utf8")])
    : [];
  return [...textFiles(join(root, "skills", "write-like-me"), root), ...profiles];
}

/** The task text a generator sees: the request, the facts and the thread. */
const taskText = (t: Task) => [t.request, ...t.facts, t.thread ?? ""].join("\n");

export interface Overlap {
  kind: "number" | "phrase";
  token: string;
  files: string[];
  /** Also in the persona's facts.md: a shared fact, allowed and reported. */
  sharedFact: boolean;
}

export function findTaskOverlaps(task: Task, files: ReadonlyArray<[string, string]>, personaFacts: string): Overlap[] {
  const text = taskText(task);
  const found = new Map<string, Overlap>();
  const add = (kind: Overlap["kind"], token: string, file: string) => {
    const o = found.get(token) ?? { kind, token, files: [], sharedFact: containsToken(personaFacts, token) };
    if (!o.files.includes(file)) o.files.push(file);
    found.set(token, o);
  };
  for (const num of distinctiveNumbers(text)) for (const [name, body] of files) if (containsToken(body, num)) add("number", num, name);
  for (const [name, body] of files) for (const p of sharedPhrases(text, body)) add("phrase", p, name);
  return [...found.values()].sort((a, b) => a.token.localeCompare(b.token));
}

/** The person's own text in a voice profile: samples, templates and pairs from the YAML frontmatter. */
export function profileOwnText(markdown: string, label: string): string {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n|$)/.exec(markdown);
  if (!m) throw new EvalError(`${label}: no YAML frontmatter`);
  let doc: unknown;
  try {
    doc = parseYaml(m[1] ?? "");
  } catch (e) {
    throw new EvalError(`${label}: frontmatter is not valid YAML (${(e as Error).message.split("\n")[0]})`);
  }
  const d = (doc ?? {}) as { samples?: Array<{ text?: unknown }>; templates?: Array<{ text?: unknown }>; pairs?: Array<{ good?: unknown; bad?: unknown }> };
  const parts: string[] = [];
  const push = (v: unknown) => {
    if (typeof v === "string") parts.push(v);
  };
  for (const s of d.samples ?? []) push(s?.text);
  for (const t of d.templates ?? []) push(t?.text);
  for (const p of d.pairs ?? []) {
    push(p?.good);
    push(p?.bad);
  }
  return parts.join("\n\n");
}

/** Five-word phrases shared between a profile's own text and the judge samples, compared sample by sample. */
export function profileJudgeOverlaps(profileMarkdown: string, judgeSamplesText: string, label: string): string[] {
  const own = profileOwnText(profileMarkdown, label);
  const out = new Set<string>();
  for (const s of parseJudgeSamples(judgeSamplesText)) for (const p of sharedPhrases(s.text, own)) out.add(p);
  return [...out].sort();
}

const Entry = z.object({ token: z.string().min(1), note: z.string().min(10), answer: z.boolean().default(false) }).strict();
const ProfileEntry = z.object({ phrase: z.string().min(1), note: z.string().min(10) }).strict();
const FileSchema = z
  .object({
    version: z.literal(1),
    tasks: z.record(z.string(), z.array(Entry)).nullable().default({}),
    profiles: z.record(z.string(), z.array(ProfileEntry)).nullable().default({}),
  })
  .strict();

export interface Allowlist {
  tasks: Record<string, Array<{ token: string; note: string; answer: boolean }>>;
  profiles: Record<string, Array<{ phrase: string; note: string }>>;
}

/** Reads evals/contamination.yml. A missing file is an empty allowlist; an invalid one is an error. */
export function readAllowlist(path: string): Allowlist {
  if (!existsSync(path)) return { tasks: {}, profiles: {} };
  let doc: unknown;
  try {
    doc = parseYaml(readFileSync(path, "utf8"));
  } catch (e) {
    throw new EvalError(`${path} is not valid YAML: ${(e as Error).message.split("\n")[0]}`);
  }
  const r = FileSchema.safeParse(doc ?? { version: 1 });
  if (!r.success) throw new EvalError(`${path} is invalid: ${r.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
  return { tasks: r.data.tasks ?? {}, profiles: r.data.profiles ?? {} };
}

/** Compares found tokens with the allowlist: unlisted ones fail, and so do listed ones that are no longer found. */
export function compareWithAllowlist(found: readonly string[], listed: readonly string[]): { unlisted: string[]; stale: string[] } {
  const norm = (t: string) => (isNumberToken(t) ? stripCommas(t) : words(t).join(" "));
  const l = new Set(listed.map(norm));
  const f = new Set(found.map(norm));
  return { unlisted: found.filter((t) => !l.has(norm(t))), stale: listed.filter((t) => !f.has(norm(t))) };
}

/**
 * The contamination checks for one set of tasks and one profiles folder, as evals prepare runs them before it writes a
 * packet: every distinctive token of a task found in the skill or a profile must be a shared fact (also in the persona's
 * facts.md) or be listed for that task in evals/contamination.yml, and every five-word phrase a persona's profile shares
 * with its judge samples must be listed for that persona. Listed entries that are no longer found are not a problem here
 * (the contamination test checks the list itself against voice/). Empty means clean.
 */
export function contaminationProblems(root: string, tasks: readonly Task[], profilesDir: string = DEFAULT_PROFILES_DIR): string[] {
  const allow = readAllowlist(join(root, "evals", "contamination.yml"));
  const exposed = exposedFiles(root, profilesDir);
  const read = (path: string) => (existsSync(path) ? readFileSync(path, "utf8") : null);
  const problems: string[] = [];
  for (const t of tasks) {
    const found = findTaskOverlaps(t, exposed, read(factsPath(root, t.persona)) ?? "").filter((o) => !o.sharedFact);
    const { unlisted } = compareWithAllowlist(found.map((o) => o.token), (allow.tasks[t.id] ?? []).map((e) => e.token));
    for (const tok of unlisted) {
      const o = found.find((x) => x.token === tok);
      problems.push(`task ${t.id}: ${o?.kind ?? "token"} "${tok}" is in ${o?.files.join(", ") ?? "?"}: remove it, or list it with a note in evals/contamination.yml`);
    }
  }
  for (const persona of [...new Set(tasks.map((t) => t.persona))].sort()) {
    const profile = read(profilePath(root, persona, profilesDir));
    const judge = read(judgeSamplesPath(root, persona));
    if (profile === null || judge === null) continue;
    const label = relative(root, profilePath(root, persona, profilesDir)).split("\\").join("/");
    const found = profileJudgeOverlaps(profile, judge, label);
    const { unlisted } = compareWithAllowlist(found, (allow.profiles[persona] ?? []).map((e) => e.phrase));
    for (const p of unlisted) problems.push(`${label} shares "${p}" with the judge samples of ${persona}: rewrite the profile, or list the phrase with a note in evals/contamination.yml`);
  }
  return problems;
}
