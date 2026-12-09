import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { InputError, UsageError } from "./io.ts";
import type { CliIo, Ctx } from "./io.ts";
import { sanitise, sanitiseOneLine } from "./sanitise.ts";
import { TOP_USAGE } from "./usage.ts";
import { runCheck } from "./commands/check.ts";
import { runFacts } from "./commands/facts.ts";
import { issuesOf, runProfile } from "./commands/profile.ts";
import { runStats, runTells } from "./commands/tells.ts";

export interface MainOptions {
  /** Repo root for package.json and the generated tells file. Defaults to the parent of src/. */
  repoRoot: string;
}

/** Runs the CLI and returns the exit code. Nothing in here calls process.exit. */
export async function runCli(argv: string[], rawIo: CliIo, opts: MainOptions): Promise<number> {
  // Everything printed passes the sanitiser, so a hostile file cannot rewrite the terminal.
  const io: CliIo = {
    out: (s) => rawIo.out(sanitise(s)),
    err: (s) => rawIo.err(sanitise(s)),
    readStdin: () => rawIo.readStdin(),
  };
  const ctx: Ctx = { io, repoRoot: opts.repoRoot };
  try {
    return await dispatch(argv, ctx);
  } catch (e) {
    return report(e, io);
  }
}

async function dispatch(argv: string[], ctx: Ctx): Promise<number> {
  const [cmd, ...rest] = argv;
  const hint = 'Run "write-like-me --help" for usage.';
  switch (cmd) {
    case undefined:
      ctx.io.err(TOP_USAGE);
      return 2;
    case "--help":
    case "-h":
    case "help":
      ctx.io.out(TOP_USAGE);
      return 0;
    case "--version":
    case "-v":
    case "version": {
      const pkg = JSON.parse(await readFile(join(ctx.repoRoot, "package.json"), "utf8")) as { version?: string };
      ctx.io.out(`${pkg.version ?? "unknown"}\n`);
      return 0;
    }
    case "check":
      return runCheck(rest, ctx);
    case "facts":
      return runFacts(rest, ctx);
    case "profile":
      return runProfile(rest, ctx);
    case "tells":
      return runTells(rest, ctx);
    case "stats":
      return runStats(rest, ctx);
    case "evals": {
      const { runEvalsCli } = await import("../evals/cli.ts");
      return runEvalsCli(rest, passthroughIo(ctx.io));
    }
    case "package": {
      const { runPackageCli } = await import("../dist/index.ts");
      return runPackageCli(rest, passthroughIo(ctx.io));
    }
    default:
      throw new UsageError(`unknown command "${sanitiseOneLine(cmd)}"`, hint);
  }
}

/** The sub-CLIs may pass lines with or without a trailing newline: make every call end a line. */
function passthroughIo(io: CliIo): { out: (s: string) => void; err: (s: string) => void } {
  const line = (s: string): string => (s.endsWith("\n") ? s : `${s}\n`);
  return { out: (s) => io.out(line(s)), err: (s) => io.err(line(s)) };
}

function report(e: unknown, io: CliIo): number {
  if (e instanceof UsageError) {
    io.err(`error: ${sanitiseOneLine(e.message)}\n`);
    if (e.hint) io.err(`${e.hint}\n`);
    return 2;
  }
  const issues = issuesOf(e);
  if (issues !== undefined) {
    io.err(`error: ${sanitiseOneLine((e as Error).message)}\n`);
    for (const issue of issues) io.err(`  - ${sanitiseOneLine(issue)}\n`);
    return 2;
  }
  if (e instanceof InputError) {
    io.err(`error: ${sanitiseOneLine(e.message)}\n`);
    return 2;
  }
  const message = e instanceof Error ? e.message : String(e);
  io.err(`error: ${sanitiseOneLine(message) || "something went wrong"}\n`);
  return 2;
}
