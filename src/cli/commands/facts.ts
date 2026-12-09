import { parse, oneOf } from "../args.ts";
import { countOf, readInput, readTextFile, UsageError } from "../io.ts";
import type { Ctx } from "../io.ts";
import { FACTS_USAGE } from "../usage.ts";
import { checkFacts } from "../../facts/check.ts";
import { profileFactSource } from "../../facts/profile-source.ts";
import { loadProfile } from "../../profile/load.ts";
import type { FactSource } from "../../types.ts";

const HINT = 'Run "write-like-me facts --help" for usage.';
const FORMATS = ["text", "json"] as const;

export async function runFacts(argv: string[], ctx: Ctx): Promise<number> {
  const { values, positionals } = parse(
    argv,
    {
      source: { type: "string", multiple: true },
      profile: { type: "string" },
      format: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
    HINT,
  );
  if (values.help) {
    ctx.io.out(FACTS_USAGE);
    return 0;
  }
  if (positionals.length !== 1) throw new UsageError("facts needs exactly one draft file (use - for stdin)", HINT);
  const format = oneOf("format", values.format, FORMATS, "text", HINT);

  const sources: FactSource[] = [];
  for (const spec of values.source ?? []) {
    const eq = spec.indexOf("=");
    if (eq <= 0 || eq === spec.length - 1) throw new UsageError(`--source must look like name=file (got "${spec}")`, HINT);
    const name = spec.slice(0, eq);
    sources.push({ name, text: await readTextFile(spec.slice(eq + 1)) });
  }
  // Only the profile's name, templates, greetings, sign-offs and own phrases: never its samples, notes or dates.
  if (values.profile !== undefined) sources.push(profileFactSource((await loadProfile(values.profile)).profile));

  const draftPath = positionals[0] as string;
  const draft = await readInput(draftPath, ctx.io);
  const result = checkFacts(draft.text, sources);

  if (format === "json") {
    ctx.io.out(`${JSON.stringify({ file: draft.label, ...result }, null, 2)}\n`);
  } else {
    const lines: string[] = [];
    lines.push(`${draft.label}: ${countOf(result.claims.length, "claim")}, ${result.supported.length} supported, ${result.unsupported.length} unsupported`);
    for (const c of result.unsupported) {
      lines.push(`${draft.label}:${c.line}: ${c.kind} "${c.text}" is not in any source. Ask the person, or cut it.`);
    }
    ctx.io.out(`${lines.join("\n")}\n`);
  }
  return result.unsupported.length > 0 ? 1 : 0;
}
