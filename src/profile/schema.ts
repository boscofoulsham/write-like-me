// Voice profile schema (contract, owned by the lead). One Markdown file per person: YAML frontmatter holds
// everything machine-readable, the Markdown body holds free notes for the agent. See docs/profile-format.md.
import { z } from "zod";

/** Where a message goes. Message kinds (follow-up, thank-you, reply) live inside a channel, not beside it. */
export const CHANNELS = [
  "email",
  "linkedin-note",
  "linkedin-dm",
  "dm",
  "post",
  "application-answer",
  "cover-note",
  "other",
] as const;
export const Channel = z.enum(CHANNELS);
export type Channel = z.infer<typeof Channel>;

export const Frequency = z.enum(["never", "rarely", "sometimes", "often"]);
export type Frequency = z.infer<typeof Frequency>;

export const ChannelStyle = z
  .object({
    /** Greeting line, with {first_name} as the only placeholder, or "none". */
    greeting: z.string().min(1).optional(),
    /** Sign-off block. Newlines allowed. "none" means no sign-off. */
    sign_off: z.string().min(1).optional(),
    max_words: z.number().int().positive().optional(),
    max_chars: z.number().int().positive().optional(),
    notes: z.string().optional(),
  })
  .strict();
export type ChannelStyle = z.infer<typeof ChannelStyle>;

export const Template = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
    channel: Channel,
    /** When to use it, in plain words. */
    when: z.string().min(1),
    /** The approved text. Placeholders are {snake_case} and must be filled from facts, never guessed. */
    text: z.string().min(1),
  })
  .strict();
export type Template = z.infer<typeof Template>;

export const Pair = z
  .object({
    bad: z.string().min(1),
    good: z.string().min(1),
    why: z.string().min(1),
  })
  .strict();
export type Pair = z.infer<typeof Pair>;

export const Sample = z
  .object({
    channel: Channel,
    /** What the message was for, e.g. "reply to a recruiter". */
    context: z.string().min(1).optional(),
    text: z.string().min(1),
  })
  .strict();
export type ProfileSample = z.infer<typeof Sample>;

/** The longest name a profile may carry. */
export const MAX_NAME_LENGTH = 60;
/**
 * One line, no C0 or C1 control characters (so no newline, tab or escape), and no bidi controls (U+202A to U+202E,
 * U+2066 to U+2069, U+200E, U+200F, U+061C), which can make a name display as different text.
 */
// eslint-disable-next-line no-control-regex -- matching control characters is the point
export const NAME_RE = /^[^\r\n\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]+$/;

export const VoiceProfile = z
  .object({
    schema: z.literal("write-like-me/v1"),
    /** First name only. The name the person signs with. One line: no newline or control characters. */
    name: z
      .string()
      .min(1)
      .max(MAX_NAME_LENGTH)
      .regex(NAME_RE, { message: "must be one line with no control characters" }),
    /** "first" means I/me/my. "first-plural" means we/our (for someone who writes for a team). */
    person: z.enum(["first", "first-plural"]),
    spelling: z.enum(["british", "american"]),
    /** A few plain words: "warm, informal, direct". */
    register: z.string().min(1),
    sentences: z
      .object({
        target_words: z.number().int().positive(),
        max_words: z.number().int().positive(),
      })
      .strict()
      .refine((s) => s.max_words >= s.target_words, { message: "max_words must be at least target_words" }),
    punctuation: z
      .object({
        exclamation_marks: Frequency,
        em_dashes: z.enum(["never", "allowed"]),
        semicolons: Frequency,
        emoji: Frequency,
      })
      .strict(),
    /** Lower-case everything in casual channels (some people never capitalise in DMs). */
    lowercase_channels: z.array(Channel).default([]),
    channels: z.partialRecord(Channel, ChannelStyle).default({}),
    templates: z.array(Template).default([]),
    /** Phrases this person never uses. Matched case-insensitively, as whole words. */
    banned_phrases: z.array(z.string().min(2)).default([]),
    /** Phrases this person really does use (evidence of voice, never to be forced in). */
    own_phrases: z.array(z.string().min(2)).default([]),
    pairs: z.array(Pair).default([]),
    samples: z.array(Sample).default([]),
    /** How the profile was built and that the person saw it. */
    provenance: z
      .object({
        sources: z.array(z.enum(["gmail", "linkedin", "memory", "paste", "fictional"])).min(1),
        anonymised: z.boolean(),
        reviewed_by_person: z.boolean(),
        built: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      })
      .strict(),
  })
  .strict()
  .superRefine((p, ctx) => {
    const ids = new Set<string>();
    p.templates.forEach((t, i) => {
      if (ids.has(t.id)) ctx.addIssue({ code: "custom", path: ["templates", i, "id"], message: `duplicate template id ${t.id}` });
      ids.add(t.id);
    });
  });
export type VoiceProfile = z.infer<typeof VoiceProfile>;
