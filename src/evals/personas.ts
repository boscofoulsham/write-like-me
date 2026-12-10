// Persona inputs: the fact sheet (what an agent may say), the voice profile (skill and profile conditions) and the
// held-out judge samples (real messages by the person, shown only to the style judge).
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import type { Persona } from "./task-schema.ts";
import { EvalError, sha256 } from "./util.ts";

export const factsPath = (root: string, persona: string) => join(root, "evals", "personas", persona, "facts.md");
export const judgeSamplesPath = (root: string, persona: string) => join(root, "evals", "personas", persona, "judge-samples.md");
/** The default folder of the voice profiles the skill and profile conditions see, relative to the repo root. */
export const DEFAULT_PROFILES_DIR = "voice";
/** A profiles folder as recorded in work and run files (relative to the repo root, or absolute) as a path. */
export const profilesDirPath = (root: string, dir: string = DEFAULT_PROFILES_DIR) => (isAbsolute(dir) ? dir : join(root, dir));
/** <profiles dir>/<persona>.md; the profiles dir defaults to voice/ (evals prepare --profiles picks another). */
export const profilePath = (root: string, persona: string, dir: string = DEFAULT_PROFILES_DIR) => join(profilesDirPath(root, dir), `${persona}.md`);
export const skillDir = (root: string) => join(root, "skills", "write-like-me");

export interface JudgeSample {
  channel: string | null;
  text: string;
}

/** Splits judge-samples.md on lines of ---. A first line "channel: x" labels the sample and is removed. */
export function parseJudgeSamples(text: string): JudgeSample[] {
  return text
    .split(/^\s*---\s*$/m)
    .map((s) => s.replace(/^\s*\n/, "").trimEnd())
    .filter((s) => s.trim() !== "")
    .map((s) => {
      const m = /^channel:\s*(\S+)\s*\n/.exec(s);
      return m ? { channel: m[1] ?? null, text: s.slice(m[0].length).trim() } : { channel: null, text: s.trim() };
    })
    .filter((s) => s.text !== "");
}

/** The first name from a fact sheet: "First name Bosco." if present, else the first word of the heading. */
function firstNameFrom(facts: string, fallback: string): string {
  const m = /First name:?\s+(\p{Lu}[\p{L}'-]*)/u.exec(facts);
  if (m?.[1]) return m[1];
  const h = /^#\s+(\p{Lu}[\p{L}'-]*)/mu.exec(facts);
  if (h?.[1]) return h[1];
  return fallback.split("-")[0] ?? fallback;
}

export interface PersonaFiles {
  id: Persona;
  firstName: string;
  facts: string;
  factsSha256: string;
}

function readRequired(path: string, what: string): Buffer {
  if (!existsSync(path)) throw new EvalError(`${what} is missing: ${path}`);
  return readFileSync(path);
}

export function readPersonaFacts(root: string, persona: Persona): PersonaFiles {
  const raw = readRequired(factsPath(root, persona), `the fact sheet for ${persona}`);
  const facts = raw.toString("utf8");
  return { id: persona, firstName: firstNameFrom(facts, persona), facts, factsSha256: sha256(raw) };
}

export function readProfileText(root: string, persona: Persona, dir: string = DEFAULT_PROFILES_DIR): { text: string; sha256: string } {
  const raw = readRequired(profilePath(root, persona, dir), `the voice profile for ${persona}`);
  return { text: raw.toString("utf8"), sha256: sha256(raw) };
}

export function readJudgeSamples(root: string, persona: Persona): { samples: JudgeSample[]; sha256: string } {
  const raw = readRequired(judgeSamplesPath(root, persona), `the judge samples for ${persona}`);
  const samples = parseJudgeSamples(raw.toString("utf8"));
  if (samples.length === 0) throw new EvalError(`${judgeSamplesPath(root, persona)} has no samples`);
  return { samples, sha256: sha256(raw) };
}
