// STUB (owned by the profile builder). Signature is a contract.
import type { RawSample } from "../types.ts";
import type { Channel, ChannelStyle, Frequency } from "./schema.ts";

/** Style measured from samples, used to propose profile fields. Every field is evidence, not a guess. */
export interface StyleStats {
  sampleCount: number;
  sentences: { target_words: number; max_words: number };
  punctuation: { exclamation_marks: Frequency; em_dashes: "never" | "allowed"; semicolons: Frequency; emoji: Frequency };
  spelling: "british" | "american" | "unknown";
  lowercase_channels: Channel[];
  /** Most common greeting and sign-off per channel, only when seen in at least two samples. */
  channels: Partial<Record<Channel, ChannelStyle>>;
  /** Phrases of 2 to 5 words used in at least three different samples. */
  own_phrases: string[];
  firstPersonRate: number;
}

export function styleStats(_samples: RawSample[]): StyleStats {
  throw new Error("not implemented");
}
