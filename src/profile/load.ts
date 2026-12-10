import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { parseDocument } from "yaml";
import type { ZodIssue } from "zod";
import { recordRawFrontmatter } from "./raw.ts";
import { VoiceProfile } from "./schema.ts";

export { rawFrontmatterOf } from "./raw.ts";

export interface ParsedProfile {
  profile: VoiceProfile;
  /** Markdown after the frontmatter. */
  body: string;
}

/** Keys that name parts of a JavaScript object's prototype chain. A profile never needs them, at any depth. */
const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(["__proto__", "constructor", "prototype"]);

/**
 * Issues for each key named __proto__, constructor or prototype anywhere in the parsed frontmatter. The schema would
 * drop such a key without a word (a record schema skips "__proto__"), so its text would reach no check. The walk
 * keeps the path to the current value, so an alias that points back at its own parent cannot loop.
 */
function forbiddenKeys(value: unknown, path: string, onPath: Set<object>, out: string[]): void {
  if (value === null || typeof value !== "object" || onPath.has(value)) return;
  onPath.add(value);
  if (Array.isArray(value)) value.forEach((v, i) => forbiddenKeys(v, `${path}[${i}]`, onPath, out));
  else {
    for (const k of Object.keys(value)) {
      const p = path === "" ? k : `${path}.${k}`;
      if (FORBIDDEN_KEYS.has(k)) out.push(`${p}: the key "${k}" is not allowed in a profile`);
      forbiddenKeys((value as Record<string, unknown>)[k], p, onPath, out);
    }
  }
  onPath.delete(value);
}

export class ProfileError extends Error {
  readonly issues: string[];
  constructor(message: string, issues: string[]) {
    super(message);
    this.name = "ProfileError";
    this.issues = issues;
  }
}

/** Profiles are small. Anything bigger is a mistake or an attack. */
export const MAX_PROFILE_BYTES = 256 * 1024;
const MAX_ALIAS_COUNT = 5;

function fail(source: string, issues: string[]): never {
  const n = issues.length;
  throw new ProfileError(`${source}: invalid voice profile (${n} ${n === 1 ? "issue" : "issues"}): ${issues.join("; ")}`, issues);
}

/** Splits a document into the frontmatter text and the body. Returns undefined when there is no frontmatter. */
function splitFrontmatter(text: string): { front: string; body: string } | undefined {
  const lines = text.split("\n");
  if (lines[0] === undefined || !/^---[ \t]*$/.test(lines[0])) return undefined;
  for (let i = 1; i < lines.length; i++) {
    if (/^---[ \t]*$/.test(lines[i] ?? "")) {
      return { front: lines.slice(1, i).join("\n"), body: lines.slice(i + 1).join("\n") };
    }
  }
  return undefined;
}

function formatPath(path: PropertyKey[]): string {
  return path.map((p) => String(p)).join(".");
}

function describeIssue(issue: ZodIssue): string[] {
  const base = formatPath(issue.path);
  const at = (rest: string) => (base ? `${base}: ${rest}` : rest);
  switch (issue.code) {
    case "unrecognized_keys":
      return issue.keys.map((k) => {
        const p = base ? `${base}.${k}` : k;
        return `${p}: unknown key`;
      });
    case "invalid_type": {
      if (issue.message.endsWith("received undefined")) return [at("required")];
      const e = issue.expected;
      const noun = e === "int" ? "an integer" : /^[aeiou]/.test(e) ? `an ${e}` : `a ${e}`;
      return [at(`expected ${noun}`)];
    }
    case "invalid_value": {
      const values = issue.values.map((v) => JSON.stringify(v)).join(", ");
      return [at(issue.values.length === 1 ? `expected ${values}` : `expected one of ${values}`)];
    }
    case "too_small":
      if (issue.origin === "number") {
        const positive = issue.minimum === 0 && issue.inclusive === false;
        return [at(positive ? "expected a positive integer" : `expected a number of at least ${String(issue.minimum)}`)];
      }
      if (issue.origin === "string" && Number(issue.minimum) <= 1) return [at("must not be empty")];
      if (issue.origin === "string") return [at(`must be at least ${String(issue.minimum)} characters`)];
      if (issue.origin === "array") return [at(`must have at least ${String(issue.minimum)} item(s)`)];
      return [at(issue.message)];
    case "too_big":
      if (issue.origin === "number") return [at(`expected a number of at most ${String(issue.maximum)}`)];
      if (issue.origin === "string") return [at(`must be at most ${String(issue.maximum)} characters`)];
      return [at(issue.message)];
    case "invalid_format":
      if (issue.format === "safeint" || issue.format === "int") return [at("expected an integer")];
      // A schema-written message ("must be one line with no control characters") beats the raw pattern.
      if (issue.format === "regex" && !issue.message.startsWith("Invalid")) return [at(issue.message)];
      if (issue.format === "regex") return [at(`does not match the required format (${String(issue.pattern)})`)];
      return [at(issue.message)];
    default:
      return [at(issue.message)];
  }
}

/** Throws ProfileError with readable issues ("channels.email.max_words: expected a positive integer"). */
export function parseProfile(markdown: string, source = "<profile>"): ParsedProfile {
  if (Buffer.byteLength(markdown, "utf8") > MAX_PROFILE_BYTES) {
    fail(source, [`file is larger than ${MAX_PROFILE_BYTES / 1024} KB`]);
  }
  let text = markdown.charCodeAt(0) === 0xfeff ? markdown.slice(1) : markdown;
  text = text.replace(/\r\n/g, "\n");
  if (text.trim() === "") fail(source, ["file is empty"]);

  const parts = splitFrontmatter(text);
  if (!parts) {
    fail(source, [
      /^---[ \t]*$/m.test(text.split("\n")[0] ?? "")
        ? "frontmatter is not closed: add a line with only --- after the settings"
        : "missing frontmatter: the first line of the file must be --- on its own",
    ]);
  }

  const doc = parseDocument(parts.front, {
    schema: "core",
    uniqueKeys: true,
    customTags: [],
    merge: false,
    strict: true,
    prettyErrors: true,
  });
  if (doc.errors.length > 0) {
    fail(
      source,
      doc.errors.map((e) => {
        const line = e.linePos?.[0]?.line;
        const msg = (e.message.split("\n")[0] ?? e.message).replace(/ at line \d+, column \d+:?$/, "");
        return `frontmatter${line ? ` (line ${line + 1})` : ""}: ${msg}`;
      }),
    );
  }
  let data: unknown;
  try {
    data = doc.toJS({ maxAliasCount: MAX_ALIAS_COUNT });
  } catch (e) {
    fail(source, [`frontmatter: ${e instanceof Error ? e.message : String(e)}`]);
  }
  if (data === null || data === undefined) fail(source, ["frontmatter is empty"]);
  if (typeof data !== "object" || Array.isArray(data)) fail(source, ["frontmatter must be a list of settings (key: value)"]);
  const frontmatter = data as Record<string, unknown>;
  const forbidden: string[] = [];
  forbiddenKeys(frontmatter, "", new Set(), forbidden);
  if (forbidden.length > 0) fail(source, forbidden);

  const result = VoiceProfile.safeParse(frontmatter);
  if (!result.success) fail(source, result.error.issues.flatMap(describeIssue));
  recordRawFrontmatter(result.data, frontmatter);
  return { profile: result.data, body: parts.body };
}

/**
 * Reads and parses a profile file. Checks it is a regular file of at most MAX_PROFILE_BYTES before reading, so a
 * device (/dev/zero), a FIFO or a huge file fails at once instead of hanging or filling memory.
 */
export async function loadProfile(path: string): Promise<ParsedProfile> {
  const tooBig = `file is larger than ${MAX_PROFILE_BYTES / 1024} KB`;
  // O_NONBLOCK so opening a FIFO with no writer returns at once; the fstat below then refuses it.
  const handle = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const st = await handle.stat();
    if (!st.isFile()) fail(path, ["not a regular file"]);
    if (st.size > MAX_PROFILE_BYTES) fail(path, [tooBig]);
    // Read at most one byte past the limit, in case the file grew after the check.
    const buf = Buffer.alloc(MAX_PROFILE_BYTES + 1);
    let filled = 0;
    while (filled < buf.length) {
      const { bytesRead } = await handle.read(buf, filled, buf.length - filled, filled);
      if (bytesRead === 0) break;
      filled += bytesRead;
    }
    if (filled > MAX_PROFILE_BYTES) fail(path, [tooBig]);
    return parseProfile(buf.subarray(0, filled).toString("utf8"), path);
  } finally {
    await handle.close();
  }
}
