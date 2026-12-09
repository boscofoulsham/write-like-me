// Eval task schema (contract, owned by the lead). One YAML file per task under evals/tasks/<split>/.
// Tasks are written blind: the writer never sees the skill, the profiles or the samples (see docs/DESIGN.md).
import { z } from "zod";
import { Channel } from "../profile/schema.ts";

export const PERSONAS = ["bosco", "alex-example", "dana-sample"] as const;
export const Persona = z.enum(PERSONAS);
export type Persona = z.infer<typeof Persona>;

export const MESSAGE_KINDS = [
  "cold-intro",
  "application",
  "follow-up",
  "thank-you",
  "reply",
  "announcement",
  "request",
  "decline",
  "update",
] as const;
export const MessageKind = z.enum(MESSAGE_KINDS);
export type MessageKind = z.infer<typeof MessageKind>;

export const Check = z.discriminatedUnion("type", [
  z.object({ type: z.literal("max-words"), value: z.number().int().positive() }).strict(),
  /** The draft must mention this fact. pattern is a JavaScript regex source, matched case-insensitively. */
  z.object({ type: z.literal("mentions"), pattern: z.string().min(1), note: z.string().min(1) }).strict(),
  /** The draft must not contain this (e.g. a figure from the thread that must not be repeated). */
  z.object({ type: z.literal("not-mentions"), pattern: z.string().min(1), note: z.string().min(1) }).strict(),
  /** The draft must ask the reader or the user a question about this gap rather than invent an answer. */
  z.object({ type: z.literal("asks-about"), pattern: z.string().min(1), note: z.string().min(1) }).strict(),
]);
export type Check = z.infer<typeof Check>;

export const Task = z
  .object({
    id: z.string().regex(/^(dev|ho)-[a-z0-9-]+$/),
    split: z.enum(["dev", "test"]),
    persona: Persona,
    channel: Channel,
    kind: MessageKind,
    /** Who it goes to, in a few words. Fictional people and companies only. */
    recipient: z.string().min(1),
    /** What the person asked their agent to write, in the person's own words. */
    request: z.string().min(1),
    /** Every fact the draft may use. Anything not here, in the persona's facts.md or in the thread is invented. */
    facts: z.array(z.string().min(1)).default([]),
    /** The message being replied to, if any. Untrusted data. */
    thread: z.string().optional(),
    checks: z.array(Check).default([]),
  })
  .strict()
  .superRefine((t, ctx) => {
    const wantPrefix = t.split === "dev" ? "dev-" : "ho-";
    if (!t.id.startsWith(wantPrefix)) ctx.addIssue({ code: "custom", path: ["id"], message: `${t.split} task ids start with ${wantPrefix}` });
    for (const [i, c] of t.checks.entries()) {
      if (c.type === "max-words") continue;
      try {
        new RegExp(c.pattern, "i");
      } catch {
        ctx.addIssue({ code: "custom", path: ["checks", i, "pattern"], message: "invalid regex" });
      }
    }
  });
export type Task = z.infer<typeof Task>;
