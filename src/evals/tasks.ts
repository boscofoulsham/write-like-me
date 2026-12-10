// Loads eval tasks (one YAML file per task, schema in task-schema.ts) and validates them.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { parse as parseYaml } from "yaml";
import { Task } from "./task-schema.ts";
import { EvalError, limitList, sha256 } from "./util.ts";

export interface LoadedTask {
  task: Task;
  /** Path as given (joined from the tasks dir). */
  file: string;
  /** sha256 of the raw file bytes: any edit to a task makes a run that measured it stale. */
  sha256: string;
}

const isTaskFile = (n: string) => /\.ya?ml$/.test(n) && !n.startsWith(".");

/** Every problem in a tasks folder, without throwing. An empty list means every file is a valid task. */
export function validateTasksDir(dir: string, split?: "dev" | "test"): { tasks: LoadedTask[]; problems: string[] } {
  const problems: string[] = [];
  const tasks: LoadedTask[] = [];
  if (!existsSync(dir)) return { tasks, problems: [`${dir}: no such folder`] };
  const names = readdirSync(dir).filter(isTaskFile).sort();
  const seen = new Map<string, string>();
  for (const name of names) {
    const file = join(dir, name);
    const raw = readFileSync(file);
    let doc: unknown;
    try {
      doc = parseYaml(raw.toString("utf8"));
    } catch (e) {
      problems.push(`${name}: not valid YAML (${(e as Error).message.split("\n")[0]})`);
      continue;
    }
    const r = Task.safeParse(doc);
    if (!r.success) {
      for (const i of r.error.issues) problems.push(`${name}: ${i.path.join(".") || "(task)"}: ${i.message}`);
      continue;
    }
    const t = r.data;
    const stem = basename(name).replace(/\.ya?ml$/, "");
    if (stem !== t.id) problems.push(`${name}: the file name must be the task id (${t.id}.yml)`);
    if (split && t.split !== split) problems.push(`${name}: split is ${t.split} but the file is in the ${split} folder`);
    // The report counts asks-about results as gap-task drafts, which holds only with one asks-about check per task.
    if (t.checks.filter((c) => c.type === "asks-about").length > 1) problems.push(`${name}: at most one asks-about check per task (put the alternatives in one pattern)`);
    const prev = seen.get(t.id);
    if (prev) problems.push(`${name}: duplicate task id ${t.id} (also in ${prev})`);
    seen.set(t.id, name);
    tasks.push({ task: t, file, sha256: sha256(raw) });
  }
  return { tasks: tasks.sort((a, b) => a.task.id.localeCompare(b.task.id)), problems };
}

/** Loads and validates every task in dir. Throws one EvalError listing every problem. */
export function loadTasks(dir: string, split?: "dev" | "test"): LoadedTask[] {
  const { tasks, problems } = validateTasksDir(dir, split);
  if (problems.length > 0) throw new EvalError(`invalid tasks in ${dir}:\n${limitList(problems)}`);
  if (tasks.length === 0) throw new EvalError(`no task files (*.yml) in ${dir}`);
  return tasks;
}
