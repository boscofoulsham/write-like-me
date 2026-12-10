// Pairwise statistics for the judged questions: wins, losses and ties of the skill draft over the plain draft,
// the tie-excluded win rate and a task-clustered bootstrap interval for it.
import { makeRng } from "./util.ts";

export type Outcome = "win" | "loss" | "tie";
export type Question = "style" | "ai";

/**
 * Turns one voice verdict into the skill condition's outcome. style: the draft judged as written by the person wins.
 * ai: the draft judged MORE like AI loses, so a win means the skill draft was judged less like AI.
 */
export function outcomeFor(question: Question, choice: "A" | "B" | "tie", skillIs: "A" | "B"): Outcome {
  if (choice === "tie") return "tie";
  const pickedSkill = choice === skillIs;
  if (question === "style") return pickedSkill ? "win" : "loss";
  return pickedSkill ? "loss" : "win";
}

export interface TaskTally {
  task: string;
  wins: number;
  losses: number;
  ties: number;
}

export interface QuestionStats {
  /** Verdicts counted (task x run). */
  n: number;
  tasks: number;
  wins: number;
  losses: number;
  ties: number;
  /** wins / (wins + losses), null with no decisive verdict. */
  winRate: number | null;
  /** (wins + ties / 2) / n, null with no verdicts. */
  tiesHalf: number | null;
  /** Task-clustered bootstrap 95% interval of winRate, null when it cannot be computed. */
  bootstrap: [number, number] | null;
}

const BOOTSTRAP_RESAMPLES = 10000;

/** The q quantile of sorted values, with linear interpolation. */
function percentileOf(sorted: readonly number[], q: number): number {
  const pos = q * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return (sorted[lo] as number) + ((sorted[hi] as number) - (sorted[lo] as number)) * (pos - lo);
}

/**
 * Task-clustered bootstrap 95% interval for the drop in the share of drafts that invent something: (baseline
 * inventing drafts - skill inventing drafts) / drafts per condition, over a resample of tasks drawn with replacement.
 * Seeded, 2.5th and 97.5th percentiles. Above 0 means the skill invents less.
 */
export function faithDifferenceBootstrap(tasks: ReadonlyArray<{ baseline: number; skill: number; drafts: number }>, seed: number, resamples = BOOTSTRAP_RESAMPLES): [number, number] | null {
  if (tasks.length === 0) return null;
  const rng = makeRng(seed);
  const diffs: number[] = [];
  for (let r = 0; r < resamples; r++) {
    let b = 0;
    let s = 0;
    let n = 0;
    for (let i = 0; i < tasks.length; i++) {
      const t = tasks[Math.floor(rng() * tasks.length)] as { baseline: number; skill: number; drafts: number };
      b += t.baseline;
      s += t.skill;
      n += t.drafts;
    }
    if (n > 0) diffs.push((b - s) / n);
  }
  if (diffs.length === 0) return null;
  diffs.sort((x, y) => x - y);
  return [percentileOf(diffs, 0.025), percentileOf(diffs, 0.975)];
}


/**
 * Task-clustered bootstrap 95% interval for the tie-excluded win rate. Each resample draws as many tasks as there are,
 * with replacement, adds up their decisive wins and losses and records wins / (wins + losses). Resamples with no decisive
 * verdict are skipped. The interval is the 2.5th and 97.5th percentile (linear interpolation). Seeded.
 */
export function clusteredBootstrap(tasks: ReadonlyArray<{ wins: number; losses: number }>, seed: number, resamples = BOOTSTRAP_RESAMPLES): [number, number] | null {
  if (tasks.length === 0) return null;
  const rng = makeRng(seed);
  const rates: number[] = [];
  for (let r = 0; r < resamples; r++) {
    let w = 0;
    let l = 0;
    for (let i = 0; i < tasks.length; i++) {
      const t = tasks[Math.floor(rng() * tasks.length)] as { wins: number; losses: number };
      w += t.wins;
      l += t.losses;
    }
    if (w + l > 0) rates.push(w / (w + l));
  }
  if (rates.length === 0) return null;
  rates.sort((a, b) => a - b);
  return [percentileOf(rates, 0.025), percentileOf(rates, 0.975)];
}

export function questionStats(perTask: readonly TaskTally[], seed: number): QuestionStats {
  const wins = perTask.reduce((a, t) => a + t.wins, 0);
  const losses = perTask.reduce((a, t) => a + t.losses, 0);
  const ties = perTask.reduce((a, t) => a + t.ties, 0);
  const n = wins + losses + ties;
  return {
    n,
    tasks: perTask.length,
    wins,
    losses,
    ties,
    winRate: wins + losses === 0 ? null : wins / (wins + losses),
    tiesHalf: n === 0 ? null : (wins + ties / 2) / n,
    bootstrap: clusteredBootstrap(perTask, seed),
  };
}

/** Tallies outcomes per task, sorted by task id. */
export function tally(items: ReadonlyArray<{ task: string; outcome: Outcome }>): TaskTally[] {
  const m = new Map<string, TaskTally>();
  for (const it of items) {
    const t = m.get(it.task) ?? { task: it.task, wins: 0, losses: 0, ties: 0 };
    if (it.outcome === "win") t.wins++;
    else if (it.outcome === "loss") t.losses++;
    else t.ties++;
    m.set(it.task, t);
  }
  return [...m.values()].sort((a, b) => a.task.localeCompare(b.task));
}
