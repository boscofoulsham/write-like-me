// Offers and promises: wording in a draft that commits the writer to do something later ("I'll send the salary
// range over in a follow-up", "Happy to go through it on the call", "I owe you a coffee", "I will include that in
// the summary"). An agent adds these to sound helpful, and each one is a promise the person never made, so they are
// claims of kind "commitment" like the payment phrases in commitment.ts.
//
// Rule, documented because it is a heuristic:
// - A draft offer is a first-person trigger followed, within a few filler words ("also", "just", "make sure to",
//   "be ...ing"), by an action verb from the list below. Triggers: "I'll", "I will", "I shall", "I'm going to", and
//   the same with "we"; "I can" / "I could" (only for verbs that offer something, not ones that state an ability,
//   so "I can write Python" is not an offer); "(I'm / I'd be / I'll be) happy / glad / delighted / willing to";
//   "I'd love / like to" (deliverables only: send, introduce, invite, walk through, bring, buy); "let me"; "I owe
//   you"; "I promise / commit / undertake to". A negation ("I'll never", "I will not") or a subordinate "can" ("so we
//   can send", "if I can help") is not an offer.
// - A send in progress is an offer too: "I'm (just) sending / attaching / sharing / forwarding / resending" (also
//   "we're", "I am"), and the same -ing verb at the start of a sentence when "over" or "now" follows in it ("Sending
//   the signed contract over now", not "Sending this from my phone"). "Sending love", "sending best wishes" and
//   "sharing a flat" are not ("love", "wishes", "flat", "office" ... end it).
// - Verbs are grouped by meaning: send / share / forward / email / pass on / get ... over to are one group,
//   introduce / put you in touch another, and so on. Each offer also has an object: the first 1 to 4 content words after the verb ("I'll
//   send you the signed contract" has the object "signed contract"), skipping "you", "over", articles, possessives,
//   prepositions and time words ("tomorrow", "next week"), and stopping at a new clause ("when", "once", "if", "I").
//   A pronoun ("it", "that", "them", "anything") or nothing at all is an unnamed object.
// - Generic sign-offs are never offers: "let me know if you have any questions", "happy to help", "look forward to
//   hearing from you", "speak soon", "I'll keep you posted", "I'll let you know", "talk to you soon", "see you
//   there". "help", "keep", "know", "talk", "speak", "chat", "meet" and "see" are not in the verb list.
// - A draft offer is supported only by a trusted source (the request, the user's facts or memory; never the
//   profile or the thread) that holds an offer of the same group ("say I'll send", "tell her I'll share it", "I'll
//   send", "offer to send", "mention I can share", "promised to send", "I'd send") whose object fits: an unnamed
//   object in the draft ("I'll send it over") fits any object of that group, but a named one ("I'll send the cap
//   table") needs a source object with a word in common (plurals and possessives folded: "deck" and "decks'"). So
//   "Say I'll send the deck" backs "I'll send the deck over" and "I'll send it", never "I'll send the contract".
//   Third-person sentences ("Alex will send") do not count. Every offer in a draft is its own claim, even two of
//   the same group.
// - Known limits: an offer written without a trigger ("Do you want me to send it?", "Can I send you my CV?", "it
//   would mean a lot if I could send you an update", "Will do!", "On it.", "Leave it with me", "The deck is on its
//   way", "You'll have it by Friday", "Here's the contract") is not found, and a verb outside the list ("I'll make
//   dinner") is not an offer. Progressive forms are read for send verbs only: "I'm booking the room" or "I'm
//   checking with Sam" is missed, and so is "I'm emailing to ask" (left out on purpose: it is usually the message
//   itself). "Sending ..." needs "over" or "now" in its sentence, so "Sending the contract tomorrow." is missed, and
//   "get ... to you" without "over" or "across" ("I'll get it to you Friday") is missed. Past and present approvals
//   ("I've signed", "go ahead", "Deal.") are payment and agreement phrases in commitment.ts, not offers. Each listed part of an object needs its own backing, so "I'll send the deck and the contract" is
//   not backed by "say I'll send the deck", but within one part one word in common is enough ("the signed contract"
//   is backed by "send the contract").
//
// Every regex starts on a fixed word and uses bounded quantifiers only, and the words after a trigger are read from
// a short slice, so finding offers is linear in the length of the text.

import { singular } from "./normalise.ts";

export interface OfferMatch {
  /** The verb group, e.g. "send", "intro", "walk-through". */
  key: string;
  /**
   * Up to 8 content words after the verb, lowercase, singular, possessives dropped; empty for "it" or nothing. A
   * list joined by "and", "or" or "plus" ("the deck and the cap table") keeps its parts apart with OBJECT_PART.
   */
  object: string[];
  start: number;
  end: number;
}

/** What an offer promises: its verb group and object (see OfferMatch). */
export type OfferObject = Pick<OfferMatch, "key" | "object">;

type Trigger = "will" | "bare-will" | "can" | "happy" | "love" | "let-me" | "owe" | "would" | "offer-to" | "progressive" | "sending";

// ---------------------------------------------------------------------------------------------------------------
// Verbs
// ---------------------------------------------------------------------------------------------------------------

interface Verb {
  key: string;
  /** Reads as an ability or a statement after "can"/"could" or "I'd love to" ("I can write", "I'd like to ask"). */
  ability?: boolean;
}

/** Verbs that are an offer on their own, base form to group. */
const SIMPLE: ReadonlyMap<string, Verb> = new Map<string, Verb>([
  ...["send", "share", "forward", "email", "mail", "attach", "upload", "resend"].map((v): [string, Verb] => [v, { key: "send" }]),
  ...["introduce", "intro"].map((v): [string, Verb] => [v, { key: "intro" }]),
  ...["call", "ring", "phone", "text", "message", "ping", "dm", "contact"].map((v): [string, Verb] => [v, { key: "call" }]),
  ...["reply", "respond"].map((v): [string, Verb] => [v, { key: "follow-up" }]),
  ...["book", "schedule", "arrange", "organise", "organize", "host", "reserve"].map((v): [string, Verb] => [v, { key: "arrange" }]),
  ...["check", "confirm", "investigate", "verify", "chase"].map((v): [string, Verb] => [v, { key: "check" }]),
  ["ask", { key: "check", ability: true }],
  ...["explain", "demo", "present", "show"].map((v): [string, Verb] => [v, { key: "walk-through", ability: true }]),
  ["review", { key: "review" }],
  ["read", { key: "review", ability: true }],
  ...["include", "add"].map((v): [string, Verb] => [v, { key: "include" }]),
  ...["tell", "mention", "flag", "raise"].map((v): [string, Verb] => [v, { key: "tell", ability: true }]),
  ...["write", "draft", "prepare", "compile", "update"].map((v): [string, Verb] => [v, { key: "write", ability: true }]),
  ...["buy", "treat", "owe"].map((v): [string, Verb] => [v, { key: "buy" }]),
  ...["bring", "cook", "bake"].map((v): [string, Verb] => [v, { key: "bring" }]),
  ["cover", { key: "cover", ability: true }],
  ...["give", "donate", "lend"].map((v): [string, Verb] => [v, { key: "give", ability: true }]),
  ...["invite", "cc"].map((v): [string, Verb] => [v, { key: "invite" }]),
  ...["attend", "join"].map((v): [string, Verb] => [v, { key: "attend" }]),
  ...["fix", "handle", "resolve"].map((v): [string, Verb] => [v, { key: "fix", ability: true }]),
  ...["publish", "post", "record", "film"].map((v): [string, Verb] => [v, { key: "publish", ability: true }]),
  ["ensure", { key: "ensure" }],
]);

/**
 * Groups that "I'd love to" / "I'd like to" may offer: a deliverable, not "I'd like to ask" or "I'd love to bring
 * that drive to the role". "share" is left out too: "I'd like to share an update" is usually the update itself.
 */
const LOVE_KEYS: ReadonlySet<string> = new Set(["send", "intro", "invite", "walk-through", "buy"]);

/** Filler words allowed between a trigger and the verb. */
const FILLERS: ReadonlySet<string> = new Set([
  "also", "just", "then", "now", "definitely", "happily", "gladly", "quickly", "soon", "first", "probably",
  "certainly", "absolutely", "personally", "simply", "still", "really", "very", "more", "than", "def", "always",
  "too", "of", "course", "both", "all", "maybe", "perhaps", "hopefully", "separately", "properly",
]);

/** -ing forms for "I'll be sending": the base form with a final silent e dropped, or a final consonant doubled. */
function ingToBase(word: string): string[] {
  if (!word.endsWith("ing") || word.length < 5) return [];
  const stem = word.slice(0, -3);
  const out = [stem, `${stem}e`];
  if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) out.push(stem.slice(0, -1));
  return out;
}

interface Word {
  w: string;
  s: number;
  e: number;
}

/** True when words[i..i+n) contains `w` within `n` words. */
function within(words: Word[], i: number, n: number, ...ws: string[]): number {
  for (let k = i; k < Math.min(words.length, i + n); k++) if (ws.includes((words[k] as Word).w)) return k;
  return -1;
}

/**
 * The verb group at words[i], with the index of the last word it used, or null. Phrasal verbs need their particle
 * ("get back", "put you in touch", "go through", "make it work").
 */
function verbAt(words: Word[], i: number, trigger: Trigger, lenient: boolean): VerbHit | null {
  const hit = verbPhrase(words, i, trigger, lenient);
  if (!hit) return null;
  return { ...hit, head: i, used: hit.used ?? range(i, hit.last) };
}

interface VerbHit {
  key: string;
  /** The index of the last word of the verb phrase. */
  last: number;
  /** The index of the verb itself. */
  head: number;
  /** Indices of the words that belong to the verb phrase ("put", "in", "touch"), not to its object. */
  used: number[];
}

function range(from: number, to: number): number[] {
  const out: number[] = [];
  for (let k = from; k <= to; k++) out.push(k);
  return out;
}

/** The verb group at words[i] and the last word it used, plus the phrase's words when they are not one run. */
function verbPhrase(
  words: Word[],
  i: number,
  trigger: Trigger,
  lenient: boolean,
): { key: string; last: number; used?: number[] } | null {
  const word = words[i]?.w;
  if (word === undefined) return null;
  const next = words[i + 1]?.w;
  const after = words[i + 2]?.w;
  switch (word) {
    case "pass": {
      // "I'll pass it on", "pass along your note", "pass on the message": not "we'll pass on the demo" (a no).
      if (next === "along" || next === "over") return { key: "send", last: i + 1 };
      if (next === "on") {
        const third = words[i + 3]?.w;
        const passed = (after !== undefined && PASS_ON_OBJECTS.has(after)) || (after === "the" && third !== undefined && PASS_ON_NOUNS.has(third));
        return passed ? { key: "send", last: i + 1 } : null;
      }
      const k = within(words, i + 2, 2, "on", "along", "over");
      return k >= 0 ? { key: "send", last: k, used: [i, k] } : null;
    }
    case "drop": {
      const line = within(words, i + 1, 3, "line", "note", "message", "email", "text");
      if (line >= 0) return { key: "call", last: i, used: [i, line] };
      const k = within(words, i + 1, 3, "over", "off", "round");
      return k >= 0 ? { key: "send", last: i, used: [i, k] } : null;
    }
    case "put": {
      const k = within(words, i + 1, 3, "in");
      if (k >= 0 && words[k + 1]?.w === "touch") return { key: "intro", last: i, used: [i, k, k + 1] };
      const t = within(words, i + 1, 3, "together");
      return t >= 0 ? { key: "write", last: i, used: [i, t] } : null;
    }
    case "connect":
      return next === "you" ? { key: "intro", last: i + 1 } : null;
    case "get": {
      // "I'll get the documents over to you", "get it across to Sam": an object between, then "over/across to".
      const k = within(words, i + 2, 5, "over", "across", "round");
      if (k >= 0 && words[k + 1]?.w === "to") return { key: "send", last: i, used: [i, k] };
    }
    // falls through
    case "come":
    case "circle":
      // "I'll get back to you", "circle back with": not "I'll be coming back on Friday" (a return home).
      if (next === "back" && (word === "circle" || after === "to" || after === "with")) return { key: "follow-up", last: i + 1 };
      if (word === "get" && next === "in" && after === "touch") return { key: "call", last: i + 2 };
      if (word === "come" && (next === "along" || next === "over" || next === "round" || next === "by")) return { key: "attend", last: i + 1 };
      return null;
    case "follow":
      return next === "up" ? { key: "follow-up", last: i + 1 } : null;
    case "reach":
      return next === "out" ? { key: "call", last: i + 1 } : null;
    case "set":
      return next === "up" ? { key: "arrange", last: i + 1 } : null;
    case "sort": {
      const k = within(words, i + 1, 3, "out");
      return k >= 0 ? { key: "fix", last: i, used: [i, k] } : null;
    }
    case "look":
      if (next === "into") return { key: "check", last: i + 1 };
      return next === "at" || next === "over" ? { key: "review", last: i + 1 } : null;
    case "take":
      if (next === "a" && after === "look") return { key: "review", last: i + 2 };
      return next === "care" && after === "of" ? { key: "fix", last: i + 2 } : null;
    case "have":
      return next === "a" && after === "look" ? { key: "review", last: i + 2 } : null;
    case "find":
      return next === "out" ? { key: "check", last: i + 1 } : null;
    case "go":
      return next === "through" || next === "over" ? { key: "walk-through", last: i + 1 } : null;
    case "walk":
    case "talk":
    case "run": {
      const k = within(words, i + 1, 3, "through");
      return k >= 0 ? { key: "walk-through", last: k, used: [i, k] } : null;
    }
    case "loop": {
      const k = within(words, i + 1, 3, "in");
      return k >= 0 ? { key: "invite", last: k, used: [i, k] } : null;
    }
    case "pick":
      // "I'll pick it up", "pick you up": not "happy to pick up whatever needs doing".
      return next !== undefined && PRONOUN_OBJECTS.has(next) && after === "up" ? { key: "bring", last: i + 2, used: [i, i + 2] } : null;
    case "deal":
      return next === "with" ? { key: "fix", last: i + 1 } : null;
    case "make": {
      if (next === "sure") return { key: "ensure", last: i + 1 };
      if (next === "time") return { key: "fit", last: i + 1 };
      const k = within(words, i + 1, 4, "work", "fit", "happen");
      return k >= 0 ? { key: "fit", last: k, used: [i, k] } : null;
    }
    case "fit":
      return next === "around" || next === "in" || next === "you" ? { key: "fit", last: i + 1 } : null;
    case "be":
      if (next === "there") return { key: "attend", last: i + 1 };
      return next === "in" && after === "touch" ? { key: "call", last: i + 2 } : null;
  }
  const verb = SIMPLE.get(word);
  if (!verb) return null;
  if (!lenient) {
    if (verb.ability && (trigger === "can" || trigger === "love")) return null;
    if (trigger === "love" && (!LOVE_KEYS.has(verb.key) || word === "share")) return null;
    // "I'll update you" and "I'll introduce myself" are sign-offs and greetings, not offers.
    if (word === "update" && next === "you") return null;
    if (word === "introduce" && (next === "myself" || next === "ourselves")) return null;
    // "I can share that we grew", "I will mention that someone opened it": a statement, not an offer. "I'll mention
    // that to Sam" is still one.
    if (SPEECH_VERBS.has(word) && next === "that" && after !== undefined && !AFTER_THAT_OBJECT.has(after)) return null;
    // "I'll tell you why", "I will tell you two slips": telling the reader is the message itself.
    if (word === "tell" && next === "you") return null;
    // "I'll buy you a coffee" is a promise; "I will BUY COB at $35" is a trade.
    if (word === "buy" && (next === undefined || !BUY_OBJECTS.has(next))) return null;
    // "I'll bring the slides" is a promise; "I'd be glad to bring what I learn" or "bring that energy" is not.
    if (word === "bring" && (next === undefined || NOT_BROUGHT.has(next) || (next === "the" && after === "same"))) return null;
  }
  return { key: verb.key, last: i };
}

const SPEECH_VERBS: ReadonlySet<string> = new Set(["share", "add", "mention", "tell", "confirm", "flag", "raise"]);
/** Words after "mention that" that make "that" the object ("mention that to Sam", "add that in"). */
const AFTER_THAT_OBJECT: ReadonlySet<string> = new Set(["to", "with", "in", "into", "on", "at", "too", "as", "when", "once", "later", "over", "along", "across", "for", "by", "tomorrow", "today", "soon", "now", "then"]);
const PASS_ON_OBJECTS: ReadonlySet<string> = new Set(["your", "his", "her", "their", "my", "our", "word", "details", "feedback", "news", "info", "thanks", "regards"]);
const PASS_ON_NOUNS: ReadonlySet<string> = new Set(["message", "details", "note", "email", "info", "information", "cv", "feedback", "word", "news", "contact", "number", "deck", "link"]);
const PRONOUN_OBJECTS: ReadonlySet<string> = new Set(["it", "you", "them", "her", "him", "this", "that", "those", "these"]);
const NOT_BROUGHT: ReadonlySet<string> = new Set(["that", "this", "what", "my", "our", "those", "these", "everything", "all", "real", "energy", "experience", "same", "some"]);
/** Who or what "buy" must be for: a person, or a round or a meal. */
const BUY_OBJECTS: ReadonlySet<string> = new Set(["you", "her", "him", "them", "us", "everyone", "lunch", "dinner", "coffee", "drinks", "breakfast"]);

/** Send verbs that make an offer in the present progressive ("I'm sending", "Sending it over now"), -ing to base. */
const PROGRESSIVE: ReadonlyMap<string, string> = new Map([
  ["sending", "send"], ["attaching", "attach"], ["sharing", "share"], ["forwarding", "forward"],
  ["uploading", "upload"], ["resending", "resend"],
]);

/** What "sending" sends when it is a greeting, not a deliverable: "sending love", "sending best wishes". */
const NOT_SENT: ReadonlySet<string> = new Set([
  "love", "wish", "hug", "thought", "prayer", "regard", "congratulation", "congrat", "vibe", "thank", "kiss", "luck",
  "condolence", "sympathy", "sympathie", "warmest", "best", "cheer", "xx", "xxx",
  // "I'm sharing a flat with two friends": a place or a ride, not a file.
  "flat", "house", "room", "office", "desk", "home", "apartment", "space", "car", "ride", "lift", "taxi", "cab", "bed",
  "table", "kitchen", "bathroom", "studio", "stage", "platform",
]);

/** The send verb at words[i] in -ing form, read as its base form ("sending" as "send"), or null. */
function progressiveAt(words: Word[], i: number, trigger: Trigger, lenient: boolean): VerbHit | null {
  const base = PROGRESSIVE.get(words[i]?.w ?? "");
  if (base === undefined) return null;
  const copy = words.slice();
  copy[i] = { ...(words[i] as Word), w: base };
  const hit = verbAt(copy, i, trigger, lenient);
  if (!hit) return null;
  // "Sending love to you all", "I'm sending my best wishes": a greeting, not something delivered.
  if (objectOf(copy, hit).some((o) => NOT_SENT.has(o))) return null;
  return hit;
}

/** Reads the words after a trigger: fillers, then a verb. */
function readOffer(words: Word[], trigger: Trigger, lenient: boolean): VerbHit | null {
  let i = 0;
  const first = words[0]?.w;
  if (first === "not" || first === "never") return null;
  for (let n = 0; n < 5; n++) {
    const w = words[i]?.w;
    if (w === undefined) return null;
    if (FILLERS.has(w)) {
      i++;
      continue;
    }
    if ((w === "make" || w === "be") && words[i + 1]?.w === "sure" && words[i + 2]?.w === "to") {
      i += 3;
      continue;
    }
    if ((w === "try" || w === "aim" || w === "endeavour" || w === "endeavor") && words[i + 1]?.w === "to") {
      i += 2;
      continue;
    }
    if (w === "try" && words[i + 1]?.w === "and") {
      i += 2;
      continue;
    }
    if (w === "go" && words[i + 1]?.w === "ahead" && words[i + 2]?.w === "and") {
      i += 3;
      continue;
    }
    break;
  }
  const w = words[i]?.w;
  if (w === "not" || w === "never") return null;
  // "I'm sending you my passport scan now", "we're just attaching the contract": a send verb in -ing form only.
  if (trigger === "progressive") return w !== undefined && PROGRESSIVE.has(w) ? progressiveAt(words, i, trigger, lenient) : null;
  const direct = verbAt(words, i, trigger, lenient);
  if (direct) return direct;
  // "I'll be sending it over".
  if (w === "be" && words[i + 1]) {
    const ing = (words[i + 1] as Word).w;
    for (const base of ingToBase(ing)) {
      const copy = words.slice();
      copy[i + 1] = { ...(words[i + 1] as Word), w: base };
      const v = verbAt(copy, i + 1, trigger, lenient);
      if (v) return v;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------------
// Triggers
// ---------------------------------------------------------------------------------------------------------------

const B = String.raw`(?<![\p{L}\p{N}'])`;
const S = String.raw`[ \t]+`;

const TRIGGERS: readonly { re: RegExp; trigger: Trigger }[] = [
  {
    trigger: "will",
    re: new RegExp(String.raw`${B}(?:I|we)(?:'ll|${S}will|${S}shall|'m${S}going${S}to|'re${S}going${S}to|${S}am${S}going${S}to|${S}are${S}going${S}to|${S}(?:promise|commit|undertake)${S}to)(?=[ \t])`, "giu"),
  },
  // "I'm sending you the deck", "we're just attaching it" (a send verb in -ing form only; see readOffer).
  { trigger: "progressive", re: new RegExp(String.raw`${B}(?:I|we)(?:'m|'re|${S}am|${S}are)(?=[ \t])`, "giu") },
  // "Sending the signed contract over now.": at the start of a sentence, with "over" or "now" later in it.
  { trigger: "sending", re: new RegExp(String.raw`${B}(?:sending|attaching|sharing|forwarding|resending)(?=[ \t])`, "giu") },
  // "will send you the range separately" (no subject), "I'm pulling it together and will send it over".
  { trigger: "bare-will", re: new RegExp(String.raw`${B}will(?=[ \t])`, "giu") },
  { trigger: "can", re: new RegExp(String.raw`${B}(?:I|we)${S}(?:can|could)(?=[ \t])`, "giu") },
  {
    trigger: "happy",
    re: new RegExp(
      String.raw`${B}(?:(?:I|we)(?:'m|'re|'d${S}be|'ll${S}be|${S}am|${S}are|${S}would${S}be|${S}will${S}be)${S})?(?:(?:more${S}than|very|really|so|always|also|just|definitely|most)${S})?(?:happy|glad|delighted|willing)${S}to(?=[ \t])`,
      "giu",
    ),
  },
  { trigger: "love", re: new RegExp(String.raw`${B}(?:I|we)(?:'d|${S}would)${S}(?:love|like|be${S}keen)${S}to(?=[ \t])`, "giu") },
  { trigger: "let-me", re: new RegExp(String.raw`${B}let${S}me(?=[ \t])`, "giu") },
  { trigger: "owe", re: new RegExp(String.raw`${B}(?:I|we)${S}owe${S}you(?![\p{L}])`, "giu") },
];

// Extra triggers in a source: "offer to send", "promised to send", "I'd send".
const SOURCE_TRIGGERS: readonly { re: RegExp; trigger: Trigger }[] = [
  { trigger: "offer-to", re: new RegExp(String.raw`${B}(?:offer|promise|agree|commit)(?:s|ed|d|ing)?${S}to(?=[ \t])`, "giu") },
  { trigger: "would", re: new RegExp(String.raw`${B}(?:I|we)(?:'d|${S}would)(?=[ \t])`, "giu") },
];

// Words just before "can"/"could" that make it part of a clause, not an offer ("so we can send", "if I can help").
const SUBORDINATE_BEFORE =
  /(?<![\p{L}])(?:so|that|if|how|what|whether|when|where|until|unless|before|after|which|while|as|because|though|than|once|whatever|wherever|anything|everything|all|best|most|way|sure|hope|wish|think)[ \t,]{1,3}$/iu;
// Words just before "will" that make it a question or a doubt, not a promise ("not sure I'll", "if we will").
const DOUBT_BEFORE = /(?<![\p{L}])(?:if|whether|doubt|wonder|unless|not[ \t]+sure|don't[ \t]+know|whatever)[ \t,]{1,3}$/iu;
// "Not happy to", "never happy to".
const NEGATED_BEFORE = /(?<![\p{L}])(?:not|never|n't)[ \t]{1,3}$/iu;

const WORDS = /[\p{L}][\p{L}']*/gu;

// The start of a sentence or a line, for "Sending it over now".
const SENTENCE_START = /(?:^|[.!?\n][ \t"')\]]*)$/;

// The start of a clause whose subject is left out: the start of the text or a line, a sentence end, or a joining
// word ("and will send", "then will").
const CLAUSE_START = /(?:^|[.!?;:\n][ \t"')\]]*|(?:^|[ \t,])(?:and|then|but|so|also)[ \t]+)$/i;
const FIRST_PERSON = /(?<![\p{L}'])(?:I|I'm|I've|I'd|we|we're|we've|we'd)(?![\p{L}'])/giu;
const OTHER_SUBJECT = /(?<![\p{L}'])(?:you|he|she|they|it|who|which|that|this|there)(?![\p{L}'])/giu;

/**
 * True when a bare "will" (no subject in front) has the writer as its subject: it starts a sentence or a line
 * ("will send you the range separately"), or it follows "and"/"then" in a sentence whose last subject was "I" or
 * "we" ("I'm pulling it together and will send it over", not "she called and will send it").
 */
function writerIsSubject(text: string, start: number): boolean {
  const back = text.slice(Math.max(0, start - 120), start);
  if (!CLAUSE_START.test(back)) return false;
  const cut = Math.max(back.lastIndexOf("."), back.lastIndexOf("!"), back.lastIndexOf("?"), back.lastIndexOf("\n"));
  const sentence = back.slice(cut + 1);
  if (sentence.trim() === "") return true;
  let lastFirst = -1;
  for (const m of sentence.matchAll(FIRST_PERSON)) lastFirst = m.index;
  if (lastFirst < 0) return false;
  for (const m of sentence.matchAll(OTHER_SUBJECT)) if (m.index > lastFirst) return false;
  return true;
}

/** The words in text[from, from + 160), lowercase, stopping at the end of the sentence. */
function wordsAfter(text: string, from: number): Word[] {
  const slice = text.slice(from, from + 160);
  const stop = slice.search(/[.!?;:\n()]/);
  const part = stop >= 0 ? slice.slice(0, stop) : slice;
  const out: Word[] = [];
  for (const m of part.matchAll(WORDS)) {
    out.push({ w: m[0].toLowerCase().replace(/’/g, "'"), s: from + m.index, e: from + m.index + m[0].length });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Objects
// ---------------------------------------------------------------------------------------------------------------

/** Separates the parts of a listed object: "the deck and the cap table" is ["deck", OBJECT_PART, "cap", "table"]. */
export const OBJECT_PART = "|";

/** Words that end an object: a new clause starts ("when I'm back", "once it is signed", "and we can talk"). */
const OBJECT_STOP: ReadonlySet<string> = new Set([
  "when", "once", "if", "so", "because", "as", "before", "after", "until", "unless", "while", "since", "whenever",
  "i", "i'm", "i've", "i'd", "i'll", "we", "we're", "we've", "we'd", "we'll", "let", "please", "but", "though",
  "which", "who", "where", "how", "why", "what",
]);

/** Pronouns and indefinite words: an unnamed object, which fits any object of the same group. */
const UNNAMED: ReadonlySet<string> = new Set([
  "it", "that", "them", "this", "these", "those", "her", "him", "one", "ones", "anything", "something",
  "everything", "whatever", "stuff", "things",
]);

/** Words skipped when reading an object: people, articles, possessives, prepositions, particles and time words. */
const OBJECT_SKIP: ReadonlySet<string> = new Set([
  ...FILLERS,
  "you", "your", "yours", "me", "us", "my", "our", "his", "their", "its", "everyone", "everybody", "y'all",
  "the", "a", "an", "and", "or", "nor", "any", "some", "few", "couple", "lot", "lots", "bit", "other", "else",
  "over", "across", "along", "to", "with", "for", "from", "about", "on", "in", "at", "by", "up", "out", "back", "off",
  "through", "into", "onto", "around", "round", "via", "within", "without", "there", "here", "again", "together",
  "today", "tomorrow", "tonight", "later", "shortly", "asap", "next", "last", "week", "weeks", "weekend", "month",
  "day", "days", "morning", "afternoon", "evening", "end", "thing", "time", "moment", "minute", "second",
  "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "mon", "tue", "tues", "wed", "thu",
  "thurs", "fri", "sat", "january", "february", "march", "april", "june", "july", "august", "september", "october",
  "november", "december", "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec",
  "directly", "either", "anyway",
  "are", "is", "be", "was", "were", "can", "could", "will", "would", "should", "shall", "may", "might", "must",
  "do", "does", "did", "have", "has", "had", "get", "got", "not", "no", "yes", "too", "well", "only",
]);

/** A content word folded for comparison: possessive dropped, plural "s" dropped. */
function foldWord(w: string): string {
  return singular(w.replace(/'s$/, "").replace(/'$/, ""));
}

/**
 * The object of the verb phrase in `hit`: up to 8 folded content words after the verb, or [] when unnamed. The parts
 * of a list ("and", "or", "plus") are kept apart with OBJECT_PART, so each part has to be backed on its own.
 */
function objectOf(words: Word[], hit: VerbHit): string[] {
  const used = new Set(hit.used);
  const out: string[] = [];
  let unnamed = false;
  const content = () => out.filter((x) => x !== OBJECT_PART).length;
  for (let k = hit.head + 1; k < words.length && k <= hit.head + 20 && content() < 8; k++) {
    if (used.has(k)) continue;
    const w = (words[k] as Word).w;
    if (OBJECT_STOP.has(w)) break;
    if ((w === "and" || w === "or" || w === "plus") && (out.length > 0 || unnamed)) {
      if (out.length > 0 && out[out.length - 1] !== OBJECT_PART) out.push(OBJECT_PART);
      continue;
    }
    // "the numbers that came in", "anything else that would help": a relative clause, not more of the object.
    if (w === "that" && (out.length > 0 || unnamed)) break;
    if (UNNAMED.has(w)) {
      unnamed = true;
      continue;
    }
    if (OBJECT_SKIP.has(w) || w.length < 2) continue;
    const folded = foldWord(w);
    if (!out.includes(folded)) out.push(folded);
  }
  if (out[out.length - 1] === OBJECT_PART) out.pop();
  return out;
}

/** The parts of an object: one list of content words per listed item. */
function objectParts(object: readonly string[]): string[][] {
  const parts: string[][] = [[]];
  for (const w of object) {
    if (w === OBJECT_PART) parts.push([]);
    else (parts[parts.length - 1] as string[]).push(w);
  }
  return parts.filter((p) => p.length > 0);
}

/**
 * True when `sources` (offers found in trusted sources) back the draft offer: the same verb group, and an unnamed
 * draft object, or a named one where every listed part ("the deck and the cap table": "deck", then "cap table") has
 * a word in common with the object of a source offer of that group.
 */
export function offerBacked(offer: OfferObject, sources: readonly OfferObject[]): boolean {
  const same = sources.filter((s) => s.key === offer.key);
  if (same.length === 0) return false;
  if (offer.object.length === 0) return true;
  return objectParts(offer.object).every((part) => same.some((s) => s.object.some((w) => w !== OBJECT_PART && part.includes(w))));
}

// ---------------------------------------------------------------------------------------------------------------
// Finding offers
// ---------------------------------------------------------------------------------------------------------------

function findWith(text: string, triggers: readonly { re: RegExp; trigger: Trigger }[], lenient: boolean): OfferMatch[] {
  const all: OfferMatch[] = [];
  for (const { re, trigger } of triggers) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      const start = m.index;
      const end = start + m[0].length;
      const back = text.slice(Math.max(0, start - 24), start);
      if (trigger === "can" && SUBORDINATE_BEFORE.test(back)) continue;
      if (trigger === "will" && DOUBT_BEFORE.test(back)) continue;
      if (trigger === "bare-will" && !writerIsSubject(text, start)) continue;
      if (trigger === "sending") {
        if (!SENTENCE_START.test(back)) continue;
        const words = wordsAfter(text, start);
        if (within(words, 1, 12, "over", "now") < 0) continue;
        const found = progressiveAt(words, 0, "will", lenient);
        if (!found) continue;
        const copy = words.slice();
        copy[0] = { ...(words[0] as Word), w: PROGRESSIVE.get((words[0] as Word).w) ?? (words[0] as Word).w };
        all.push({ key: found.key, object: objectOf(copy, found), start, end: (words[found.last] as Word).e });
        continue;
      }
      if (NEGATED_BEFORE.test(back)) continue;
      const words = wordsAfter(text, end);
      if (trigger === "owe") {
        // "I owe you a coffee" is a promise; "I owe you one", "an apology" or "thanks" is a thank-you.
        const next = words[0]?.w;
        if (next === "one" || next === "an" || next === "thanks" || next === "my" || (next === "a" && words[1]?.w === "thank")) continue;
        all.push({ key: "buy", object: objectOf(words, { key: "buy", head: -1, last: -1, used: [] }), start, end });
        continue;
      }
      const found = readOffer(words, trigger, lenient);
      if (!found) continue;
      all.push({ key: found.key, object: objectOf(words, found), start, end: (words[found.last] as Word).e });
    }
  }
  all.sort((a, b) => a.start - b.start || b.end - a.end);
  const out: OfferMatch[] = [];
  let lastEnd = -1;
  for (const o of all) {
    if (o.start < lastEnd) continue;
    out.push(o);
    lastEnd = o.end;
  }
  return out;
}

/** Every offer or promise in a draft, earliest first, overlapping matches dropped. */
export function findOffers(text: string): OfferMatch[] {
  return findWith(text, TRIGGERS, false);
}

/**
 * The offers a trusted source backs: its own offers ("say I'll send the deck", "tell her I'll share it", "mention I
 * can share the range"), plus "offer to send", "promised to send" and "I'd send". Any verb in the list counts here,
 * including the ones that read as an ability in a draft.
 */
export function sourceOffers(text: string): OfferObject[] {
  return findWith(text, [...TRIGGERS, ...SOURCE_TRIGGERS], true).map(({ key, object }) => ({ key, object }));
}

/** The verb groups of the offers a trusted source holds (see sourceOffers). */
export function offerKeys(text: string): Set<string> {
  return new Set(sourceOffers(text).map((o) => o.key));
}
