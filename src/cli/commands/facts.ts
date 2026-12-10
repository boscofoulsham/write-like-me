import { parse, oneOf } from "../args.ts";
import { countOf, readInput, readTextFile, refuseBinary, UsageError } from "../io.ts";
import type { Ctx } from "../io.ts";
import { FACTS_USAGE } from "../usage.ts";
import { checkFacts, riskyThreadOnly, threadOnlyMessage } from "../../facts/check.ts";
import { requestOnlyClaims, requestOnlyMessage } from "../../facts/request-only.ts";
import { PROFILE_SOURCE_NAME, profileFactSource } from "../../facts/profile-source.ts";
import { isLookalikeSourceName, pastedMessageWarning } from "../../facts/sources.ts";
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
      strict: { type: "boolean" },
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
    const file = spec.slice(eq + 1);
    // The profile is trusted only as built from a valid profile file, never as free text under its name.
    if (name.trim().toLowerCase() === PROFILE_SOURCE_NAME) {
      throw new UsageError(`--source cannot be named "${PROFILE_SOURCE_NAME}": pass the voice profile with --profile`, HINT);
    }
    // "request-from-lena" or "facts.email" would quietly be untrusted: say so instead of guessing what was meant.
    if (isLookalikeSourceName(name)) {
      throw new UsageError(
        `--source name "${name.trim()}" looks like a trusted name but is not one: use request, facts or memory, alone or with -<number> (facts-2), or another name (thread, email) for a source someone else wrote`,
        HINT,
      );
    }
    const text = await readTextFile(file);
    refuseBinary(file, text);
    sources.push({ name, text });
  }
  // Only the profile's name, templates, greetings, sign-offs and own phrases: never its samples, notes or dates.
  if (values.profile !== undefined) sources.push(profileFactSource((await loadProfile(values.profile)).profile));

  const draftPath = positionals[0] as string;
  const draft = await readInput(draftPath, ctx.io);
  refuseBinary(draft.label, draft.text);
  const result = checkFacts(draft.text, sources);
  // Payment details, links and addresses that only the request backs: they may come from a pasted message.
  const requestOnly = requestOnlyClaims(draft.text, sources);
  // Claims backed only by the message being replied to: what the sender said, never the person's own word.
  const risky = riskyThreadOnly(result, draft.text);
  // A request with payment or approval wording may hold a pasted message the checker cannot see.
  const warning = pastedMessageWarning(sources);
  const strict = values.strict === true;
  if (warning !== null) ctx.io.err(`${strict ? "Error (--strict)" : "Warning"}: ${warning}\n`);

  if (format === "json") {
    const warnings = warning === null ? [] : [warning];
    ctx.io.out(`${JSON.stringify({ file: draft.label, ...result, riskyThreadOnly: risky, requestOnly, warnings }, null, 2)}\n`);
  } else {
    const lines: string[] = [];
    lines.push(`${draft.label}: ${countOf(result.claims.length, "claim")}, ${result.supported.length} supported, ${result.unsupported.length} unsupported`);
    for (const c of result.unsupported) {
      lines.push(
        c.kind === "lookalike"
          ? `${draft.label}:${c.line}: lookalike "${c.text}" mixes in letters from another alphabet that look like Latin ones. Retype it in plain letters and check it again.`
          : `${draft.label}:${c.line}: ${c.kind} "${c.text}" is not in any source. Ask the person, or cut it.`,
      );
    }
    for (const s of risky) lines.push(`${draft.label}:${s.claim.line}: ${threadOnlyMessage(s.claim)}`);
    for (const s of requestOnly) lines.push(`${draft.label}:${s.claim.line}: ${requestOnlyMessage(s.claim)}`);
    ctx.io.out(`${lines.join("\n")}\n`);
  }
  const failed = result.unsupported.length > 0 || risky.length > 0 || requestOnly.length > 0;
  return failed || (strict && warning !== null) ? 1 : 0;
}
