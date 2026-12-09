// The committed run file (evals/runs/<name>.json). It holds every output and every verdict, the hashes of every
// input it measured, and the numbers computed from them. Readers never trust the stored numbers: report and gate
// recompute them from the outputs and verdicts, and --fresh fails when they differ.
import { existsSync, readFileSync } from "node:fs";
import { z } from "zod";
import { Channel } from "../profile/schema.ts";
import { MessageKind, Persona } from "./task-schema.ts";
import { EvalError, zodProblems } from "./util.ts";
import { ConditionSchema, Sha, Side } from "./work.ts";

export const RUN_SCHEMA = "write-like-me/evals-run/v1";

const Counts = z.object({ error: z.number().nonnegative(), warning: z.number().nonnegative(), info: z.number().nonnegative() }).strict();
const CheckType = z.enum(["max-words", "mentions", "not-mentions", "asks-about"]);

export const DraftMetricsSchema = z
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

export const AggregateSchema = z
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

const Pairwise = z.object({ plain: AggregateSchema, skill: AggregateSchema }).strict();

export const QuestionStatsSchema = z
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

export const QuestionResultSchema = z
  .object({
    overall: QuestionStatsSchema,
    perTask: z.array(TaskTallySchema),
    perPersona: z.record(z.string(), QuestionStatsSchema),
    perChannel: z.record(z.string(), QuestionStatsSchema),
  })
  .strict();

const FaithCount = z.object({ drafts: z.number().int().nonnegative(), invented: z.number().int().nonnegative() }).strict();

export const ResultsSchema = z
  .object({
    deterministic: z.object({ overall: Pairwise, perPersona: z.record(z.string(), Pairwise) }).strict(),
    judged: z.object({ style: QuestionResultSchema, ai: QuestionResultSchema }).strict(),
    faith: z
      .object({
        plain: FaithCount,
        skill: FaithCount,
        perPersona: z.record(z.string(), z.object({ plain: FaithCount, skill: FaithCount }).strict()),
        hardFails: z.array(z.object({ task: z.string(), run: z.number().int(), condition: ConditionSchema, quotes: z.array(z.string()) }).strict()),
      })
      .strict(),
  })
  .strict();

export const FlagsSchema = z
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
        runs: z.number().int().positive(),
        split: z.enum(["dev", "test"]),
        /** Relative to the repo root. */
        tasksDir: z.string().min(1),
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
export type RunVoice = RunFile["voice"][number];
export type RunFaith = RunFile["faith"][number];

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
