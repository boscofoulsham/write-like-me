import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";

export const UNIGNORED_WARNING =
  "This file is inside a git repository and is not ignored: a later `git add .` would commit your samples. Save it under private/ or add it to .gitignore.";

function git(args: string[], cwd: string): { status: number | null; stdout: string } | undefined {
  try {
    const r = spawnSync("git", args, { cwd, encoding: "utf8", timeout: 10_000, stdio: ["ignore", "pipe", "ignore"] });
    if (r.error) return undefined;
    return { status: r.status, stdout: r.stdout };
  } catch {
    return undefined;
  }
}

/**
 * True when `path` is inside a git work tree and git does not ignore it, so `git add .` would pick it up. False when
 * it is ignored, outside any repository, or git is missing or fails (the check is advice, never a blocker).
 */
export function inGitAndNotIgnored(path: string): boolean {
  const abs = resolve(path);
  const dir = dirname(abs);
  const inside = git(["rev-parse", "--is-inside-work-tree"], dir);
  if (!inside || inside.status !== 0 || inside.stdout.trim() !== "true") return false;
  // check-ignore exits 0 when the path is ignored, 1 when it is not, 128 on an error. A file git already tracks is
  // never reported as ignored, so it gets the warning too.
  const ignored = git(["check-ignore", "-q", "--", abs], dir);
  return ignored !== undefined && ignored.status === 1;
}
