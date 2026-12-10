import { parse, oneOf } from "../args.ts";
import { countOf, readInput, readTextFile, refuseBinary, UsageError } from "../io.ts";
import type { Ctx } from "../io.ts";
import { FACTS_USAGE } from "../usage.ts";
import { threadOnlyMessage, unsupportedMessage, verifyDraft } from "../../facts/check.ts";
import { requestOnlyMessage } from "../../facts/request-only.ts";
import { PROFILE_SOURCE_NAME, profileFactSource } from "../../facts/profile-source.ts";
import { isLookalikeSourceName } from "../../facts/sources.ts";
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
      "no-strict": { type: "boolean" },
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
  // Strict is the default (a warning fails the check too), as in verifyDraft; --no-strict prints warnings only.
  if (values.strict === true && values["no-strict"] === true) throw new UsageError("--strict and --no-strict cannot both be given", HINT);
  const strict = values["no-strict"] !== true;
  // Every rule at once: unsupported claims, payment details only the request backs (they may come from a pasted
  // message), risky claims only the message being replied to backs, and the pasted-message warning. The exit status is
  // the library's verdict.
  const v = verifyDraft(draft.text, sources, { strict });
  for (const warning of v.warnings) ctx.io.err(`${strict ? "Error (strict)" : "Warning"}: ${warning}\n`);

  // A claim some source backs but that must be confirmed with the person (only the thread or only the request backs
  // it) is counted as "to confirm", not as supported: each claim once.
  const confirmKeys = new Set([...v.riskyThreadOnly, ...v.requestOnly].map((s) => `${s.claim.kind}@${s.claim.index}`));
  const counts = {
    claims: v.claims.length,
    supported: v.supported.filter((s) => !confirmKeys.has(`${s.claim.kind}@${s.claim.index}`)).length,
    unsupported: v.unsupported.length,
    toConfirm: confirmKeys.size,
  };
  if (format === "json") {
    const { claims, supported, unsupported, threadOnly, riskyThreadOnly, requestOnly, warnings, offerGaps, ok } = v;
    const out = { file: draft.label, counts, claims, supported, unsupported, threadOnly, riskyThreadOnly, requestOnly, warnings, offerGaps, ok };
    ctx.io.out(`${JSON.stringify(out, null, 2)}\n`);
  } else {
    const lines: string[] = [];
    const confirm = counts.toConfirm > 0 ? `, ${counts.toConfirm} to confirm` : "";
    lines.push(`${draft.label}: ${countOf(counts.claims, "claim")}, ${counts.supported} supported, ${counts.unsupported} unsupported${confirm}`);
    for (const c of v.unsupported) {
      const gap = v.offerGaps.find((g) => g.claim === c);
      lines.push(`${draft.label}:${c.line}: ${unsupportedMessage(c, gap)}`);
    }
    for (const s of v.riskyThreadOnly) lines.push(`${draft.label}:${s.claim.line}: ${threadOnlyMessage(s.claim, s.source)}`);
    for (const s of v.requestOnly) lines.push(`${draft.label}:${s.claim.line}: ${requestOnlyMessage(s.claim)}`);
    ctx.io.out(`${lines.join("\n")}\n`);
  }
  return v.ok ? 0 : 1;
}
