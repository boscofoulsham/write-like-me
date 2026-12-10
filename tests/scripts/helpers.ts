import { execFileSync, spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const SCRIPTS = fileURLToPath(new URL("../../scripts", import.meta.url));

export interface Repo {
  dir: string;
  add(files: Record<string, string | Buffer>, opts?: { track?: boolean }): Promise<void>;
  cleanup(): Promise<void>;
}

export async function makeRepo(): Promise<Repo> {
  const dir = await mkdtemp(join(tmpdir(), "wlm-script-"));
  execFileSync("git", ["init", "-q"], { cwd: dir });
  return {
    dir,
    async add(files, opts = {}) {
      for (const [name, content] of Object.entries(files)) {
        const p = join(dir, name);
        await mkdir(dirname(p), { recursive: true });
        await writeFile(p, content);
        if (opts.track !== false) execFileSync("git", ["add", "--", name], { cwd: dir });
      }
    },
    cleanup: () => rm(dir, { recursive: true, force: true }),
  };
}

/** Commits whatever is staged (or removes files first), with a fixed author so it works on any machine. */
export function commit(dir: string, message: string, remove: string[] = []): void {
  if (remove.length > 0) execFileSync("git", ["rm", "-q", "--", ...remove], { cwd: dir });
  execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false", "commit", "-q", "--allow-empty", "-m", message], { cwd: dir });
}

export function runScript(script: string, cwd: string, env: Record<string, string> = {}, args: string[] = []): { code: number; out: string } {
  const clean = { ...process.env };
  // The scripts read these; a test run inside GitHub Actions must not see the real ones.
  for (const k of ["WLM_DENYLIST", "WLM_DENYLIST_REQUIRED", "GITHUB_ACTIONS", "GITHUB_EVENT_NAME", "GITHUB_REF"]) delete clean[k];
  const r = spawnSync("node", [join(SCRIPTS, script), ...args], { cwd, env: { ...clean, ...env }, encoding: "utf8" });
  return { code: r.status ?? -1, out: `${r.stdout}${r.stderr}` };
}
