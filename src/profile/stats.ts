import type { RawSample } from "../types.ts";
import type { Channel, ChannelStyle, Frequency } from "./schema.ts";
import { CHANNELS } from "./schema.ts";
import { detectGreeting, detectSignOff } from "./lines.ts";
import { countSpelling } from "../text/spelling.ts";
import {
  STOPWORDS,
  countWords,
  endsWithSentencePunctuation,
  hasEmoji,
  isListItem,
  isNameLine,
  isSignatureLine,
  isTableRow,
  splitSentences,
  unwrapLines,
} from "./text.ts";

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

/** Used when there are too few prose sentences to measure. */
const DEFAULT_TARGET_WORDS = 12;
const DEFAULT_MAX_WORDS = 20;
/** Sentence length is only measured from at least this many prose sentences. */
export const MIN_PROSE_SENTENCES = 5;
/** A sentence shorter than this with no full stop, ! or ? is a label ("Lead time"), not prose. */
const MIN_LABEL_WORDS = 4;
const MIN_SPELLING_HITS = 3;
const MIN_LOWERCASE_SAMPLES = 3;
const LOWERCASE_SHARE = 0.8;
const MAX_OWN_PHRASES = 15;

function frequency(withMark: number, total: number): Frequency {
  if (withMark === 0 || total === 0) return "never";
  const share = withMark / total;
  if (share < 0.15) return "rarely";
  if (share < 0.5) return "sometimes";
  return "often";
}

const EM_DASH = /\u2014| \u2013 /;
const SEMICOLON = /;(?!-?[)(DP](?:\s|$))/;
const FIRST_PERSON = /(?<![\p{L}\p{N}'\u2019])(?:i|me|my|mine|myself)(?![\p{L}\p{N}])/iu;

function median(sorted: number[]): number {
  const n = sorted.length;
  const mid = n >> 1;
  return n % 2 === 1 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

function percentile(sorted: number[], p: number): number {
  return sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)] ?? 0;
}

/** The sample text without its greeting line and sign-off block. */
function bodyOf(text: string): string {
  let lines = text.replace(/\r\n?/g, "\n").split("\n");
  const firstIdx = lines.findIndex((l) => l.trim() !== "");
  if (firstIdx >= 0 && detectGreeting(lines[firstIdx] ?? "") !== undefined) lines = lines.slice(firstIdx + 1);
  const sign = detectSignOff(lines.join("\n"));
  if (sign) {
    let removed = 0;
    while (removed < sign.lines && lines.length > 0) {
      if ((lines[lines.length - 1] ?? "").trim() !== "") removed++;
      lines = lines.slice(0, -1);
    }
  }
  return lines.join("\n");
}

/** A greeting, a sign-off phrase or a lone name: never prose. */
function isGreetingOrSignOff(line: string): boolean {
  if (detectGreeting(line) !== undefined) return true;
  // detectSignOff never treats a whole message as a sign-off, so give it a line before.
  return detectSignOff(`x\n${line}`) !== undefined;
}

/**
 * The sentences of a sample that are prose: list items, table rows, greetings, sign-offs, signature lines and short
 * labels with no sentence punctuation are left out, and hard-wrapped lines are joined first.
 */
export function proseSentences(text: string): string[] {
  const out: string[] = [];
  for (const line of unwrapLines(bodyOf(text).split("\n"))) {
    if (line === "" || isListItem(line) || isTableRow(line) || isSignatureLine(line) || isGreetingOrSignOff(line)) continue;
    if (isNameLine(line) && !endsWithSentencePunctuation(line)) continue;
    for (const sentence of splitSentences(line)) {
      const words = countWords(sentence);
      if (words === 0) continue;
      if (words < MIN_LABEL_WORDS && !endsWithSentencePunctuation(sentence)) continue;
      out.push(sentence);
    }
  }
  return out;
}

function startsWithCapital(sentence: string): boolean | undefined {
  const m = /[\p{L}\p{N}]/u.exec(sentence);
  if (!m) return undefined;
  const ch = m[0];
  if (ch.toLowerCase() === ch.toUpperCase()) return false;
  return ch === ch.toUpperCase();
}

/** True for a sample with no capital letter at any sentence start, undefined when it has nothing to judge. */
function isLowercaseSample(text: string): boolean | undefined {
  const caps = splitSentences(text).map(startsWithCapital).filter((v) => v !== undefined);
  if (caps.length === 0) return undefined;
  return caps.every((c) => !c);
}

function mostCommon(values: string[], minCount: number): string | undefined {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0];
  return best && best[1] >= minCount ? best[0] : undefined;
}

function phraseCandidates(text: string): Set<string> {
  const cleaned = text
    .toLowerCase()
    .replace(/https?:\/\/\S+|www\.\S+/g, " ")
    // The lookbehind starts a match only at the start of an address, so a long run of word characters with no "@"
    // is scanned once, not once per character (which was quadratic).
    .replace(/(?<![\w.+-])[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, " ")
    .replace(/\{[a-z_]+\}/g, " ");
  const out = new Set<string>();
  for (const segment of cleaned.split(/[^\p{L}\p{N}'\u2019\s-]+|\n+|-{2,}/u)) {
    const words = segment
      .split(/\s+/)
      .map((w) => w.replace(/^[-'\u2019]+|[-'\u2019]+$/g, "").replace(/\u2019/g, "'"))
      .filter((w) => w !== "");
    for (let i = 0; i < words.length; i++) {
      for (let n = 2; n <= 5 && i + n <= words.length; n++) {
        const gram = words.slice(i, i + n);
        if (gram.every((w) => STOPWORDS.has(w))) continue;
        out.add(gram.join(" "));
      }
    }
  }
  return out;
}

function ownPhrases(bodies: string[]): string[] {
  const counts = new Map<string, number>();
  for (const body of bodies) for (const gram of phraseCandidates(body)) counts.set(gram, (counts.get(gram) ?? 0) + 1);
  const frequent = [...counts.entries()].filter(([, c]) => c >= 3);
  // Drop a phrase that sits inside a longer one used in exactly as many samples.
  const kept = frequent.filter(([phrase, c]) =>
    !frequent.some(([other, oc]) => oc === c && other !== phrase && other.length > phrase.length && ` ${other} `.includes(` ${phrase} `)),
  );
  kept.sort((a, b) => b[1] - a[1] || b[0].split(" ").length - a[0].split(" ").length || (a[0] < b[0] ? -1 : 1));
  return kept.slice(0, MAX_OWN_PHRASES).map(([p]) => p);
}

export function styleStats(samples: RawSample[]): StyleStats {
  const total = samples.length;
  const wordCounts: number[] = [];
  let sentenceTotal = 0;
  let firstPerson = 0;
  const bodies: string[] = [];
  let excl = 0;
  let semi = 0;
  let emoji = 0;
  let dash = false;
  let british = 0;
  let american = 0;
  const lowerByChannel = new Map<Channel, { lower: number; judged: number }>();
  const greetings = new Map<Channel, string[]>();
  const signOffs = new Map<Channel, string[]>();

  for (const s of samples) {
    if (s.text.includes("!")) excl++;
    if (SEMICOLON.test(s.text)) semi++;
    if (hasEmoji(s.text)) emoji++;
    if (EM_DASH.test(s.text)) dash = true;
    const sp = countSpelling(s.text);
    british += sp.british;
    american += sp.american;

    const lowercase = isLowercaseSample(s.text);
    if (lowercase !== undefined) {
      const entry = lowerByChannel.get(s.channel) ?? { lower: 0, judged: 0 };
      entry.judged++;
      if (lowercase) entry.lower++;
      lowerByChannel.set(s.channel, entry);
    }

    const firstLine = s.text.replace(/\r\n?/g, "\n").split("\n").find((l) => l.trim() !== "");
    const greeting = firstLine === undefined ? undefined : detectGreeting(firstLine);
    if (greeting !== undefined) greetings.set(s.channel, [...(greetings.get(s.channel) ?? []), greeting]);
    const sign = detectSignOff(s.text);
    if (sign) signOffs.set(s.channel, [...(signOffs.get(s.channel) ?? []), sign.text]);

    bodies.push(bodyOf(s.text));
    for (const sentence of proseSentences(s.text)) {
      wordCounts.push(countWords(sentence));
      sentenceTotal++;
      if (FIRST_PERSON.test(sentence)) firstPerson++;
    }
  }

  wordCounts.sort((a, b) => a - b);
  const measured = wordCounts.length >= MIN_PROSE_SENTENCES;
  const target = measured ? Math.max(1, Math.round(median(wordCounts))) : DEFAULT_TARGET_WORDS;
  const max = measured ? Math.max(target, percentile(wordCounts, 0.9)) : DEFAULT_MAX_WORDS;

  const lowercase_channels = CHANNELS.filter((c) => {
    const e = lowerByChannel.get(c);
    return e !== undefined && e.judged >= MIN_LOWERCASE_SAMPLES && e.lower / e.judged >= LOWERCASE_SHARE;
  });

  const channels: Partial<Record<Channel, ChannelStyle>> = {};
  for (const c of CHANNELS) {
    const greeting = mostCommon(greetings.get(c) ?? [], 2);
    const sign_off = mostCommon(signOffs.get(c) ?? [], 2);
    if (greeting !== undefined || sign_off !== undefined) {
      channels[c] = { ...(greeting !== undefined ? { greeting } : {}), ...(sign_off !== undefined ? { sign_off } : {}) };
    }
  }

  const spelling =
    british + american < MIN_SPELLING_HITS || british === american ? "unknown" : british > american ? "british" : "american";

  return {
    sampleCount: total,
    sentences: { target_words: target, max_words: max },
    punctuation: {
      exclamation_marks: frequency(excl, total),
      em_dashes: dash ? "allowed" : "never",
      semicolons: frequency(semi, total),
      emoji: frequency(emoji, total),
    },
    spelling,
    lowercase_channels,
    channels,
    own_phrases: ownPhrases(bodies),
    firstPersonRate: sentenceTotal === 0 ? 0 : Math.round((firstPerson / sentenceTotal) * 1000) / 1000,
  };
}
