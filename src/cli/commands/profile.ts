import { parse } from "../args.ts";
import { readTextFile, UsageError, println } from "../io.ts";
import type { Ctx } from "../io.ts";
import { PROFILE_USAGE, VALIDATE_USAGE } from "../usage.ts";
import { parseProfile } from "../../profile/load.ts";
import { riskWarnings } from "../../profile/risks.ts";
import { runApprove } from "./approve.ts";
import { runBuild } from "./build.ts";

const HINT = 'Run "write-like-me profile --help" for usage.';
const VALIDATE_HINT = 'Run "write-like-me profile validate --help" for usage.';

export async function runProfile(argv: string[], ctx: Ctx): Promise<number> {
  const [sub, ...rest] = argv;
  if (sub === undefined) throw new UsageError("profile needs a command: validate, build or approve", HINT);
  if (sub === "--help" || sub === "-h") {
    ctx.io.out(PROFILE_USAGE);
    return 0;
  }
  if (sub === "validate") return runValidate(rest, ctx);
  if (sub === "build") return runBuild(rest, ctx);
  if (sub === "approve") return runApprove(rest, ctx);
  throw new UsageError(`unknown profile command "${sub}"`, HINT);
}

async function runValidate(argv: string[], ctx: Ctx): Promise<number> {
  const { values, positionals } = parse(argv, { help: { type: "boolean", short: "h" } }, VALIDATE_HINT);
  if (values.help) {
    ctx.io.out(VALIDATE_USAGE);
    return 0;
  }
  if (positionals.length === 0) throw new UsageError("profile validate needs at least one file", VALIDATE_HINT);
  let invalid = 0;
  for (const file of positionals) {
    const text = await readTextFile(file);
    try {
      const parsed = parseProfile(text, file);
      println(ctx.io, `OK ${file}`);
      // Valid, but holding something an agent could copy or obey: say so, without failing the file.
      for (const w of riskWarnings(text, parsed)) ctx.io.err(`warning: ${file}: ${w}\n`);
    } catch (e) {
      const issues = issuesOf(e);
      if (issues === undefined) throw e;
      invalid += 1;
      println(ctx.io, `INVALID ${file}`);
      for (const issue of issues) println(ctx.io, `  - ${issue}`);
    }
  }
  return invalid > 0 ? 1 : 0;
}

/** ProfileError-shaped: has a name of ProfileError and an issues array. Checked by shape so it survives module mocks. */
export function issuesOf(e: unknown): string[] | undefined {
  if (e instanceof Error && e.name === "ProfileError") {
    const issues = (e as { issues?: unknown }).issues;
    if (Array.isArray(issues)) return issues.map(String);
    return [e.message];
  }
  return undefined;
}
