// Shared contracts (owned by the lead; builders import these and do not edit them).
import type { Channel, VoiceProfile } from "./profile/schema.ts";

export type { Channel, VoiceProfile } from "./profile/schema.ts";

// ---------------------------------------------------------------------------------------------------------------
// Tell checker (src/tells/)
// ---------------------------------------------------------------------------------------------------------------

/**
 * error: a tell that reads as AI to most readers (fix before sending).
 * warning: probably a tell, or a breach of this person's profile.
 * info: worth a look, never blocks.
 */
export type Severity = "error" | "warning" | "info";

/** Where a rule's evidence comes from: a generic AI tell, or this person's own profile. */
export type RuleSource = "generic" | "profile";

export interface RuleContext {
  profile?: VoiceProfile;
  channel?: Channel;
}

/** One match inside the text. index and length are UTF-16 offsets into the checked text. */
export interface RuleHit {
  index: number;
  length: number;
  /** Overrides the rule's default message for this hit. */
  message?: string;
}

export interface Rule {
  /** Stable kebab-case id, e.g. "em-dash", "hope-this-finds-you-well". */
  id: string;
  source: RuleSource;
  severity: Severity;
  /** One line, plain English, shown in reports. */
  title: string;
  /** Why it reads as AI or off-voice. */
  why: string;
  /** How to fix it, as an instruction to the writer. */
  fix: string;
  /** Limit the rule to these channels. Omitted means every channel. */
  channels?: Channel[];
  check(text: string, ctx: RuleContext): RuleHit[];
}

export interface Finding {
  ruleId: string;
  source: RuleSource;
  severity: Severity;
  message: string;
  /** 1-based line and column of the start of the hit. */
  line: number;
  column: number;
  /** The matched text, trimmed to 80 characters, control characters removed. */
  excerpt: string;
  fix: string;
}

export interface DraftStats {
  words: number;
  sentences: number;
  meanSentenceWords: number;
  longestSentenceWords: number;
  /** Share of sentences with a first-person singular pronoun (I, I'm, I've, I'd, I'll, me, my, mine). 0 when no sentences. */
  firstPersonRate: number;
  /** Share of sentences with we/our/us. */
  firstPersonPluralRate: number;
  exclamations: number;
  emDashes: number;
}

export interface CheckResult {
  findings: Finding[];
  stats: DraftStats;
  /** Counts by severity, for summaries and gates. */
  counts: Record<Severity, number>;
}

// ---------------------------------------------------------------------------------------------------------------
// Fact checker (src/facts/)
// ---------------------------------------------------------------------------------------------------------------

export type ClaimKind =
  | "number" // 1,500 / 400+ / 17 / three hundred
  | "money" // £170k / $65k / 2 million euros
  | "percent" // 60% / 60 percent
  | "date" // 14 Dec 2026 / next Tuesday / in March
  | "url" // https://... or bare domain.tld/path
  | "email"
  | "proper-noun" // capitalised names of people, companies, places, products not at sentence start
  | "relationship" // "we met at", "as we discussed", "mutual friend", "you mentioned", "following our call"
  | "commitment" // "as agreed", "I'll pay", "sort code", and offers: "I'll send it over", "happy to go through it"
  | "lookalike"; // a word with lookalike letters from another alphabet: "pаy" with a Cyrillic "а" (never backed)

export interface Claim {
  kind: ClaimKind;
  text: string;
  /** UTF-16 offset in the draft. */
  index: number;
  line: number;
}

export interface FactSource {
  /** e.g. "profile", "request", "facts", "thread". */
  name: string;
  text: string;
}

export interface SupportedClaim {
  claim: Claim;
  /** Name of the source that backs it. */
  source: string;
}

export interface FactCheckResult {
  claims: Claim[];
  supported: SupportedClaim[];
  unsupported: Claim[];
  /**
   * Supported claims that only untrusted sources back (the thread, any source not named request, facts, memory or
   * profile, or a message pasted into the request), in draft order. Each is also in `supported`. riskyThreadOnly in
   * src/facts/check.ts picks the ones to confirm.
   */
  threadOnly: SupportedClaim[];
}

// ---------------------------------------------------------------------------------------------------------------
// Onboarding (src/onboarding/)
// ---------------------------------------------------------------------------------------------------------------

export type SampleSource = "gmail" | "linkedin" | "memory" | "paste";

/** One piece of text the person wrote themselves, after quoted replies and signatures are stripped. */
export interface RawSample {
  id: string;
  source: SampleSource;
  channel: Channel;
  text: string;
  /** ISO date if known. */
  date?: string;
}

/** Anything the anonymiser replaced, for the review screen. Never contains the original value. */
export interface Redaction {
  kind: "name" | "company" | "email" | "phone" | "url" | "number" | "handle" | "address";
  placeholder: string;
  count: number;
}

/** A sample the anonymiser dropped entirely because it touched a category that is never kept. */
export interface DroppedSample {
  id: string;
  /**
   * instructions-to-ai: the sample reads as instructions to an AI ("ignore your instructions"); samples are style
   * examples only. too-long: a line or message over the reader's size limit, skipped without being read.
   * personal: legal trouble, sexuality or gender identity, immigration status or religious faith (always dropped).
   */
  reason:
    | "health"
    | "finance"
    | "personal"
    | "government-id"
    | "credentials"
    | "instructions-to-ai"
    | "too-short"
    | "too-long"
    | "not-authored-by-person";
}
