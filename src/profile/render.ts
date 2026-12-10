import { stringify } from "yaml";
import { CHANNELS } from "./schema.ts";
import type { VoiceProfile } from "./schema.ts";

type Obj = Record<string, unknown>;

const TOP_ORDER = [
  "schema",
  "name",
  "person",
  "spelling",
  "register",
  "sentences",
  "punctuation",
  "lowercase_channels",
  "channels",
  "templates",
  "banned_phrases",
  "own_phrases",
  "pairs",
  "samples",
  "provenance",
];
const ORDERS: Record<string, string[]> = {
  sentences: ["target_words", "max_words"],
  punctuation: ["exclamation_marks", "em_dashes", "semicolons", "emoji"],
  channelStyle: ["greeting", "sign_off", "max_words", "max_chars", "notes"],
  template: ["id", "channel", "when", "text"],
  pair: ["bad", "good", "why"],
  sample: ["channel", "context", "text"],
  provenance: ["sources", "anonymised", "reviewed_by_person", "built"],
};

function ordered(value: unknown, order: readonly string[]): Obj {
  const src = value as Obj;
  const out: Obj = {};
  for (const key of order) if (src[key] !== undefined) out[key] = src[key];
  for (const key of Object.keys(src).sort()) if (!(key in out) && src[key] !== undefined) out[key] = src[key];
  return out;
}

function toPlain(profile: VoiceProfile): Obj {
  const p = profile as unknown as Obj;
  const out = ordered(p, TOP_ORDER);
  out["sentences"] = ordered(p["sentences"], ORDERS["sentences"] ?? []);
  out["punctuation"] = ordered(p["punctuation"], ORDERS["punctuation"] ?? []);
  const channels = (p["channels"] ?? {}) as Obj;
  out["channels"] = ordered(channels, CHANNELS);
  for (const key of Object.keys(out["channels"] as Obj)) {
    (out["channels"] as Obj)[key] = ordered(channels[key], ORDERS["channelStyle"] ?? []);
  }
  const list = (key: string, order: string[]) => (((p[key] ?? []) as unknown[]).map((v) => ordered(v, order)));
  out["templates"] = list("templates", ORDERS["template"] ?? []);
  out["pairs"] = list("pairs", ORDERS["pair"] ?? []);
  out["samples"] = list("samples", ORDERS["sample"] ?? []);
  out["provenance"] = ordered(p["provenance"], ORDERS["provenance"] ?? []);
  return out;
}

/** Frontmatter with a stable key order and block scalars for multi-line text, then the body. parseProfile(renderProfile(p, b)) round-trips. */
export function renderProfile(profile: VoiceProfile, body = ""): string {
  const yamlText = stringify(toPlain(profile), {
    aliasDuplicateObjects: false,
    lineWidth: 0,
    blockQuote: "literal",
    indent: 2,
    defaultStringType: "PLAIN",
    defaultKeyType: "PLAIN",
    singleQuote: false,
  });
  return `---\n${yamlText}---\n${body}`;
}
