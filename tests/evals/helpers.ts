// Shared helpers for the eval harness tests: a temp copy of a small fixture repository, a captured CLI, and fake
// generators and judges that write answer and verdict files the way subagents would.
import { cpSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runEvalsCli } from "../../src/evals/cli.ts";
import type { Baseline, Condition } from "../../src/evals/prompts.ts";
import { GenKey, JudgeKey, JudgeManifest, paths } from "../../src/evals/work.ts";

export const FIXTURE_REPO = join(import.meta.dirname, "fixtures", "repo");
export const FIXTURE_TASK_IDS = ["dev-alex-decline", "dev-alex-intro", "dev-alex-reply", "dev-dana-request", "dev-dana-thanks", "dev-dana-update"];

export function tmp(): string {
  return mkdtempSync(join(tmpdir(), "wlm-evals-"));
}

/** A fresh copy of the fixture repository. */
export function copyRepo(): string {
  const root = tmp();
  cpSync(FIXTURE_REPO, root, { recursive: true });
  return root;
}

export async function cli(argv: string[]): Promise<{ code: number; out: string; err: string }> {
  let out = "";
  let err = "";
  const code = await runEvalsCli(argv, { out: (s) => void (out += s), err: (s) => void (err += s) });
  return { code, out, err };
}

export const readKey = (work: string) => GenKey.parse(JSON.parse(readFileSync(paths(work).genKey, "utf8")));
export const readJudgeKey = (work: string) => JudgeKey.parse(JSON.parse(readFileSync(paths(work).judgeKey, "utf8")));
export const readJudgeManifest = (work: string) => JudgeManifest.parse(JSON.parse(readFileSync(paths(work).judgeManifest, "utf8")));

export type AnswerFn = (k: { task: string; run: number; condition: Condition }) => string;

/** Plain and profile drafts carry a generic error tell; skill drafts do not. Every run differs, so no outputs are identical. */
export const defaultAnswer: AnswerFn = ({ run, condition }) =>
  condition === "plain"
    ? `Hi there, I hope this finds you well. Attempt ${run}: thursday, 20 min, evanston, the next one? Best wishes`
    : condition === "profile"
      ? `Hey, I hope this finds you well. Try ${run}: thursday, 20 min, evanston, the next one? Alex`
      : `Hi, quick one (take ${run}). thursday, 20 min, evanston. When is the next one, and what date? Alex`;

export function writeAnswers(work: string, fn: AnswerFn = defaultAnswer): void {
  const key = readKey(work);
  for (const [id, k] of Object.entries(key.packets)) writeFileSync(join(paths(work).answers, `${id}.md`), `${fn(k)}\n`);
}

export interface JudgeFns {
  voice?: (pair: { task: string; run: number; skillIs: "A" | "B" }, packet: string) => Record<string, unknown>;
  faith?: (pair: { task: string; run: number; skillIs: "A" | "B" }, packet: string) => Record<string, unknown>;
}

/** A judge that always prefers the skill draft (style) and calls the plain draft more AI-like, with no invented facts. */
export const preferSkill: Required<JudgeFns> = {
  voice: (p, packet) => ({ packet, style: p.skillIs, style_reason: "Sounds like the samples.", ai: p.skillIs === "A" ? "B" : "A", ai_reason: "Stock opener." }),
  faith: (_p, packet) => ({ packet, unsupported_a: [], invented_a: false, unsupported_b: [], invented_b: false }),
};

/** Writes one verdicts/<group>.jsonl per judge group, as judge subagents would. */
export function writeVerdicts(work: string, fns: JudgeFns = {}): void {
  const voice = fns.voice ?? preferSkill.voice;
  const faith = fns.faith ?? preferSkill.faith;
  const key = readJudgeKey(work);
  const byPacket = new Map<string, { pair: (typeof key.pairs)[number]; type: "voice" | "faith" }>();
  for (const pair of key.pairs) {
    byPacket.set(pair.voicePacket, { pair, type: "voice" });
    byPacket.set(pair.faithPacket, { pair, type: "faith" });
  }
  for (const g of readJudgeManifest(work).groups) {
    const lines = g.packets.map((id) => {
      const hit = byPacket.get(id);
      if (!hit) throw new Error(`no pair for ${id}`);
      return JSON.stringify(hit.type === "voice" ? voice(hit.pair, id) : faith(hit.pair, id));
    });
    writeFileSync(join(paths(work).verdicts, `${g.id}.jsonl`), `${lines.join("\n")}\n`);
  }
}

export interface FullRun {
  root: string;
  work: string;
  runFile: string;
}

/** prepare, answers, judge-prepare, verdicts and score in a fresh repo copy. Throws if any step fails. */
export async function fullRun(o: { root?: string; runs?: number; seed?: number; answer?: AnswerFn; judges?: JudgeFns; baseline?: Baseline; profiles?: string } = {}): Promise<FullRun> {
  const root = o.root ?? copyRepo();
  const work = join(root, ".eval-work", "w");
  const runFile = join(root, "evals", "runs", "dev-test.json");
  const step = async (argv: string[]) => {
    const r = await cli(argv);
    if (r.code !== 0) throw new Error(`${argv[0]} exited ${r.code}: ${r.err}`);
    return r;
  };
  await step(["prepare", "--split", "dev", "--runs", String(o.runs ?? 3), "--seed", String(o.seed ?? 7), "--out", work, "--root", root, ...(o.baseline ? ["--baseline", o.baseline] : []), ...(o.profiles ? ["--profiles", o.profiles] : [])]);
  writeAnswers(work, o.answer);
  await step(["judge-prepare", "--work", work, "--root", root]);
  writeVerdicts(work, o.judges);
  await step(["score", "--work", work, "--out", runFile, "--generator-model", "claude-test-gen", "--judge-model", "claude-test-judge", "--date", "2026-12-09", "--root", root]);
  return { root, work, runFile };
}

/** Every file under dir (relative paths), for blinding checks. */
export function listFiles(dir: string, rel = ""): string[] {
  const out: string[] = [];
  for (const e of readdirSync(join(dir, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...listFiles(dir, r));
    else out.push(r);
  }
  return out.sort();
}
