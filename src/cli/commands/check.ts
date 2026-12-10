import { parse, oneOf } from "../args.ts";
import { readInput, refuseBinary, UsageError } from "../io.ts";
import type { Ctx } from "../io.ts";
import { CHECK_USAGE } from "../usage.ts";
import { CHANNELS } from "../../profile/schema.ts";
import { loadProfile } from "../../profile/load.ts";
import { checkText } from "../../tells/check.ts";
import { formatJson, formatSarif, formatText } from "../../tells/report.ts";
import type { FileResult } from "../../tells/report.ts";
import type { Severity } from "../../types.ts";

const HINT = 'Run "write-like-me check --help" for usage.';
const FAIL_ON = ["error", "warning", "info", "none"] as const;
const FORMATS = ["text", "json", "sarif"] as const;

export async function runCheck(argv: string[], ctx: Ctx): Promise<number> {
  const { values, positionals } = parse(
    argv,
    {
      profile: { type: "string" },
      channel: { type: "string" },
      format: { type: "string" },
      json: { type: "boolean" },
      sarif: { type: "boolean" },
      "fail-on": { type: "string" },
      help: { type: "boolean", short: "h" },
    },
    HINT,
  );
  if (values.help) {
    ctx.io.out(CHECK_USAGE);
    return 0;
  }
  if (positionals.length === 0) throw new UsageError("check needs at least one file (use - for stdin)", HINT);
  const shortcuts = [values.json ? "json" : undefined, values.sarif ? "sarif" : undefined].filter((f) => f !== undefined);
  if (shortcuts.length + (values.format === undefined ? 0 : 1) > 1) throw new UsageError("use only one of --format, --json and --sarif", HINT);
  const format = oneOf("format", values.format ?? shortcuts[0], FORMATS, "text", HINT);
  const failOn = oneOf("fail-on", values["fail-on"], FAIL_ON, "error", HINT);
  const channelValue = values.channel === undefined ? undefined : oneOf("channel", values.channel, CHANNELS, "other", HINT);

  const profile = values.profile === undefined ? undefined : (await loadProfile(values.profile)).profile;
  const ctxRule = { ...(profile ? { profile } : {}), ...(channelValue ? { channel: channelValue } : {}) };

  const results: FileResult[] = [];
  let stdinUsed = false;
  for (const path of positionals) {
    if (path === "-") {
      if (stdinUsed) throw new UsageError("- (stdin) can only be given once", HINT);
      stdinUsed = true;
    }
    const { label, text } = await readInput(path, ctx.io);
    refuseBinary(label, text);
    results.push({ file: label, result: checkText(text, ctxRule) });
  }

  const formatted = format === "json" ? formatJson(results) : format === "sarif" ? formatSarif(results) : formatText(results);
  ctx.io.out(formatted.endsWith("\n") ? formatted : `${formatted}\n`);

  return exceeds(results, failOn) ? 1 : 0;
}

function exceeds(results: FileResult[], failOn: (typeof FAIL_ON)[number]): boolean {
  if (failOn === "none") return false;
  const levels: Severity[] = failOn === "error" ? ["error"] : failOn === "warning" ? ["error", "warning"] : ["error", "warning", "info"];
  return results.some((r) => levels.some((l) => r.result.counts[l] > 0));
}
