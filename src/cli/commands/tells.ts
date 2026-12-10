import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { parse } from "../args.ts";
import { readInput, UsageError, println, InputError } from "../io.ts";
import type { Ctx } from "../io.ts";
import { STATS_USAGE, TELLS_USAGE } from "../usage.ts";
import { renderTellsMarkdown } from "../../tells/catalogue.ts";
import { checkText } from "../../tells/check.ts";

export async function runTells(argv: string[], ctx: Ctx): Promise<number> {
  const hint = 'Run "write-like-me tells --help" for usage.';
  const { values, positionals } = parse(argv, { write: { type: "boolean" }, help: { type: "boolean", short: "h" } }, hint);
  if (values.help) {
    ctx.io.out(TELLS_USAGE);
    return 0;
  }
  if (positionals.length > 0) throw new UsageError(`unexpected argument "${positionals[0]}"`, hint);
  const md = renderTellsMarkdown();
  if (!values.write) {
    ctx.io.out(md.endsWith("\n") ? md : `${md}\n`);
    return 0;
  }
  const target = join(ctx.repoRoot, "skills", "write-like-me", "references", "tells.md");
  try {
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, md.endsWith("\n") ? md : `${md}\n`);
  } catch {
    throw new InputError(`cannot write ${target}`);
  }
  println(ctx.io, target);
  return 0;
}

export async function runStats(argv: string[], ctx: Ctx): Promise<number> {
  const hint = 'Run "write-like-me stats --help" for usage.';
  const { values, positionals } = parse(argv, { help: { type: "boolean", short: "h" } }, hint);
  if (values.help) {
    ctx.io.out(STATS_USAGE);
    return 0;
  }
  if (positionals.length !== 1) throw new UsageError("stats needs exactly one file (use - for stdin)", hint);
  const { label, text } = await readInput(positionals[0] as string, ctx.io);
  const s = checkText(text).stats;
  const pct = (n: number): string => `${Math.round(n * 100)}%`;
  const lines = [
    `File: ${label}`,
    `Words: ${s.words}`,
    `Sentences: ${s.sentences}`,
    `Mean sentence length: ${round1(s.meanSentenceWords)} words`,
    `Longest sentence: ${s.longestSentenceWords} words`,
    `First person (I, me, my): ${pct(s.firstPersonRate)} of sentences`,
    `First person plural (we, our, us): ${pct(s.firstPersonPluralRate)} of sentences`,
    `Exclamation marks: ${s.exclamations}`,
    `Em dashes: ${s.emDashes}`,
  ];
  ctx.io.out(`${lines.join("\n")}\n`);
  return 0;
}

function round1(n: number): string {
  return (Math.round(n * 10) / 10).toString();
}
