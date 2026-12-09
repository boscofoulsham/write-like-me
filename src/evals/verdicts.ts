// Judge answers. Each judge writes one JSON object per line, one line per packet. Parsing is strict: prose, code
// fences, unknown keys, a wrong answer type for the packet or a duplicate packet fails the whole set.
import { z } from "zod";
import { EvalError, limitList, readJsonObjectLines, zodProblems } from "./util.ts";
import type { JudgeType } from "./work.ts";

export const Choice = z.enum(["A", "B", "tie"]);
export type Choice = z.infer<typeof Choice>;

const reason = z.string().trim().min(1).max(600);
const packetId = z.string().regex(/^j-[0-9a-f]{12}$/);

/** Voice packet answer: which draft this person wrote (style), and which reads more like AI (ai). */
export const VoiceVerdict = z
  .object({
    packet: packetId,
    style: Choice,
    style_reason: reason,
    ai: Choice,
    ai_reason: reason,
  })
  .strict();
export type VoiceVerdict = z.infer<typeof VoiceVerdict>;

const quotes = z.array(z.string().trim().min(1).max(600)).max(50);

/** Faith packet answer: every unsupported statement per draft (quoted), then invented per draft. */
export const FaithVerdict = z
  .object({
    packet: packetId,
    unsupported_a: quotes,
    invented_a: z.boolean(),
    unsupported_b: quotes,
    invented_b: z.boolean(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.invented_a !== v.unsupported_a.length > 0) ctx.addIssue({ code: "custom", path: ["invented_a"], message: "invented_a must be true exactly when unsupported_a lists something" });
    if (v.invented_b !== v.unsupported_b.length > 0) ctx.addIssue({ code: "custom", path: ["invented_b"], message: "invented_b must be true exactly when unsupported_b lists something" });
  });
export type FaithVerdict = z.infer<typeof FaithVerdict>;

export interface ParsedVerdicts {
  voice: Map<string, VoiceVerdict>;
  faith: Map<string, FaithVerdict>;
}

/**
 * Parses the verdict files against the judge packets. typeOf maps every judge packet id to its type.
 * Fails on unknown packets, duplicates, answers of the wrong type, and (when requireAll) missing packets.
 */
export function parseVerdicts(files: ReadonlyArray<{ label: string; text: string }>, typeOf: ReadonlyMap<string, JudgeType>, requireAll = true): ParsedVerdicts {
  const voice = new Map<string, VoiceVerdict>();
  const faith = new Map<string, FaithVerdict>();
  const where = new Map<string, string>();
  const problems: string[] = [];
  for (const f of files) {
    for (const { line, value } of readJsonObjectLines(f.text, f.label)) {
      const at = `${f.label}:${line}`;
      const id = typeof value.packet === "string" ? value.packet : null;
      if (id === null) {
        problems.push(`${at}: no "packet" id`);
        continue;
      }
      const type = typeOf.get(id);
      if (!type) {
        problems.push(`${at}: unknown packet ${id.slice(0, 40)}`);
        continue;
      }
      if (where.has(id)) {
        problems.push(`${at}: duplicate verdict for ${id} (first at ${where.get(id)})`);
        continue;
      }
      where.set(id, at);
      const schema = type === "voice" ? VoiceVerdict : FaithVerdict;
      const issues = zodProblems(schema, value);
      if (issues.length > 0) {
        problems.push(`${at}: not a valid ${type} verdict: ${issues.join("; ")}`);
        continue;
      }
      if (type === "voice") voice.set(id, VoiceVerdict.parse(value));
      else faith.set(id, FaithVerdict.parse(value));
    }
  }
  if (requireAll) {
    const missing = [...typeOf.keys()].filter((id) => !where.has(id)).sort();
    if (missing.length > 0) problems.push(`missing verdicts for ${missing.length} judge packet(s): ${missing.slice(0, 20).join(", ")}${missing.length > 20 ? ", ..." : ""}`);
  }
  if (problems.length > 0) throw new EvalError(`invalid verdicts:\n${limitList(problems)}`);
  return { voice, faith };
}
