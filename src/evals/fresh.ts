// The stale-number gate. A run file only counts while everything it measured is unchanged: the skill folder, each
// voice profile (from the run's profiles folder, default voice/), each fact sheet, each judge sample file and each task. Any mismatch, a missing hash or a task the
// run does not cover is a problem ("re-run needed"), never a pass. Stored numbers are recomputed, never trusted.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { completenessProblems, computeFlags, computeResults, jsonDiff } from "./analyse.ts";
import { draftMetrics } from "./metrics.ts";
import { DEFAULT_PROFILES_DIR, factsPath, judgeSamplesPath, profilePath, skillDir } from "./personas.ts";
import type { RunFile } from "./runfile.ts";
import { metricsContexts } from "./score.ts";
import { validateTasksDir } from "./tasks.ts";
import { fileSha256, folderSha256 } from "./util.ts";
import { metaProfilesDir } from "./work.ts";

const short = (h: string | undefined) => (h === undefined ? "none" : h.slice(0, 12));
const hashOr = (path: string) => (existsSync(path) ? fileSha256(path) : undefined);

/** Hash, coverage and completeness problems of a run file against the repository at root. */
function staleProblems(root: string, run: RunFile): string[] {
  const problems: string[] = [];
  const skillNow = existsSync(join(skillDir(root), "SKILL.md")) ? folderSha256(skillDir(root)) : undefined;
  if (skillNow !== run.hashes.skill) problems.push(`skill folder sha256 was ${short(run.hashes.skill)} when measured, is ${short(skillNow)} now: re-run needed`);

  const personas = [...new Set(run.tasks.map((t) => t.persona))].sort();
  const profilesDir = metaProfilesDir(run.meta);
  const kinds = [
    ["profiles", "voice profile", (r: string, p: string) => profilePath(r, p, profilesDir)],
    ["facts", "fact sheet", factsPath],
    ["judgeSamples", "judge samples", judgeSamplesPath],
  ] as const;
  for (const [key, what, pathOf] of kinds) {
    for (const p of personas) {
      const recorded = run.hashes[key][p];
      const now = hashOr(pathOf(root, p));
      const name = `${what} for ${p}${key === "profiles" && profilesDir !== DEFAULT_PROFILES_DIR ? ` (${profilesDir}/${p}.md)` : ""}`;
      if (recorded === undefined) problems.push(`${name}: the run file records no hash: re-run needed`);
      else if (recorded !== now) problems.push(`${name} was ${short(recorded)} when measured, is ${short(now)} now: re-run needed`);
    }
  }

  const { tasks, problems: taskProblems } = validateTasksDir(join(root, run.meta.tasksDir), run.meta.split);
  for (const tp of taskProblems) problems.push(`tasks: ${tp}`);
  const nowTasks = new Map(tasks.map((t) => [t.task.id, t]));
  for (const t of run.tasks) {
    const recorded = run.hashes.tasks[t.id];
    const now = nowTasks.get(t.id)?.sha256;
    if (recorded === undefined) problems.push(`task ${t.id}: the run file records no hash: re-run needed`);
    else if (now !== undefined && recorded !== now) problems.push(`task ${t.id} was ${short(recorded)} when measured, is ${short(now)} now: re-run needed`);
  }
  problems.push(...completenessProblems(run, tasks.map((t) => ({ id: t.task.id, persona: t.task.persona, channel: t.task.channel }))));
  return problems;
}

/** Recomputes every output's deterministic metrics with the current checkers; lists outputs whose stored metrics differ. */
function metricsProblems(root: string, run: RunFile): string[] {
  const { tasks } = validateTasksDir(join(root, run.meta.tasksDir), run.meta.split);
  let contexts;
  try {
    contexts = metricsContexts(root, tasks.filter((t) => run.tasks.some((x) => x.id === t.task.id)), metaProfilesDir(run.meta));
  } catch (e) {
    return [`cannot recompute deterministic metrics: ${(e as Error).message}`];
  }
  const problems: string[] = [];
  for (const o of run.outputs) {
    const ctx = contexts.get(o.task);
    if (!ctx) {
      problems.push(`${o.task} run ${o.run} ${o.condition}: task not found, metrics cannot be recomputed`);
      continue;
    }
    let now;
    try {
      now = draftMetrics(o.text, ctx);
    } catch (e) {
      problems.push(`${o.task} run ${o.run} ${o.condition}: metrics failed: ${(e as Error).message}`);
      continue;
    }
    const diff = jsonDiff(o.metrics, now);
    if (diff.length > 0) problems.push(`${o.task} run ${o.run} ${o.condition}: stored metrics differ from recomputed ones (${diff.slice(0, 3).join("; ")})`);
  }
  return problems;
}

/** Recomputes results and flags from the stored outputs and verdicts; lists where the stored ones differ. */
function storedResultsProblems(run: RunFile): string[] {
  const out: string[] = [];
  const r = jsonDiff(run.results, computeResults(run));
  if (r.length > 0) out.push(`stored results differ from results recomputed from the outputs and verdicts: ${r.slice(0, 5).join("; ")}`);
  const f = jsonDiff(run.flags, computeFlags(run));
  if (f.length > 0) out.push(`stored flags differ from flags recomputed from the outputs: ${f.slice(0, 5).join("; ")}`);
  return out;
}

/** Everything --fresh checks. Empty means the run file is fresh. */
export function freshProblems(root: string, run: RunFile): string[] {
  return [...staleProblems(root, run), ...metricsProblems(root, run), ...storedResultsProblems(run)];
}
