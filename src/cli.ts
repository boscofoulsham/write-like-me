#!/usr/bin/env node
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { runCli } from "./cli/main.ts";
import { InputError, MAX_INPUT_BYTES } from "./cli/io.ts";
import type { CliIo } from "./cli/io.ts";

const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));

/** Run the CLI with the given arguments (without node and the script path) and return the exit code. */
export function main(argv: string[], io: CliIo, opts: { repoRoot?: string } = {}): Promise<number> {
  return runCli(argv, io, { repoRoot: opts.repoRoot ?? REPO_ROOT });
}

/**
 * Read a stream to the end as UTF-8, counting bytes as they arrive: once past `max` it stops reading (leaving the
 * loop destroys the stream) and throws, so a huge or endless pipe never fills memory.
 */
export async function readAllLimited(stream: AsyncIterable<unknown>, max = MAX_INPUT_BYTES): Promise<string> {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of stream) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    bytes += buf.length;
    if (bytes > max) throw new InputError(`stdin is over ${Math.round(max / (1024 * 1024))} MB, refusing to read it`);
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function readAllStdin(): Promise<string> {
  return readAllLimited(process.stdin);
}

/**
 * When the reader goes away (`write-like-me check x | head -3`), writing to the pipe fails with EPIPE. That is not an
 * error in the run: stop quietly instead of crashing with a stack trace.
 */
export function exitQuietlyOnEpipe(stream: NodeJS.WritableStream, exit: (code: number) => void = (c) => process.exit(c)): void {
  stream.on("error", (e: NodeJS.ErrnoException) => {
    if (e.code === "EPIPE") {
      exit(0);
      return;
    }
    throw e;
  });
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
  exitQuietlyOnEpipe(process.stdout);
  exitQuietlyOnEpipe(process.stderr);
  process.exitCode = await main(process.argv.slice(2), realIo);
}
