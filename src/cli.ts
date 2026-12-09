#!/usr/bin/env node
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { runCli } from "./cli/main.ts";
import type { CliIo } from "./cli/io.ts";

const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));

/** Run the CLI with the given arguments (without node and the script path) and return the exit code. */
export function main(argv: string[], io: CliIo, opts: { repoRoot?: string } = {}): Promise<number> {
  return runCli(argv, io, { repoRoot: opts.repoRoot ?? REPO_ROOT });
}

async function readAllStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string));
  return Buffer.concat(chunks).toString("utf8");
}

const realIo: CliIo = {
  out: (s) => void process.stdout.write(s),
  err: (s) => void process.stderr.write(s),
  readStdin: readAllStdin,
};

function isDirectRun(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isDirectRun()) {
  process.exitCode = await main(process.argv.slice(2), realIo);
}
