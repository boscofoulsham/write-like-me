import { mkdir, writeFile } from "node:fs/promises";
import { basename, dirname } from "node:path";
import { parse } from "../args.ts";
import { InputError, countOf, readTextFile, UsageError, println } from "../io.ts";
import type { Ctx } from "../io.ts";
import { BUILD_USAGE } from "../usage.ts";
import { sanitiseOneLine } from "../sanitise.ts";
import { buildProfileDraft, type KeepTopic } from "../../onboarding/build.ts";
import { readGmailJson, readLinkedInExportReport, readMbox, readMemory, readPaste } from "../../onboarding/sources/index.ts";
import { UNIGNORED_WARNING, inGitAndNotIgnored } from "../git.ts";
import { renderProfile } from "../../profile/render.ts";
import { MAX_NAME_LENGTH, NAME_RE } from "../../profile/schema.ts";
import type { RawSample } from "../../types.ts";

const HINT = 'Run "write-like-me profile build --help" for usage.';
/** Topics --keep-topic may keep. Government ID and credentials are never kept. */
const KEEPABLE_TOPICS: readonly KeepTopic[] = ["health", "finance"];

export async function runBuild(argv: string[], ctx: Ctx): Promise<number> {
  const { values, positionals } = parse(
    argv,
    {
      name: { type: "string" },
      "gmail-json": { type: "string", multiple: true },
      mbox: { type: "string", multiple: true },
      me: { type: "string", multiple: true },
      "linkedin-messages": { type: "string" },
      "linkedin-shares": { type: "string" },
      "me-name": { type: "string" },
      "me-profile-url": { type: "string" },
      memory: { type: "string", multiple: true },
      paste: { type: "string", multiple: true },
      "known-name": { type: "string", multiple: true },
      "keep-topic": { type: "string", multiple: true },
      "keep-ai-drafted": { type: "boolean" },
      out: { type: "string" },
      write: { type: "boolean" },
      force: { type: "boolean" },
      today: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
    HINT,
  );
  if (values.help) {
    ctx.io.out(BUILD_USAGE);
    return 0;
  }
  if (positionals.length > 0) throw new UsageError(`unexpected argument "${sanitiseOneLine(positionals[0] as string)}"`, HINT);
  const name = values.name?.trim();
  if (!name) throw new UsageError("--name <first name> is required", HINT);
  if (name.length > MAX_NAME_LENGTH || !NAME_RE.test(name)) {
    throw new UsageError(`--name must be one line of at most ${MAX_NAME_LENGTH} characters, with no control characters`, HINT);
  }

  const gmail = values["gmail-json"] ?? [];
  const mbox = values.mbox ?? [];
  const me = values.me ?? [];
  const memory = values.memory ?? [];
  const paste = values.paste ?? [];
  const liMessages = values["linkedin-messages"];
  const liShares = values["linkedin-shares"];
  const meName = values["me-name"];
  const meProfileUrl = values["me-profile-url"];
  const hasLinkedIn = liMessages !== undefined || liShares !== undefined;

  if (gmail.length + mbox.length + memory.length + paste.length === 0 && !hasLinkedIn) {
    throw new UsageError("give at least one source: --gmail-json, --mbox, --linkedin-messages, --linkedin-shares, --memory or --paste", HINT);
  }
  if (gmail.length + mbox.length > 0 && me.length === 0) throw new UsageError("--gmail-json and --mbox need at least one --me <address>", HINT);
  if (me.length > 0 && gmail.length + mbox.length === 0) throw new UsageError("--me only makes sense with --gmail-json or --mbox", HINT);
  if (hasLinkedIn && !meName) throw new UsageError("--linkedin-messages and --linkedin-shares need --me-name <name as on LinkedIn>", HINT);
  if (meName !== undefined && !hasLinkedIn) throw new UsageError("--me-name only makes sense with --linkedin-messages or --linkedin-shares", HINT);
  if (meProfileUrl !== undefined && liMessages === undefined) throw new UsageError("--me-profile-url only makes sense with --linkedin-messages", HINT);
  if (meProfileUrl !== undefined && !/^(?:https?:\/\/)?(?:[a-z0-9-]+\.)*linkedin\.com\/\S{1,500}$/i.test(meProfileUrl.trim())) {
    throw new UsageError(`--me-profile-url must be a LinkedIn profile URL such as https://www.linkedin.com/in/your-name (got "${sanitiseOneLine(meProfileUrl)}")`, HINT);
  }
  if (values.write && !values.out) throw new UsageError("--write needs --out <file>", HINT);
  const keepTopics: KeepTopic[] = [];
  for (const topic of values["keep-topic"] ?? []) {
    const t = topic.trim().toLowerCase();
    if (!(KEEPABLE_TOPICS as readonly string[]).includes(t)) {
      throw new UsageError(
        `--keep-topic takes health or finance (got "${sanitiseOneLine(topic)}"). Samples about ID documents or passwords are always dropped.`,
        HINT,
      );
    }
    if (!keepTopics.includes(t as KeepTopic)) keepTopics.push(t as KeepTopic);
  }
  const today = values.today ?? new Date().toISOString().slice(0, 10);
  if (!isRealDate(today)) throw new UsageError(`--today must be a real date like 2026-12-09 (got "${sanitiseOneLine(today)}")`, HINT);

  // Fail before any work if the target is taken.
  if (values.write && values.out && !values.force && (await exists(values.out))) {
    throw new InputError(`${values.out} already exists. Pass --force to overwrite it, or pick another --out.`);
  }

  const samples: RawSample[] = [];
  const notes: string[] = [];
  for (const f of gmail) samples.push(...readGmailJson(await readTextFile(f), me));
  for (const f of mbox) samples.push(...readMbox(await readTextFile(f), me));
  if (hasLinkedIn) {
    const files: { messagesCsv?: string; sharesCsv?: string } = {};
    if (liMessages !== undefined) files.messagesCsv = await readTextFile(liMessages);
    if (liShares !== undefined) files.sharesCsv = await readTextFile(liShares);
    const report = readLinkedInExportReport(files, meName as string, meProfileUrl !== undefined ? { meProfileUrl } : {});
    samples.push(...report.samples);
    const { identity } = report;
    if (identity.how === "counted" && identity.url) {
      notes.push(`LinkedIn: took ${identity.url} as your profile (it is in the most conversations). Only messages sent from it count as yours. Pass --me-profile-url if that is wrong.`);
    } else if (identity.how === "ambiguous") {
      notes.push("LinkedIn: could not tell which profile URL in messages.csv is yours, so no messages were used. Pass --me-profile-url <your LinkedIn profile URL>.");
    }
  }
  for (const f of memory) samples.push(...readMemory(await readTextFile(f), basename(f)));
  for (const f of paste) samples.push(...readPaste(await readTextFile(f)));

  const result = buildProfileDraft({
    name,
    samples,
    knownNames: values["known-name"] ?? [],
    selfNames: [name],
    selfAddresses: me,
    selfFullNames: meName !== undefined ? [meName] : [],
    keepTopics,
    keepAiDrafted: values["keep-ai-drafted"] === true,
    sources: requestedSources(values),
    today,
  });
  const rendered = renderProfile(result.profile, result.body);

  const leftOut = result.aiDrafted > 0 ? ` Left out ${result.aiDrafted} as AI-drafted.` : "";
  println(ctx.io, `Kept ${countOf(result.kept, "sample")}, dropped ${result.dropped.length}.${leftOut}`);
  for (const note of notes) println(ctx.io, note);
  if (result.redactions.length > 0) {
    println(ctx.io, `Anonymised: ${result.redactions.map((r) => `${countOf(r.count, r.kind)} (${r.placeholder})`).join(", ")}.`);
  }
  if (result.review.length > 0) {
    println(ctx.io);
    println(ctx.io, "Review notes:");
    for (const note of result.review) println(ctx.io, `- ${note}`);
  }
  println(ctx.io);
  println(ctx.io, "----- profile -----");
  ctx.io.out(rendered.endsWith("\n") ? rendered : `${rendered}\n`);
  println(ctx.io, "----- end of profile -----");
  println(ctx.io);

  // A profile holds samples of the person's writing: warn when a `git add .` would commit it.
  const gitWarning = values.out !== undefined && inGitAndNotIgnored(values.out);
  if (gitWarning) ctx.io.err(`Warning: ${UNIGNORED_WARNING}\n`);

  if (!values.write) {
    println(ctx.io, "Nothing saved. Read the profile above, edit anything that is wrong, then run again with --write --out <file>.");
    return 0;
  }
  const out = values.out as string;
  try {
    await mkdir(dirname(out), { recursive: true });
    await writeFile(out, rendered.endsWith("\n") ? rendered : `${rendered}\n`, { flag: values.force ? "w" : "wx" });
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "EEXIST") throw new InputError(`${out} already exists. Pass --force to overwrite it, or pick another --out.`);
    throw new InputError(`cannot write ${out}: ${code === "ENOENT" ? "folder does not exist" : sanitiseOneLine(e instanceof Error ? e.message : "unknown error")}`);
  }
  println(ctx.io, `Saved ${out}.`);
  return 0;
}

function isRealDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

async function exists(path: string): Promise<boolean> {
  const { access } = await import("node:fs/promises");
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

/** The sources the person asked to read, so provenance is right even when every sample is dropped. */
function requestedSources(values: Record<string, unknown>): ("gmail" | "linkedin" | "memory" | "paste")[] {
  const out: ("gmail" | "linkedin" | "memory" | "paste")[] = [];
  const has = (k: string) => values[k] !== undefined && !(Array.isArray(values[k]) && values[k].length === 0);
  if (has("gmail-json") || has("mbox")) out.push("gmail");
  if (has("linkedin-messages") || has("linkedin-shares")) out.push("linkedin");
  if (has("memory")) out.push("memory");
  if (has("paste")) out.push("paste");
  return out;
}
