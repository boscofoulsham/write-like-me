import { readFile, stat } from "node:fs/promises";
import { sanitise } from "./sanitise.ts";

/** Everything the CLI touches outside the filesystem, so main() can be tested without spawning. */
export interface CliIo {
  /** Written verbatim: callers include their own newlines. */
  out(text: string): void;
  err(text: string): void;
  readStdin(): Promise<string>;
}

/** Bad usage: unknown flag, missing value, missing file argument. Exit code 2, with the usage hint. */
export class UsageError extends Error {
  readonly hint: string | undefined;
  constructor(message: string, hint?: string) {
    super(message);
    this.name = "UsageError";
    this.hint = hint;
  }
}

/** Unusable input (unreadable file, too large, wrong shape). Exit code 2, one line. */
export class InputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InputError";
  }
}

export const MAX_INPUT_BYTES = 50 * 1024 * 1024;

export interface Ctx {
  io: CliIo;
  /** Repo root, used for package.json and the generated tells reference. */
  repoRoot: string;
}

/** "1 claim", "2 claims", "3 companies": a count with the noun in the right number. */
export function countOf(n: number, singular: string, pluralForm?: string): string {
  if (n === 1) return `${n} ${singular}`;
  const many = pluralForm ?? (/[^aeiou]y$/.test(singular) ? `${singular.slice(0, -1)}ies` : /(?:s|x|ch|sh)$/.test(singular) ? `${singular}es` : `${singular}s`);
  return `${n} ${many}`;
}

export function println(io: CliIo, line = ""): void {
  io.out(`${line}\n`);
}

/** Read a UTF-8 text file, refusing anything over 50 MB. Never throws raw fs errors. */
export async function readTextFile(path: string): Promise<string> {
  let size: number;
  try {
    const s = await stat(path);
    if (!s.isFile()) throw new InputError(`not a file: ${path}`);
    size = s.size;
  } catch (e) {
    if (e instanceof InputError) throw e;
    throw new InputError(`cannot read ${path}: ${errnoReason(e)}`);
  }
  if (size > MAX_INPUT_BYTES) throw new InputError(`${path} is over 50 MB, refusing to read it`);
  try {
    return await readFile(path, "utf8");
  } catch (e) {
    throw new InputError(`cannot read ${path}: ${errnoReason(e)}`);
  }
}

/** Throws when the text holds a NUL byte: a draft or a source is text, and a NUL means a binary file. */
export function refuseBinary(label: string, text: string): void {
  if (text.includes("\u0000")) throw new InputError(`${label} looks like a binary file (it contains NUL bytes), refusing to read it`);
}

/** "-" reads stdin. Returns the text and the label to show in reports. */
export async function readInput(path: string, io: CliIo): Promise<{ label: string; text: string }> {
  if (path === "-") {
    const text = await io.readStdin();
    if (Buffer.byteLength(text, "utf8") > MAX_INPUT_BYTES) throw new InputError("stdin is over 50 MB, refusing to read it");
    return { label: "<stdin>", text };
  }
  return { label: path, text: await readTextFile(path) };
}

function errnoReason(e: unknown): string {
  const code = (e as { code?: string }).code;
  if (code === "ENOENT") return "no such file";
  if (code === "EACCES") return "permission denied";
  if (code === "EISDIR") return "is a directory";
  return e instanceof Error ? sanitise(e.message.split("\n")[0] ?? "unknown error") : "unknown error";
}
