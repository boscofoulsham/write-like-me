// `write-like-me evals <command>`: packet-mode eval harness. No API calls: Claude Code subagents generate and judge by
// reading packet files and writing answer files. Exit codes: 0 fine, 1 stale run, failed gate or failed claim,
// 2 bad usage or invalid input.
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { RunCache, evaluateClaim, loadRunChecked, readClaims } from "./claims.ts";
import { computeResults } from "./analyse.ts";
import { type LoadedAudit, auditProblems, readAudit } from "./audit.ts";
import { judgePrepare } from "./judge.ts";
import { prepareWork } from "./prepare.ts";
import { renderReport } from "./report.ts";
import { BASELINES, type Baseline } from "./prompts.ts";
import { readRunFile } from "./runfile.ts";
import { scoreWork } from "./score.ts";
import { EvalError, StaleError, escapeUnsafe, fileSha256, oneLine } from "./util.ts";

type Io = { out: (s: string) => void; err: (s: string) => void };

const DEFAULT_ROOT = fileURLToPath(new URL("../..", import.meta.url));

export const USAGE = `usage: write-like-me evals <command> [flags]

commands:
  prepare        --split dev|test --seed N --out DIR [--runs 3] [--baseline plain|profile] [--tasks DIR] [--profiles DIR] [--root DIR]
  judge-prepare  --work DIR [--root DIR]
  score          --work DIR --out FILE --generator-model NAME --judge-model NAME [--notes TEXT] [--date YYYY-MM-DD] [--root DIR]
  report         --run FILE [--fresh] [--root DIR]
  gate           [--claims evals/claims.yml] [--root DIR]

See evals/README.md.
`;

class UsageError extends Error {}

type Spec = Record<string, { type: "string" | "boolean" }>;

function parse(argv: string[], options: Spec, required: readonly string[]): Record<string, string | boolean | undefined> {
  let values: Record<string, string | boolean | undefined>;
  try {
    values = parseArgs({ args: argv, options: { ...options, root: { type: "string" }, help: { type: "boolean" } }, strict: true, allowPositionals: false }).values as Record<string, string | boolean | undefined>;
  } catch (e) {
    throw new UsageError((e as Error).message.split("\n")[0] ?? "bad flags");
  }
  for (const r of required) if (values[r] === undefined || values[r] === "") throw new UsageError(`--${r} is required`);
  return values;
}

function intFlag(v: string | boolean | undefined, name: string, dflt?: number): number {
  if (v === undefined && dflt !== undefined) return dflt;
  if (typeof v !== "string" || !/^\d+$/.test(v)) throw new UsageError(`--${name} must be a non-negative integer`);
  const n = Number(v);
  if (!Number.isSafeInteger(n)) throw new UsageError(`--${name} is too large`);
  return n;
}

const str = (v: string | boolean | undefined) => (typeof v === "string" ? v : undefined);

async function prepareCmd(argv: string[], io: Io): Promise<number> {
  const v = parse(
    argv,
    { split: { type: "string" }, runs: { type: "string" }, seed: { type: "string" }, out: { type: "string" }, tasks: { type: "string" }, profiles: { type: "string" }, baseline: { type: "string" } },
    ["split", "seed", "out"],
  );
  const split = str(v.split);
  if (split !== "dev" && split !== "test") throw new UsageError("--split must be dev or test");
  const baselineFlag = str(v.baseline) ?? "plain";
  if (!(BASELINES as readonly string[]).includes(baselineFlag)) throw new UsageError(`--baseline must be ${BASELINES.join(" or ")}`);
  const baseline = baselineFlag as Baseline;
  const runs = intFlag(v.runs, "runs", 3);
  if (runs < 1) throw new UsageError("--runs must be at least 1");
  const root = resolve(str(v.root) ?? DEFAULT_ROOT);
  const tasks = str(v.tasks);
  const profiles = str(v.profiles);
  const r = prepareWork({ root, split, runs, seed: intFlag(v.seed, "seed"), out: str(v.out) ?? "", baseline, ...(tasks ? { tasksDir: resolve(tasks) } : {}), ...(profiles ? { profilesDir: resolve(profiles) } : {}) });
  const lines = [
    `Prepared ${r.packets} generation packets in ${r.groups.length} groups at ${r.work} (split ${split}, ${runs} run(s), skill vs ${r.baseline}, profiles from ${r.profilesDir}/).`,
    "",
    "Groups (one generator subagent per group; any order, in parallel is fine):",
    ...r.groups.map((g) => `  ${g.id}  ${g.packets.length} packet(s)`),
    "",
    "Instruction for each generator subagent (replace {GROUP} with its group name; also in instructions/generator.md,",
    "and ready to paste with the group's packet paths in instructions/<group>.md):",
    "",
    r.instruction,
    "",
    `When every group is done: write-like-me evals judge-prepare --work ${r.work}`,
  ];
  io.out(`${lines.join("\n")}\n`);
  return 0;
}

async function judgePrepareCmd(argv: string[], io: Io): Promise<number> {
  const v = parse(argv, { work: { type: "string" } }, ["work"]);
  const root = resolve(str(v.root) ?? DEFAULT_ROOT);
  const work = resolve(str(v.work) ?? "");
  const r = judgePrepare(root, work);
  const lines = [
    `Prepared ${r.pairs} blind pairs (skill vs ${r.baseline}) as ${r.groups.reduce((a, g) => a + g.packets.length, 0)} judge packets in ${r.groups.length} groups at ${work}/judge.`,
    "",
    "Groups (one judge subagent per group; never a generator, never one that has seen key/; ready-to-paste instructions",
    "with the packet paths are in instructions/<group>.md):",
    ...r.groups.map((g) => `  ${g.id}  ${g.type}  ${g.packets.length} packet(s)`),
    "",
    "Instruction for each voice judge (replace {GROUP}; also in instructions/judge-voice.md):",
    "",
    r.instructions.voice,
    "",
    "Instruction for each faith judge (replace {GROUP}; also in instructions/judge-faith.md):",
    "",
    r.instructions.faith,
    "",
    `When every group is done: write-like-me evals score --work ${work} --out evals/runs/<name>.json --generator-model <model> --judge-model <model>`,
  ];
  io.out(`${lines.join("\n")}\n`);
  return 0;
}

async function scoreCmd(argv: string[], io: Io): Promise<number> {
  const v = parse(
    argv,
    { work: { type: "string" }, out: { type: "string" }, "generator-model": { type: "string" }, "judge-model": { type: "string" }, notes: { type: "string" }, date: { type: "string" } },
    ["work", "out", "generator-model", "judge-model"],
  );
  const date = str(v.date);
  if (date !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new UsageError("--date must be YYYY-MM-DD");
  const root = resolve(str(v.root) ?? DEFAULT_ROOT);
  const out = resolve(str(v.out) ?? "");
  const run = scoreWork({
    root,
    work: str(v.work) ?? "",
    out,
    generatorModel: str(v["generator-model"]) ?? "",
    judgeModel: str(v["judge-model"]) ?? "",
    ...(str(v.notes) !== undefined ? { notes: str(v.notes) } : {}),
    ...(date ? { date } : {}),
  });
  io.out(renderReport(run, run.results, out, { runSha256: fileSha256(out) }));
  io.out(`\nWrote ${out}\n`);
  return 0;
}

async function reportCmd(argv: string[], io: Io): Promise<number> {
  const v = parse(argv, { run: { type: "string" }, fresh: { type: "boolean" } }, ["run"]);
  const root = resolve(str(v.root) ?? DEFAULT_ROOT);
  const path = resolve(str(v.run) ?? "");
  const run = readRunFile(path);
  const results = computeResults(run);
  const runSha256 = fileSha256(path);
  // The faith audit overlay is shown only when it fits this run file; otherwise its problems are printed instead.
  let audit: LoadedAudit | null = null;
  let auditNote: string[] = [];
  try {
    audit = readAudit(path);
  } catch (e) {
    auditNote = [(e as Error).message];
  }
  if (audit) {
    const ap = auditProblems(audit, runSha256, run, results);
    if (ap.length > 0) {
      auditNote = ap;
      audit = null;
    }
  }
  io.out(renderReport(run, results, str(v.run) ?? path, { audit, runSha256 }));
  if (auditNote.length > 0) io.out(`\nFaith audit not applied:\n${auditNote.map((p) => `  ${oneLine(p)}`).join("\n")}\n`);
  if (v.fresh === true) {
    const { problems } = loadRunChecked(root, path);
    if (problems.length > 0) {
      io.err(`${problems.map((p) => `FAIL: ${oneLine(p)}`).join("\n")}\nre-run needed: the run file does not match the current repository (${problems.length} problem(s)).\n`);
      return 1;
    }
    io.out(`\nFresh: every hash matches the current repository, the run covers every current task of its split, and the stored metrics and results match recomputed ones${audit ? "; the faith audit fits this run file" : ""}.\n`);
  }
  return 0;
}

async function gateCmd(argv: string[], io: Io): Promise<number> {
  const v = parse(argv, { claims: { type: "string" } }, []);
  const root = resolve(str(v.root) ?? DEFAULT_ROOT);
  const path = resolve(root, str(v.claims) ?? "evals/claims.yml");
  if (!existsSync(path)) throw new EvalError(`claims file not found: ${path}`);
  const claims = readClaims(path);
  if (claims.length === 0) {
    io.out("NO CLAIMS: evals/claims.yml lists no claims, so nothing was checked (this is not a pass).\n");
    return 0;
  }
  const cache = new RunCache(root);
  let failed = 0;
  for (const c of claims) {
    const r = evaluateClaim(c, cache);
    for (const l of r.lines) io.out(`  ${oneLine(l)}\n`);
    io.out(`RESULT: ${r.pass ? "PASS" : "FAIL"} ${c.id} (${c.question} ${c.level}${c.persona ? `, ${c.persona}` : ""}): ${oneLine(r.reason)}\n`);
    if (!r.pass) failed++;
  }
  io.out(`${claims.length - failed} of ${claims.length} claim(s) hold.\n`);
  return failed > 0 ? 1 : 0;
}

const COMMANDS: Record<string, (argv: string[], io: Io) => Promise<number>> = {
  prepare: prepareCmd,
  "judge-prepare": judgePrepareCmd,
  score: scoreCmd,
  report: reportCmd,
  gate: gateCmd,
};

export async function runEvalsCli(argv: string[], io: Io): Promise<number> {
  const [cmd, ...rest] = argv;
  if (cmd === undefined || cmd === "help" || cmd === "--help" || cmd === "-h") {
    io.out(USAGE);
    return cmd === undefined ? 2 : 0;
  }
  const run = COMMANDS[cmd];
  if (!run) {
    io.err(`unknown evals command: ${oneLine(cmd).slice(0, 40)}\n${USAGE}`);
    return 2;
  }
  if (rest.includes("--help")) {
    io.out(USAGE);
    return 0;
  }
  try {
    return await run(rest, io);
  } catch (e) {
    if (e instanceof UsageError) {
      io.err(`${oneLine(e.message)}\n${USAGE}`);
      return 2;
    }
    if (e instanceof StaleError) {
      io.err(`${e.problems.map((p) => `FAIL: ${oneLine(p)}`).join("\n")}\nre-run needed.\n`);
      return 1;
    }
    if (e instanceof EvalError) {
      io.err(`${escapeUnsafe(e.message)}\n`);
      return 2;
    }
    throw e;
  }
}
