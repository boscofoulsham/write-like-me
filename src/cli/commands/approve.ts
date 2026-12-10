// `write-like-me profile approve <file>`: the explicit "I have read it" step. Prints the profile, then sets
// provenance.reviewed_by_person to true. It changes only that one line when it can, so the person's own edits,
// comments and layout stay exactly as they were; otherwise it renders the profile afresh and checks it reads back.
// It refuses (exit 2) while the register is still the placeholder that `profile build` writes.
import { readFile, writeFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { parse } from "../args.ts";
import { InputError, UsageError, println } from "../io.ts";
import type { Ctx } from "../io.ts";
import { sanitiseOneLine } from "../sanitise.ts";
import { APPROVE_USAGE } from "../usage.ts";
import { loadProfile, parseProfile } from "../../profile/load.ts";
import type { ParsedProfile } from "../../profile/load.ts";
import { renderProfile } from "../../profile/render.ts";
import { REGISTER_PLACEHOLDER } from "../../onboarding/build.ts";
import { PROFILE_RULES, countHidden, escapeHidden } from "../../text/hidden.ts";
import { fileHasBlockingRisk, riskWarnings } from "../../profile/risks.ts";
import type { VoiceProfile } from "../../profile/schema.ts";

const HINT = 'Run "write-like-me profile approve --help" for usage.';

/** A frontmatter line that says `reviewed_by_person: false`, with whatever indent, spacing and comment it has. */
const REVIEWED_FALSE = /^([ \t]+reviewed_by_person[ \t]*:[ \t]*)false([ \t]*(?:#[^\r\n]*)?)(?=\r?$)/gm;

function sameProfile(a: ParsedProfile, b: { profile: VoiceProfile; body: string }): boolean {
  return a.body === b.body && isDeepStrictEqual(JSON.parse(JSON.stringify(a.profile)), JSON.parse(JSON.stringify(b.profile)));
}

/** True when the register is still the placeholder that `profile build` writes (any case, spacing or quotes). */
export function isPlaceholderRegister(register: string): boolean {
  const norm = (t: string) => t.toLowerCase().replace(/["'\u2018\u2019\u201c\u201d]/g, "").replace(/\s+/g, " ").trim();
  const r = norm(register);
  return r === norm(REGISTER_PLACEHOLDER) || r.startsWith("to fill in");
}

function tryParse(text: string): ParsedProfile | undefined {
  try {
    return parseProfile(text);
  } catch {
    return undefined;
  }
}

/**
 * The file text with provenance.reviewed_by_person set to true. First tries changing one `reviewed_by_person: false`
 * line to `true` (each candidate line in turn), keeping every other byte; a candidate counts only when the result
 * parses to the same profile with that one field changed. Otherwise renders the profile with renderProfile and checks
 * that it parses back to the same thing. Throws when neither works.
 */
function approveText(text: string, parsed: ParsedProfile): string {
  const expected = {
    profile: { ...parsed.profile, provenance: { ...parsed.profile.provenance, reviewed_by_person: true } },
    body: parsed.body,
  };
  for (const m of text.matchAll(REVIEWED_FALSE)) {
    const line = `${m[1] ?? ""}true${m[2] ?? ""}`;
    const candidate = text.slice(0, m.index) + line + text.slice(m.index + m[0].length);
    const back = tryParse(candidate);
    if (back && sameProfile(back, expected)) return candidate;
  }
  const rendered = renderProfile(expected.profile, expected.body);
  const back = tryParse(rendered);
  if (back && sameProfile(back, expected)) return rendered;
  throw new InputError("could not mark the profile as reviewed without changing anything else; set provenance.reviewed_by_person to true by hand");
}

export async function runApprove(argv: string[], ctx: Ctx): Promise<number> {
  const { values, positionals } = parse(argv, { help: { type: "boolean", short: "h" }, "allow-risky": { type: "boolean" } }, HINT);
  if (values.help) {
    ctx.io.out(APPROVE_USAGE);
    return 0;
  }
  if (positionals.length !== 1) throw new UsageError("profile approve needs exactly one profile file", HINT);
  const file = positionals[0] as string;
  // loadProfile refuses anything that is not a regular file of at most 256 KB, and throws ProfileError (exit 2, with
  // the problems listed) when the file does not parse: nothing is written then.
  const parsed = await loadProfile(file);
  const text = await readFile(file, "utf8");

  println(ctx.io, "----- profile -----");
  // Hidden characters (tag, private-use, bidi and other format characters) and control characters are printed as \u
  // escapes: passed through, a terminal would show nothing or reorder the line, and dropped, the person would approve
  // text they never saw.
  const shown = escapeHidden(text, PROFILE_RULES);
  ctx.io.out(shown.endsWith("\n") ? shown : `${shown}\n`);
  println(ctx.io, "----- end of profile -----");
  println(ctx.io);
  const hidden = countHidden(text, PROFILE_RULES);
  if (hidden > 0) {
    ctx.io.err(`${file} has ${hidden === 1 ? "1 hidden character" : `${hidden} hidden characters`} a reader cannot see, shown above as \\u escapes. Remove them: package refuses the profile while they are there (unless --allow-risky).\n`);
  }
  const warnings = riskWarnings(text, parsed);
  if (warnings.length > 0) {
    ctx.io.err(`Check these before you approve: an agent could copy them into a message or act on them.\n`);
    for (const w of warnings) ctx.io.err(`warning: ${file}: ${w}\n`);
  }

  if (parsed.profile.provenance.reviewed_by_person) {
    println(ctx.io, `${file} is already marked as reviewed by you. Nothing changed.`);
    return 0;
  }
  if (isPlaceholderRegister(parsed.profile.register)) {
    // The skill reads the register on every draft, so a profile that still says "to fill in" is not finished.
    throw new InputError(
      `not approved: register is still the placeholder in ${file}. Replace it with a few words on your tone (for example register: "warm, informal, brief"), then run approve again. Nothing changed.`,
    );
  }
  if (fileHasBlockingRisk(text, parsed) && values["allow-risky"] !== true) {
    // Approve is the review step, and a personal install (profile.md in the skill folder) never runs package, so
    // approve refuses what package refuses: payment wording, instructions to an AI and hidden characters.
    throw new InputError(
      `not approved: ${file} has payment wording, instructions to an AI or hidden characters (the warnings above). Remove them, or, if you have read them and they are yours, pass --allow-risky. Nothing changed.`,
    );
  }
  const updated = approveText(text, parsed);
  try {
    await writeFile(file, updated);
  } catch (e) {
    throw new InputError(`cannot write ${file}: ${sanitiseOneLine(e instanceof Error ? e.message : "unknown error")}`);
  }
  println(ctx.io, `Marked ${file} as reviewed by you (provenance.reviewed_by_person: true).`);
  return 0;
}
