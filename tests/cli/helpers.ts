import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main } from "../../src/cli.ts";

export interface RunResult {
  code: number;
  out: string;
  err: string;
}

export async function run(argv: string[], opts: { stdin?: string; repoRoot?: string } = {}): Promise<RunResult> {
  let out = "";
  let err = "";
  const code = await main(
    argv,
    {
      out: (s) => {
        out += s;
      },
      err: (s) => {
        err += s;
      },
      readStdin: async () => opts.stdin ?? "",
    },
    opts.repoRoot ? { repoRoot: opts.repoRoot } : {},
  );
  return { code, out, err };
}

export async function makeTmp(): Promise<{ dir: string; file: (name: string, text: string) => Promise<string>; cleanup: () => Promise<void> }> {
  const dir = await mkdtemp(join(tmpdir(), "wlm-cli-"));
  return {
    dir,
    file: async (name, text) => {
      const p = join(dir, name);
      await writeFile(p, text);
      return p;
    },
    cleanup: () => rm(dir, { recursive: true, force: true }),
  };
}

export const ESC = String.fromCharCode(27);
