// Small shared helpers for the eval harness: errors, hashing, seeded randomness, strict JSON lines and
// safe printing of untrusted text.
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, readdirSync, readlinkSync } from "node:fs";
import { join } from "node:path";
import type { ZodType } from "zod";

/** Bad input (missing files, invalid answers, incomplete work). The CLI prints the message and exits 2. */
export class EvalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EvalError";
  }
}

/** The inputs a run measured no longer match the repository, or a gate failed. The CLI exits 1. */
export class StaleError extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super(problems.join("\n"));
    this.name = "StaleError";
    this.problems = problems;
  }
}

export function sha256(data: string | Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}

export function fileSha256(path: string): string {
  return sha256(readFileSync(path));
}

/** sha256 over every file in a folder (sorted relative paths, lengths framed). Symlinks hash their target text. */
export function folderSha256(dir: string): string {
  if (!existsSync(dir)) return "missing";
  const files: string[] = [];
  const walk = (rel: string) => {
    for (const name of readdirSync(join(dir, rel)).sort()) {
      const r = rel === "" ? name : `${rel}/${name}`;
      if (lstatSync(join(dir, r)).isDirectory()) walk(r);
      else files.push(r);
    }
  };
  walk("");
  files.sort();
  const h = createHash("sha256");
  for (const f of files) {
    const st = lstatSync(join(dir, f));
    const bytes = st.isSymbolicLink() ? Buffer.from(`symlink:${readlinkSync(join(dir, f))}`) : readFileSync(join(dir, f));
    h.update(`${f}\0${bytes.length}\0`);
    h.update(bytes);
    h.update("\0");
  }
  return h.digest("hex");
}

/** mulberry32: a tiny seeded generator returning floats in [0, 1). Same seed, same sequence, everywhere. */
export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A seed derived from the run seed and a label, so each random step has its own stream. */
export function subSeed(seed: number, label: string): number {
  return parseInt(sha256(`${seed}:${label}`).slice(0, 8), 16);
}

/** Fisher-Yates shuffle returning a new array. Deterministic for a given seed and input order. */
export function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  const out = [...items];
  const rng = makeRng(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export function pad(n: number, width = 2): string {
  return String(n).padStart(width, "0");
}

/**
 * Parses JSON lines strictly: every non-blank line must be one JSON object. Prose, code fences or a JSON array fail.
 * Returns the raw objects with their line numbers; schema checks happen in the caller.
 */
export function readJsonObjectLines(text: string, label: string): Array<{ line: number; value: Record<string, unknown> }> {
  const out: Array<{ line: number; value: Record<string, unknown> }> = [];
  const problems: string[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    if (raw.trim() === "") return;
    let v: unknown;
    try {
      v = JSON.parse(raw);
    } catch {
      problems.push(`${label}:${i + 1}: not a JSON object (prose, a code fence or broken JSON): ${oneLine(raw).slice(0, 60)}`);
      return;
    }
    if (typeof v !== "object" || v === null || Array.isArray(v)) problems.push(`${label}:${i + 1}: expected a JSON object`);
    else out.push({ line: i + 1, value: v as Record<string, unknown> });
  });
  if (problems.length > 0) throw new EvalError(limitList(problems));
  return out;
}

export function zodProblems(schema: ZodType, value: unknown): string[] {
  const r = schema.safeParse(value);
  if (r.success) return [];
  return r.error.issues.map((x) => `${x.path.join(".") || "(object)"}: ${x.message}`);
}

export function limitList(lines: readonly string[], max = 20): string {
  return `${lines.slice(0, max).join("\n")}${lines.length > max ? `\n...and ${lines.length - max} more` : ""}`;
}

/* eslint-disable no-control-regex */
const UNSAFE = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\u2066-\u2069\ufeff]|[\u{e0000}-\u{e007f}]/gu;
/* eslint-enable no-control-regex */

/** Escapes control, invisible and bidi characters (keeps newlines and tabs). For printing untrusted text. */
export function escapeUnsafe(text: string): string {
  return text.replace(UNSAFE, (c) => `\\u{${(c.codePointAt(0) ?? 0).toString(16)}}`);
}

/** One safe line: unsafe characters escaped, line breaks shown as spaces. */
export function oneLine(text: string): string {
  return escapeUnsafe(text).replace(/[\r\n\t]+/g, " ").trim();
}

/** Rounds for display only. Stored and compared values are never rounded. */
export function fmt(n: number | null | undefined, digits = 3): string {
  return n === null || n === undefined ? "n/a" : n.toFixed(digits);
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Whitespace-normalised text, for comparing outputs. */
export function normaliseText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** Words for length checks: whitespace-separated tokens with at least one letter or digit. */
export function countWords(text: string): number {
  return (text.match(/\S+/g) ?? []).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}
