import { parseArgs } from "node:util";
import type { ParseArgsConfig } from "node:util";
import { UsageError } from "./io.ts";
import { sanitiseOneLine } from "./sanitise.ts";

type OptionSpec = NonNullable<ParseArgsConfig["options"]>;

export interface Parsed<O extends OptionSpec> {
  values: ReturnType<typeof parseArgs<{ options: O; allowPositionals: true; strict: true }>>["values"];
  positionals: string[];
}

/** Strict parseArgs with a one-line error and the usage hint on failure. */
export function parse<O extends OptionSpec>(argv: string[], options: O, hint: string): Parsed<O> {
  try {
    const r = parseArgs({ args: argv, options, allowPositionals: true, strict: true });
    return { values: r.values, positionals: r.positionals };
  } catch (e) {
    const raw = e instanceof Error ? e.message : String(e);
    const message = sanitiseOneLine(raw.split(". To specify")[0] ?? raw);
    throw new UsageError(message, hint);
  }
}

/** Parse a flag that takes a closed set of values. */
export function oneOf<T extends string>(flag: string, value: string | undefined, allowed: readonly T[], fallback: T, hint: string): T {
  if (value === undefined) return fallback;
  if ((allowed as readonly string[]).includes(value)) return value as T;
  throw new UsageError(`--${flag} must be one of ${allowed.join(", ")} (got "${sanitiseOneLine(value)}")`, hint);
}
