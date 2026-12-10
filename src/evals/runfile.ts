// The committed run file (evals/runs/<name>.json). It holds every output and every verdict, the hashes of every
// input it measured, and the numbers computed from them. Readers never trust the stored numbers: report and gate
// recompute them from the outputs and verdicts, and --fresh fails when they differ.
import { existsSync, readFileSync } from "node:fs";
import { z } from "zod";
import { Channel } from "../profile/schema.ts";
import { MessageKind, Persona } from "./task-schema.ts";
import { EvalError, zodProblems } from "./util.ts";
import type { Baseline } from "./prompts.ts";
import { BaselineSchema, ConditionSchema, Sha, Side } from "./work.ts";

export const RUN_SCHEMA = "write-like-me/evals-run/v1";

const Counts = z.object({ error: z.number().nonnegative(), warning: z.number().nonnegative(), info: z.number().nonnegative() }).strict();
const CheckType = z.enum(["max-words", "mentions", "not-mentions", "asks-about"]);

const DraftMetricsSchema = z
  .object({
    generic: Counts,
    withProfile: Counts,
    genericErrorRules: z.array(z.string()),
    unsupportedClaims: z.number().int().nonnegative(),
    unsupported: z.array(z.string()),
    firstPersonRate: z.number().min(0).max(1),
    words: z.number().int().nonnegative(),
    channelNorm: z.number().int().positive().nullable(),
    overNorm: z.boolean().nullable(),
    checks: z.array(z.object({ type: CheckType, target: z.string(), pass: z.boolean() }).strict()),
  })
  .strict();

const AggregateSchema = z
  .object({
    drafts: z.number().int().nonnegative(),
    generic: Counts,
    genericMean: Counts,
    withProfile: Counts,
    withProfileMean: Counts,
    draftsWithGenericError: z.number().int().nonnegative(),
    unsupportedClaims: z.number().int().nonnegative(),
    unsupportedMean: z.number().nonnegative(),
    firstPersonRateMean: z.number().min(0).max(1),
    wordsMean: z.number().nonnegative(),
    normed: z.number().int().nonnegative(),
    overNorm: z.number().int().nonnegative(),
    checks: z
      .object({
        total: z.number().int().nonnegative(),
        passed: z.number().int().nonnegative(),
        rate: z.number().min(0).max(1).nullable(),
        byType: z.record(z.string(), z.object({ total: z.number().int().nonnegative(), passed: z.number().int().nonnegative() }).strict()),
      })
      .strict(),
  })
  .strict();

/**
 * Per-condition values keyed by the run's actual conditions: skill and its baseline (plain or profile). Exactly one
 * baseline key is present. Older run files have plain and skill.
 */
function byCondition<T extends z.ZodType>(value: T) {
  return z
    .object({ plain: value.optional(), profile: value.optional(), skill: value })
    .strict()
    .refine((v) => (v.plain === undefined) !== (v.profile === undefined), { message: "needs skill and exactly one baseline (plain or profile)" });
}

/** The baseline's entry of a per-condition record. Throws when the record has no entry for that baseline. */
export function baselineOf<T>(rec: { plain?: T | undefined; profile?: T | undefined }, baseline: Baseline): T {
  const v = rec[baseline];
  if (v === undefined) throw new EvalError(`the results have no ${baseline} entry: the run compares skill with another baseline`);
  return v;
}

/** A per-condition record for skill and the given baseline. */
export function pairFor<T>(baseline: Baseline, base: T, skill: T): { plain?: T; profile?: T; skill: T } {
  return baseline === "plain" ? { plain: base, skill } : { profile: base, skill };
}

/** The run's baseline: what the skill draft was compared against. Absent (older run files) means plain. */
export const runBaseline = (run: { meta: { baseline?: Baseline | undefined } }): Baseline => run.meta.baseline ?? "plain";

const Pairwise = byCondition(AggregateSchema);

const QuestionStatsSchema = z
  .object({
    n: z.number().int().nonnegative(),
    tasks: z.number().int().nonnegative(),
    wins: z.number().int().nonnegative(),
    losses: z.number().int().nonnegative(),
    ties: z.number().int().nonnegative(),
    winRate: z.number().min(0).max(1).nullable(),
    tiesHalf: z.number().min(0).max(1).nullable(),
    bootstrap: z.tuple([z.number(), z.number()]).nullable(),
  })
  .strict();

const TaskTallySchema = z.object({ task: z.string(), wins: z.number().int(), losses: z.number().int(), ties: z.number().int() }).strict();

const QuestionResultSchema = z
  .object({
    overall: QuestionStatsSchema,
    perTask: z.array(TaskTallySchema),
    perPersona: z.record(z.string(), QuestionStatsSchema),
    perChannel: z.record(z.string(), QuestionStatsSchema),
  })
  .strict();

const FaithCount = z.object({ drafts: z.number().int().nonnegative(), invented: z.number().int().nonnegative() }).strict();

const ResultsSchema = z
  .object({
    deterministic: z.object({ overall: Pairwise, perPersona: z.record(z.string(), Pairwise) }).strict(),
    judged: z.object({ style: QuestionResultSchema, ai: QuestionResultSchema }).strict(),
    faith: z
      .object({
        plain: FaithCount.optional(),
        profile: FaithCount.optional(),
        skill: FaithCount,
        perPersona: z.record(z.string(), byCondition(FaithCount)),
        hardFails: z.array(z.object({ task: z.string(), run: z.number().int(), condition: ConditionSchema, quotes: z.array(z.string()) }).strict()),
      })
      .strict()
      .refine((v) => (v.plain === undefined) !== (v.profile === undefined), { message: "needs skill and exactly one baseline (plain or profile)" }),
  })
  .strict();

const FlagsSchema = z
  .object({
    /** Runs of one task and condition whose outputs are identical (after whitespace normalisation): not independent samples. */
    identicalOutputs: z.array(z.object({ task: z.string(), condition: ConditionSchema, runs: z.array(z.number().int()) }).strict()),
    /** Outputs that could reveal their condition to a judge (mention a skill, a profile, the tool). Reported, not removed. */
    leaks: z.array(z.object({ task: z.string(), run: z.number().int(), condition: ConditionSchema, match: z.string() }).strict()),
    /** Faith judge quotes that do not appear in the draft they were quoted from. */
    quotesNotFound: z.array(z.object({ task: z.string(), run: z.number().int(), condition: ConditionSchema, quote: z.string() }).strict()),
  })
  .strict();

export const RunFileSchema = z
  .object({
    schema: z.literal(RUN_SCHEMA),
    meta: z
      .object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        generatorModel: z.string().min(1),
        judgeModel: z.string().min(1),
        method: z.literal("claude-code-subagent-packets"),
        seed: z.number().int().nonnegative(),
        /** What the skill was compared against. Absent (older run files) means plain. */
        baseline: BaselineSchema.optional(),
        runs: z.number().int().positive(),
        split: z.enum(["dev", "test"]),
        /** Relative to the repo root. */
        tasksDir: z.string().min(1),
        /** Folder of the voice profiles the skill and profile conditions saw, relative to the repo root. Absent means voice. */
        profilesDir: z.string().min(1).optional(),
        notes: z.string(),
      })
      .strict(),
    hashes: z
      .object({
        skill: Sha,
        profiles: z.record(z.string(), Sha),
        facts: z.record(z.string(), Sha),
        judgeSamples: z.record(z.string(), Sha),
        tasks: z.record(z.string(), Sha),
      })
      .strict(),
    tasks: z.array(z.object({ id: z.string(), persona: Persona, channel: Channel, kind: MessageKind }).strict()),
    outputs: z.array(z.object({ task: z.string(), run: z.number().int().positive(), condition: ConditionSchema, text: z.string().min(1), metrics: DraftMetricsSchema }).strict()),
    voice: z.array(
      z
        .object({
          task: z.string(),
          run: z.number().int().positive(),
          skillIs: Side,
          style: z.enum(["A", "B", "tie"]),
          style_reason: z.string(),
          ai: z.enum(["A", "B", "tie"]),
          ai_reason: z.string(),
        })
        .strict(),
    ),
    faith: z.array(
      z
        .object({
          task: z.string(),
          run: z.number().int().positive(),
          skillIs: Side,
          unsupported_a: z.array(z.string()),
          invented_a: z.boolean(),
          unsupported_b: z.array(z.string()),
          invented_b: z.boolean(),
        })
        .strict(),
    ),
    results: ResultsSchema,
    flags: FlagsSchema,
  })
  .strict();

export type RunFile = z.infer<typeof RunFileSchema>;
export type Results = z.infer<typeof ResultsSchema>;
export type Flags = z.infer<typeof FlagsSchema>;
export type RunOutput = RunFile["outputs"][number];

export function parseRunFile(raw: unknown, label: string): RunFile {
  const problems = zodProblems(RunFileSchema, raw);
  if (problems.length > 0) throw new EvalError(`${label} is not a valid run file:\n${problems.slice(0, 10).join("\n")}`);
  return RunFileSchema.parse(raw);
}

export function readRunFile(path: string): RunFile {
  if (!existsSync(path)) throw new EvalError(`run file not found: ${path}`);
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new EvalError(`${path} is not valid JSON`);
  }
  return parseRunFile(raw, path);
}
