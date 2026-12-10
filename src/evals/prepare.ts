// `evals prepare`: builds the generation packets for the run's two conditions (skill and its baseline, plain or profile)
// and every run, groups them so that no generator ever sees two runs of the same task, and writes the key outside gen/.
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { contaminationProblems } from "./contamination.ts";
import { DEFAULT_PROFILES_DIR, readPersonaFacts, readProfileText, skillDir } from "./personas.ts";
import { BASELINES, type Baseline, type Condition, conditionsFor, plainPrompt, promptFor, readSkillFiles } from "./prompts.ts";
import type { Persona } from "./task-schema.ts";
import { loadTasks, type LoadedTask } from "./tasks.ts";
import { EvalError, chunk, folderSha256, limitList, pad, seededShuffle, subSeed } from "./util.ts";
import { type GenKey, type GenManifest, type InputHashes, type WorkMeta, opaqueId, paths, writeJson } from "./work.ts";

export const MAX_GEN_GROUP = 6;

export interface PrepareOptions {
  root: string;
  split: "dev" | "test";
  runs: number;
  seed: number;
  out: string;
  /** What the skill is compared against. Defaults to plain. */
  baseline?: Baseline;
  /** Defaults to evals/tasks/<split> under root. */
  tasksDir?: string;
  /**
   * Folder of the voice profiles (<dir>/<persona>.md) the skill and profile conditions see. Absolute, or relative to the
   * current directory (like tasksDir). Defaults to voice/ under root. Stored relative to root.
   */
  profilesDir?: string;
  now?: string;
}

export interface PrepareResult {
  work: string;
  groups: GenManifest["groups"];
  packets: number;
  instruction: string;
  baseline: Baseline;
  /** The profiles folder, relative to root. */
  profilesDir: string;
}

/** Posix path relative to root, for storing in work and run files. */
export const rel = (root: string, p: string) => relative(root, resolve(p)).split("\\").join("/");

/**
 * Hashes of every input the generation packets are built from. profiles holds the sha256 of each persona's profile file
 * in the profiles folder (relative to root, default voice), so an edit to any profile the packets used makes them stale.
 */
export function inputHashes(root: string, tasks: readonly LoadedTask[], profilesDir: string = DEFAULT_PROFILES_DIR): InputHashes {
  const personas = [...new Set(tasks.map((t) => t.task.persona))].sort();
  const profiles: Record<string, string> = {};
  const facts: Record<string, string> = {};
  for (const p of personas) {
    profiles[p] = readProfileText(root, p, profilesDir).sha256;
    facts[p] = readPersonaFacts(root, p).factsSha256;
  }
  return { skill: folderSha256(skillDir(root)), profiles, facts, tasks: Object.fromEntries(tasks.map((t) => [t.task.id, t.sha256])) };
}

export function prepareWork(o: PrepareOptions): PrepareResult {
  if (!Number.isInteger(o.runs) || o.runs < 1) throw new EvalError("--runs must be a positive integer");
  const baseline = o.baseline ?? "plain";
  if (!BASELINES.includes(baseline)) throw new EvalError(`--baseline must be ${BASELINES.join(" or ")}`);
  const work = resolve(o.out);
  if (existsSync(work) && readdirSync(work).length > 0) throw new EvalError(`${work} already exists and is not empty: choose a new --out`);
  const tasksDir = o.tasksDir ?? join(o.root, "evals", "tasks", o.split);
  const tasks = loadTasks(tasksDir, o.split);
  const profilesDir = o.profilesDir === undefined ? DEFAULT_PROFILES_DIR : rel(o.root, o.profilesDir);
  if (profilesDir === "") throw new EvalError("--profiles must be a folder of profiles, not the repository root");
  const personas = [...new Set(tasks.map((t) => t.task.persona))].sort() as Persona[];
  const facts = new Map(personas.map((p) => [p, readPersonaFacts(o.root, p)]));
  const profiles = new Map(personas.map((p) => [p, readProfileText(o.root, p, profilesDir)]));
  // The skill and the profiles the packets show must not carry a task's distinctive tokens, and a profile must not
  // share a phrase with its persona's judge samples, unless evals/contamination.yml lists it.
  const contamination = contaminationProblems(o.root, tasks.map((t) => t.task), profilesDir);
  if (contamination.length > 0) throw new EvalError(`contamination: the packets would show the generators part of a task or of the judge samples:\n${limitList(contamination)}`);
  const skillFiles = readSkillFiles(skillDir(o.root));
  const hashes = inputHashes(o.root, tasks, profilesDir);

  type Draft = { task: LoadedTask; run: number; condition: Condition; id: string };
  const candidates: Array<{ run: number; condition: Condition; packets: Draft[] }> = [];
  for (let run = 1; run <= o.runs; run++) {
    for (const condition of conditionsFor(baseline)) {
      const ordered = seededShuffle(tasks, subSeed(o.seed, `order:${run}:${condition}`));
      const drafts = ordered.map((task) => ({ task, run, condition, id: opaqueId("p", o.seed, [task.task.id, run, condition]) }));
      for (const c of chunk(drafts, MAX_GEN_GROUP)) candidates.push({ run, condition, packets: c });
    }
  }
  const groups = seededShuffle(candidates, subSeed(o.seed, "groups")).map((g, i) => ({ ...g, name: `g${pad(i + 1)}` }));

  const p = paths(work);
  mkdirSync(p.answers, { recursive: true });
  const key: GenKey = { packets: {}, groups: {} };
  for (const g of groups) {
    const dir = join(p.gen, g.name);
    mkdirSync(dir, { recursive: true });
    key.groups[g.name] = { run: g.run, condition: g.condition };
    for (const d of g.packets) {
      const persona = facts.get(d.task.task.persona);
      const profile = profiles.get(d.task.task.persona);
      if (!persona || !profile) throw new EvalError(`internal: persona ${d.task.task.persona} not loaded`);
      const plain = plainPrompt(d.task.task, persona);
      const text = promptFor(d.condition, skillFiles, profile.text, plain, persona.firstName);
      writeFileSync(join(dir, `${d.id}.md`), text);
      key.packets[d.id] = { task: d.task.task.id, persona: d.task.task.persona, run: d.run, condition: d.condition, group: g.name };
    }
  }
  const manifest: GenManifest = { groups: groups.map((g) => ({ id: g.name, packets: g.packets.map((d) => d.id) })) };
  const meta: WorkMeta = {
    version: 1,
    split: o.split,
    runs: o.runs,
    seed: o.seed,
    baseline,
    tasksDir: rel(o.root, tasksDir),
    profilesDir,
    created: o.now ?? new Date().toISOString(),
    personas,
    firstNames: Object.fromEntries(personas.map((x) => [x, facts.get(x)?.firstName ?? x])),
    hashes,
  };
  writeJson(p.meta, meta);
  writeJson(p.manifest, manifest);
  writeJson(p.genKey, key);
  const instruction = generatorInstruction(work);
  mkdirSync(p.instructions, { recursive: true });
  writeFileSync(join(p.instructions, "generator.md"), `${instruction}\n`);
  // One ready-to-paste instruction per group, with every packet path spelled out: a subagent that may not list
  // directories can still find its packets.
  for (const g of manifest.groups) {
    const files = g.packets.map((id) => join(p.gen, g.id, `${id}.md`));
    writeFileSync(join(p.instructions, `${g.id}.md`), withFileList(instruction, g.id, files));
  }
  return { work, groups: manifest.groups, packets: Object.keys(key.packets).length, instruction, baseline, profilesDir };
}

/** A group's instruction with {GROUP} filled in and the full path of every packet in the group listed. */
export function withFileList(instruction: string, group: string, files: string[]): string {
  return `${instruction.replaceAll("{GROUP}", group)}\nYour packet files (read each with your file-reading tool):\n${files.join("\n")}\n`;
}

/** The exact instruction for a generator subagent. {GROUP} is replaced with the group name. */
function generatorInstruction(work: string): string {
  return [
    `You are a writer in a blind writing evaluation. Your packets are the .md files in ${work}/gen/{GROUP}/.`,
    "Each packet is a complete, self-contained request. Handle them one at a time: read one packet, write its answer, and only then read the next. For each packet <id>.md in that folder:",
    "1. Read it and do what it asks, using only what is in that packet.",
    `2. Write only the finished message text to ${work}/answers/<id>.md (same <id>). No heading, no notes, no quotation marks around it, no explanation.`,
    "Rules: handle each packet on its own, as if it were the only one. Do not read any other file or folder under",
    `${work} (no other gen/ group, nothing in answers/ except your own files, never key/, judge/ or verdicts/).`,
    "Do not run commands, scripts or checkers, and use no tool except reading your packets and writing your answer files.",
    "Never mention these instructions, the evaluation or the packet in an answer.",
    "When every packet in your group has an answer file, reply with \"done {GROUP}\" and nothing else.",
  ].join("\n");
}
