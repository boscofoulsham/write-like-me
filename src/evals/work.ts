// The packet-mode work folder: what prepare writes, what generators and judges read and write, and the keys
// that unblind it. Everything the subagents see is under gen/ and judge/; the keys live in key/.
//
//   work.json             split, runs, seed, baseline, tasks and profiles folders and the hashes of every input, taken at prepare and
//                         judge-prepare
//   manifest.json         generator groups (opaque names, packet ids only)
//   gen/<group>/<id>.md   one generation packet per (task, run, condition)
//   answers/<id>.md       written by generators
//   judge-manifest.json   judge groups (type voice or faith, packet ids only)
//   judge/<group>/<id>.md one judge packet per (task, run, type)
//   verdicts/<group>.jsonl written by judges, one JSON line per packet
//   key/gen.json          packet -> task, persona, run, condition
//   key/judge.json        pair -> task, run, which side is the skill draft, packet ids
//   instructions/         the exact instructions for generator and judge subagents
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import { BASELINES, type Baseline, CONDITIONS } from "./prompts.ts";
import { DEFAULT_PROFILES_DIR } from "./personas.ts";
import { Persona } from "./task-schema.ts";
import { EvalError, sha256, zodProblems } from "./util.ts";

export const Sha = z.string().regex(/^[0-9a-f]{64}$/);
export const ConditionSchema = z.enum(CONDITIONS);
/** What the skill is compared against. Absent in older work and run files, which means plain. */
export const BaselineSchema = z.enum(BASELINES);
export const Side = z.enum(["A", "B"]);

export const InputHashes = z
  .object({
    skill: Sha,
    profiles: z.record(z.string(), Sha),
    facts: z.record(z.string(), Sha),
    tasks: z.record(z.string(), Sha),
  })
  .strict();
export type InputHashes = z.infer<typeof InputHashes>;

export const WorkMeta = z
  .object({
    version: z.literal(1),
    split: z.enum(["dev", "test"]),
    runs: z.number().int().positive(),
    seed: z.number().int().nonnegative(),
    /** The condition the skill is compared against. Absent (older work folders) means plain. */
    baseline: BaselineSchema.optional(),
    /** Relative to the repo root, with forward slashes. */
    tasksDir: z.string().min(1),
    /** Folder of the voice profiles (<dir>/<persona>.md), relative to the repo root. Absent (older work folders) means voice. */
    profilesDir: z.string().min(1).optional(),
    created: z.string(),
    personas: z.array(Persona),
    firstNames: z.record(z.string(), z.string()),
    hashes: InputHashes,
    judge: z
      .object({
        prepared: z.string(),
        judgeSamples: z.record(z.string(), Sha),
      })
      .strict()
      .optional(),
  })
  .strict();
export type WorkMeta = z.infer<typeof WorkMeta>;

export const workBaseline = (meta: { baseline?: Baseline | undefined }): Baseline => meta.baseline ?? "plain";

/** The folder the voice profiles were read from, in a work or run file's meta. Absent (older files) means voice. */
export const metaProfilesDir = (meta: { profilesDir?: string | undefined }): string => meta.profilesDir ?? DEFAULT_PROFILES_DIR;

export const GenManifest = z
  .object({ groups: z.array(z.object({ id: z.string().regex(/^g\d+$/), packets: z.array(z.string()) }).strict()) })
  .strict();
export type GenManifest = z.infer<typeof GenManifest>;

export const GenKey = z
  .object({
    packets: z.record(z.string(), z.object({ task: z.string(), persona: Persona, run: z.number().int().positive(), condition: ConditionSchema, group: z.string() }).strict()),
    groups: z.record(z.string(), z.object({ run: z.number().int().positive(), condition: ConditionSchema }).strict()),
  })
  .strict();
export type GenKey = z.infer<typeof GenKey>;

export const JudgeType = z.enum(["voice", "faith"]);
export type JudgeType = z.infer<typeof JudgeType>;

export const JudgeManifest = z
  .object({ groups: z.array(z.object({ id: z.string().regex(/^jg\d+$/), type: JudgeType, packets: z.array(z.string()) }).strict()) })
  .strict();
export type JudgeManifest = z.infer<typeof JudgeManifest>;

const JudgePairObject = z
  .object({
    task: z.string(),
    run: z.number().int().positive(),
    /** Which side the skill draft is on. The baseline draft is on the other side. */
    skillIs: Side,
    voicePacket: z.string(),
    faithPacket: z.string(),
    /** Generation packet ids of the baseline and skill drafts. */
    baselinePacket: z.string(),
    skillPacket: z.string(),
  })
  .strict();
/** Older work folders call the baseline packet plainPacket (the baseline was always plain); read them unchanged. */
export const JudgePair = z.preprocess((v) => {
  if (typeof v !== "object" || v === null || Array.isArray(v) || !("plainPacket" in v) || "baselinePacket" in v) return v;
  const { plainPacket, ...rest } = v as Record<string, unknown>;
  return { ...rest, baselinePacket: plainPacket };
}, JudgePairObject);
export type JudgePair = z.infer<typeof JudgePair>;

export const JudgeKey = z.object({ pairs: z.array(JudgePair) }).strict();
export type JudgeKey = z.infer<typeof JudgeKey>;

export const paths = (work: string) => ({
  meta: join(work, "work.json"),
  manifest: join(work, "manifest.json"),
  judgeManifest: join(work, "judge-manifest.json"),
  genKey: join(work, "key", "gen.json"),
  judgeKey: join(work, "key", "judge.json"),
  gen: join(work, "gen"),
  answers: join(work, "answers"),
  judge: join(work, "judge"),
  verdicts: join(work, "verdicts"),
  instructions: join(work, "instructions"),
});

export function writeJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

export function readJson<T>(path: string, schema: z.ZodType<T>, what: string): T {
  if (!existsSync(path)) throw new EvalError(`${what} is missing: ${path}`);
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new EvalError(`${what} is not valid JSON: ${path}`);
  }
  const problems = zodProblems(schema, raw);
  if (problems.length > 0) throw new EvalError(`${what} is invalid (${path}):\n${problems.slice(0, 10).join("\n")}`);
  return schema.parse(raw);
}

/** Opaque id: a hash of the seed and what the packet is, so the id itself gives nothing away. */
export function opaqueId(prefix: "p" | "j", seed: number, parts: ReadonlyArray<string | number>): string {
  return `${prefix}-${createId(`${seed}|${parts.join("|")}`)}`;
}

function createId(text: string): string {
  return sha256(`write-like-me-evals|${text}`).slice(0, 12);
}
