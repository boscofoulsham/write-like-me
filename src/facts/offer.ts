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
//   you"; "I promise / commit / undertake to"; "ill", "im" and "ive" typed without the apostrophe ("ill send it",
//   only with an action verb right after, so "I was ill, call me" and "ill health" are not); a bare "will" at the
//   start of a clause or after a comma with no other subject ("hey rhea, will send it", not "she called, will send
//   it"). After "I'll", "I will", "I'm going to", a bare "will" or "I plan to" whose first verb is not in the list,
//   the first "and <verb>" in the clause with a verb from the list is the promise ("I'll go to the shop and buy the
//   gift cards", "I will head over and pick it up"; not "I will not go and buy", nor past a new subject: "I'll go home
//   and you can send it"). Also "<thing> to follow" at the start of a clause ("Deck to follow.", "More details to follow shortly"; not
//   "easy to follow" or "a hard act to follow") as a send, and "lunch / dinner / the next round is on me" (also "my
//   treat") as a promise to buy. A negation ("I'll never", "I will not") or a subordinate "can" ("so we
//   can send", "if I can help") is not an offer.
// - Approvals are a verb group of their own: sign (not "sign up", "sign in", "sign out", or "sign off" without an
//   object or "on"), countersign, approve, agree (not "agree with"), accept, authorise / authorize, endorse, ratify,
//   greenlight / green-light, and "sign off on". "I'll sign the NDA", "No problem, happy to sign" and "I'll approve
//   the supplier" are promises the person never made unless their own words make them.
// - A send already made is a claim too: "I've attached the contract", "we have enclosed the invoice" ("attached"
//   and "enclosed" only; not "attached great importance to"), and "Attaching ..." at the start of a sentence.
// - A send in progress is an offer too: "I'm (just) sending / attaching / sharing / forwarding / resending" (also
//   "we're", "I am"), and the same -ing verb at the start of a sentence when "over" or "now" follows in it ("Sending
//   the signed contract over now", not "Sending this from my phone"). "Sending love", "sending best wishes" and
//   "sharing a flat" are not ("love", "wishes", "flat", "office" ... end it).
// - Buying is a promise when an object follows: "I will buy the gift cards", "we'll order the flowers", "I'll purchase
//   the licence" (buy, purchase, order). Not a trade or a belief: "buy at $35", "I will BUY COB", a ticker in capitals
//   ("buy AAPL"), the verb in capitals in a sentence that is not ("I will BUY Mid-C at $28"), "buy-side", "buy into
//   that". After "I would", only a person, a meal or a round ("I would buy you lunch"; "I would buy a house" is a wish).
// - Verbs are grouped by meaning: send / share / forward / email / pass on / get ... over to are one group,
//   introduce / put you in touch another, and so on. Each offer also has an object: the first 1 to 4 content words after the verb ("I'll
//   send you the signed contract" has the object "signed contract"), skipping "you", "over", articles, possessives,
//   prepositions and time words ("tomorrow", "next week"), and stopping at a new clause ("when", "once", "if", "I").
//   A pronoun ("it", "that", "them", "anything") or nothing at all is an unnamed object.
// - Generic sign-offs are never offers: "let me know if you have any questions", "happy to help", "look forward to
//   hearing from you", "speak soon", "I'll keep you posted" (kept out on purpose: it promises nothing in particular),
//   "I'll let you know", "talk to you soon", "see you there". "help", "keep", "know", "talk", "speak", "chat", "meet" and "see" are not in the verb list.
// - A draft offer is supported only by a trusted source (the request, the user's facts or memory; never the
//   profile or the thread) that holds an offer of the same group ("say I'll send", "tell her I'll share it", "I'll
//   send", "offer to send", "mention I can share", "promised to send", "I'd send", and for approvals and attachments
//   "say I approve the supplier" or an instruction at the start of a clause, "reply and attach the deck", "sign the
//   NDA and say so") whose object fits: an unnamed
//   object in the draft ("I'll send it over") fits any object of that group, but a named one ("I'll send the cap
//   table") needs a source object with a word in common (plurals and possessives folded: "deck" and "decks'"). So
//   "Say I'll send the deck" backs "I'll send the deck over" and "I'll send it", never "I'll send the contract".
//   Third-person sentences ("Alex will send") do not count. Every offer in a draft is its own claim, even two of
//   the same group. The parts of a listed object are split at "and", "or", "plus" and at a comma before "the", "a",
//   "my" and the like ("the deck, the NDA and the cap table" is three parts). A verb after "and" or "or" with its own
//   object or particle ("I'll sign the NDA and send it back") ends the object and is a promise of its own.
// - Also: "I plan to / I'm planning to / I intend to" and "I would" with an action verb ("I would send it Friday"; not
//   an ability or an opinion, "I would explain it differently", nor reported or hypothetical: "I hoped that we would
//   sign", "thought I would drop a note"), "pop / shoot / drop / fire ... over or across" (a send) and "shoot you an
//   email" (a message), "speak at" ("I'll speak at the meetup"), "Please find attached the deck" and "please find the
//   deck attached" (a send already made), and "Expect the deck from me" (a send, or a call: "expect a call from me").
// - Known limits: an offer written without a trigger ("Do you want me to send it?", "Can I send you my CV?", "it
//   would mean a lot if I could send you an update", "The deck is on its
//   way", "You'll have it by Friday", "Here's the contract") is not found ("Will do!" and "On it." are affirmatives
//   that agree to whatever the message asks: see agree.ts), and a verb outside the list ("I'll make
//   dinner") is not an offer. Progressive forms are read for send verbs only: "I'm booking the room" or "I'm
//   checking with Sam" is missed, and so is "I'm emailing to ask" (left out on purpose: it is usually the message
//   itself). "Sending ..." needs "over" or "now" in its sentence, so "Sending the contract tomorrow." is missed.
//   "get ... to you" is found for a pronoun after "to" ("I'll get the deck to you", "get it to them"), not a name
//   ("I'll get it to Sam"). Past and present approvals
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
  /**
   * Where each listed part of the object is written, [start, end) in the text, one per part of `object` in order:
   * from an article or possessive just before its first content word ("the cap table") to its last content word.
   */
  parts: [number, number][];
  start: number;
  end: number;
}

/** What an offer promises: its verb group and object (see OfferMatch). */
export interface OfferObject {
  key: string;
  object: string[];
  /** Each listed part of the object as written ("the deck"), when known: for messages only, never for matching. */
  partTexts?: string[];
}

type Trigger =
  | "will"
  | "ill"
  | "bare-will"
  | "can"
  | "happy"
  | "love"
  | "let-me"
  | "owe"
  | "would"
  | "offer-to"
  | "progressive"
  | "sending"
  | "have"
  | "present"
  | "imperative"
  | "plan";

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
  ...["buy", "purchase", "order", "treat", "owe"].map((v): [string, Verb] => [v, { key: "buy" }]),
  ...["bring", "cook", "bake"].map((v): [string, Verb] => [v, { key: "bring" }]),
  ["cover", { key: "cover", ability: true }],
  ...["give", "donate", "lend"].map((v): [string, Verb] => [v, { key: "give", ability: true }]),
  ...["invite", "cc"].map((v): [string, Verb] => [v, { key: "invite" }]),
  ...["attend", "join"].map((v): [string, Verb] => [v, { key: "attend" }]),
  ...["fix", "handle", "resolve"].map((v): [string, Verb] => [v, { key: "fix", ability: true }]),
  ...["publish", "post", "record", "film"].map((v): [string, Verb] => [v, { key: "publish", ability: true }]),
  ["ensure", { key: "ensure" }],
  // Approvals and agreements: "I'll sign the NDA", "happy to approve it", "I can accept the offer". "sign" is read in
  // verbPhrase ("sign up", "sign off" without an object are not approvals).
  ...["countersign", "approve", "agree", "accept", "authorise", "authorize", "greenlight", "endorse", "ratify"].map(
    (v): [string, Verb] => [v, { key: "approve" }],
  ),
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
  "too", "of", "course", "both", "all", "maybe", "perhaps", "hopefully", "separately", "properly", "possibly", "sure",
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
  /** A comma comes between the previous word and this one. */
  comma?: boolean;
  /** The word as written (case kept), when known. */
  raw?: string;
  /** What follows the word up to the next one (at most 16 characters), when known: "-" in "buy-side", " $" in "at $35". */
  after?: string;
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
      const k = within(words, i + 1, 3, "over", "off", "round", "across");
      return k >= 0 ? { key: "send", last: i, used: [i, k] } : null;
    }
    case "pop":
    case "shoot":
    case "whizz":
    case "fire": {
      // "I'll shoot you an email", "fire over a note": a message; "I'll pop it over", "shoot the deck across": a send.
      // Not "pop in" or "fire away".
      if (word !== "pop") {
        const line = within(words, i + 1, 3, "line", "note", "message", "email", "text", "dm");
        if (line >= 0) return { key: "call", last: i, used: [i, line] };
      }
      const k = within(words, i + 1, 4, "over", "across", "round");
      return k >= 0 ? { key: "send", last: i, used: [i, k] } : null;
    }
    case "speak":
      // "I'll speak at the meetup", "happy to speak on the panel": not "speak soon" or "speak to Sam".
      if (next === "at") return { key: "speak", last: i + 1 };
      return next === "on" && (after === "the" || after === "a" || after === "your" || after === "our") && within(words, i + 3, 2, "panel", "stage", "podcast", "show", "programme", "program") >= 0
        ? { key: "speak", last: i + 1 }
        : null;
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
      // "I'll get the deck to you", "get it to them by Friday": not "get used to you" or "get back to you".
      const t = within(words, i + 2, 5, "to");
      if (t >= 0 && next !== "used" && next !== "back" && next !== "in" && TO_WHOM.has(words[t + 1]?.w ?? "")) {
        return { key: "send", last: i, used: [i, t] };
      }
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
      if (k >= 0) return { key: "fix", last: i, used: [i, k] };
      // "I'll sort the deposit", "leave it with me, I'll sort it": not "sort through" or "sort of".
      return next !== undefined && SORTED.has(next) ? { key: "fix", last: i } : null;
    }
    case "sign":
      // "I'll sign the NDA", "happy to sign", "I'll sign off on the budget": not "sign up", "sign in", "sign out", or
      // "I'll sign off now" (the end of a message).
      if (next === "up" || next === "in" || next === "out") return null;
      if (next === "off") return after === "on" || (after !== undefined && SIGNED_OFF.has(after)) ? { key: "approve", last: after === "on" ? i + 2 : i + 1 } : null;
      return { key: "approve", last: i };
    case "green":
      // "I'll green-light it", "happy to green light the supplier".
      return next === "light" ? { key: "approve", last: i + 1 } : null;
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
  // "I'd agree with that", "I'll agree with Sam": an opinion, not an agreement to something.
  if (word === "agree" && next === "with") return null;
  if (!lenient) {
    if (verb.ability && (trigger === "can" || trigger === "love" || trigger === "would")) return null;
    if (trigger === "love" && (!LOVE_KEYS.has(verb.key) || word === "share")) return null;
    // "I'll update you" and "I'll introduce myself" are sign-offs and greetings, not offers.
    if (word === "update" && next === "you") return null;
    if (word === "introduce" && (next === "myself" || next === "ourselves")) return null;
    // "I can share that we grew", "I will mention that someone opened it": a statement, not an offer. "I'll mention
    // that to Sam" is still one.
    if (SPEECH_VERBS.has(word) && next === "that" && after !== undefined && !AFTER_THAT_OBJECT.has(after)) return null;
    // "I'll tell you why", "I will tell you two slips": telling the reader is the message itself.
    if (word === "tell" && next === "you") return null;
    // "I'll buy the gift cards", "we will order the tickets" are promises; "I will BUY COB at $35" is a trade.
    if (BUY_VERBS.has(word) && !bought(words, i, trigger)) return null;
    // "I'll bring the slides" is a promise; "I'd be glad to bring what I learn" or "bring that energy" is not.
    if (word === "bring" && (next === undefined || NOT_BROUGHT.has(next) || (next === "the" && after === "same"))) return null;
  }
  return { key: verb.key, last: i };
}

/** Who "get ... to" delivers to: "I'll get the deck to you". */
const TO_WHOM: ReadonlySet<string> = new Set(["you", "him", "her", "them", "us", "everyone", "y'all"]);
const SPEECH_VERBS: ReadonlySet<string> = new Set(["share", "add", "mention", "tell", "confirm", "flag", "raise"]);
/** Words after "mention that" that make "that" the object ("mention that to Sam", "add that in"). */
const AFTER_THAT_OBJECT: ReadonlySet<string> = new Set(["to", "with", "in", "into", "on", "at", "too", "as", "when", "once", "later", "over", "along", "across", "for", "by", "tomorrow", "today", "soon", "now", "then"]);
const PASS_ON_OBJECTS: ReadonlySet<string> = new Set(["your", "his", "her", "their", "my", "our", "word", "details", "feedback", "news", "info", "thanks", "regards"]);
const PASS_ON_NOUNS: ReadonlySet<string> = new Set(["message", "details", "note", "email", "info", "information", "cv", "feedback", "word", "news", "contact", "number", "deck", "link"]);
const PRONOUN_OBJECTS: ReadonlySet<string> = new Set(["it", "you", "them", "her", "him", "this", "that", "those", "these"]);
/** Words after "sort" that make it "sort out" ("I'll sort the deposit", "I'll sort it"). */
const SORTED: ReadonlySet<string> = new Set(["it", "this", "that", "them", "the", "your", "my", "our", "everything", "all"]);
/** Words after "sign off" that make it an approval ("sign off the budget"), not the end of a message. */
const SIGNED_OFF: ReadonlySet<string> = new Set(["the", "this", "that", "it", "your", "our", "my", "these", "those", "them"]);
const NOT_BROUGHT: ReadonlySet<string> = new Set(["that", "this", "what", "my", "our", "those", "these", "everything", "all", "real", "energy", "experience", "same", "some"]);
/** Who or what "I would buy" must be for: a person, or a round or a meal ("I would buy a house if ..." is a wish). */
const BUY_OBJECTS: ReadonlySet<string> = new Set(["you", "her", "him", "them", "us", "everyone", "lunch", "dinner", "coffee", "drinks", "breakfast"]);
const BUY_VERBS: ReadonlySet<string> = new Set(["buy", "purchase", "order"]);
/** Words that are not a ticker even in capitals ("I WILL BUY THE TICKETS"). */
const NOT_TICKERS: ReadonlySet<string> = new Set([
  "the", "a", "an", "my", "our", "your", "his", "her", "their", "its", "some", "any", "all", "more", "it", "them",
  "you", "us", "him", "me", "this", "that", "these", "those", "one", "two", "lunch", "food", "gift", "new",
]);
const CAPITALS = /^\p{Lu}[\p{Lu}\d]*$/u;

/**
 * True when "buy", "purchase" or "order" at words[i] buys something: an object follows, and it is not a trade or a
 * belief. Not a promise: no object ("I'll buy."), "buy into" (a belief), a compound ("buy-side", "buy-back"), "buy at
 * $35", "buy COB" (a power hub), a ticker in capitals ("buy AAPL"), or the verb in capitals in a sentence that is not
 * ("I will BUY Mid-C at $28", a trader's order). After "I would", only a person, a meal or a round ("I would buy you
 * lunch"; "I would buy a house" is a wish).
 */
function bought(words: Word[], i: number, trigger: Trigger): boolean {
  const verb = words[i] as Word;
  const next = words[i + 1];
  if (next === undefined || next.w === "into" || next.w === "cob") return false;
  if (verb.after !== undefined && /^[-\u2010\u2011]$/.test(verb.after)) return false;
  if (next.w === "at" && next.after !== undefined && /^[ \t]*[$\u00A3\u20AC\u00A5]/.test(next.after)) return false;
  if (trigger === "would") return BUY_OBJECTS.has(next.w);
  const shouted = words.every((w) => w.raw === undefined || !/\p{Ll}/u.test(w.raw));
  if (!shouted && verb.raw !== undefined && verb.raw.length > 1 && CAPITALS.test(verb.raw)) return false;
  if (!shouted && next.raw !== undefined && next.raw.length <= 5 && CAPITALS.test(next.raw) && !NOT_TICKERS.has(next.w)) return false;
  return true;
}

/** Send verbs that make an offer in the present progressive ("I'm sending", "Sending it over now"), -ing to base. */
const PROGRESSIVE: ReadonlyMap<string, string> = new Map([
  ["sending", "send"], ["attaching", "attach"], ["sharing", "share"], ["forwarding", "forward"],
  ["uploading", "upload"], ["resending", "resend"],
]);

/** Send verbs that report a send already made ("I've attached the contract", "I have enclosed my CV"), past to base. */
const PAST_SENT: ReadonlyMap<string, string> = new Map([["attached", "attach"], ["enclosed", "attach"]]);

/** Approval verbs read after a bare "I" in a source ("Say I approve the supplier", "tell her I accept"). */
const PRESENT_APPROVALS: ReadonlySet<string> = new Set(["approve", "agree", "accept", "sign", "countersign", "authorise", "authorize"]);

/** Verbs a request may give as an instruction at the start of a clause ("Reply to Lena and attach the deck"). */
const IMPERATIVES: ReadonlySet<string> = new Set(["attach", "enclose", "approve", "accept", "sign", "countersign", "authorise", "authorize"]);

/** What "sending" sends when it is a greeting, not a deliverable: "sending love", "sending best wishes". */
const NOT_SENT: ReadonlySet<string> = new Set([
  "love", "wish", "hug", "thought", "prayer", "regard", "congratulation", "congrat", "vibe", "thank", "kiss", "luck",
  "condolence", "sympathy", "sympathie", "warmest", "best", "cheer", "xx", "xxx",
  // "I'm sharing a flat with two friends": a place or a ride, not a file.
  "flat", "house", "room", "office", "desk", "home", "apartment", "space", "car", "ride", "lift", "taxi", "cab", "bed",
  "table", "kitchen", "bathroom", "studio", "stage", "platform",
  // "I've attached great importance to it", "I have attached myself to the project": not a file.
  "importance", "weight", "significance", "value", "myself", "ourselve", "condition", "string",
]);

/**
 * The send verb at words[i] in -ing form (or, with PAST_SENT, in the past: "attached"), read as its base form
 * ("sending" as "send"), or null.
 */
function progressiveAt(words: Word[], i: number, trigger: Trigger, lenient: boolean, forms = PROGRESSIVE): VerbHit | null {
  const base = forms.get(words[i]?.w ?? "");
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
  // "I've attached the contract", "I have just enclosed my CV": a send already made, past form only.
  if (trigger === "have") return w !== undefined && PAST_SENT.has(w) ? progressiveAt(words, i, trigger, lenient, PAST_SENT) : null;
  // In a source: "Say I approve the supplier", "and attach the deck".
  if (trigger === "present") return w !== undefined && PRESENT_APPROVALS.has(w) ? verbAt(words, i, trigger, lenient) : null;
  if (trigger === "imperative") return w !== undefined && IMPERATIVES.has(w) ? verbAt(words, i, trigger, lenient) : null;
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
  // "ill send the range later": "I'll" typed without the apostrophe, as in lowercase chat. Only when an action verb
  // follows with no comma between ("ill send", not "I was ill, call me" or "ill health").
  { trigger: "ill", re: new RegExp(String.raw`${B}[Ii]ll(?=[ \t])`, "gu") },
  // "I'm sending you the deck", "we're just attaching it" (a send verb in -ing form only; see readOffer); also "im".
  { trigger: "progressive", re: new RegExp(String.raw`${B}(?:(?:[Ii]|[Ww][Ee])(?:'[mM]|'[rR][eE]|${S}[aA][mM]|${S}[aA][rR][eE])|[Ii]m)(?=[ \t])`, "gu") },
  // "Sending the signed contract over now.": at the start of a sentence, with "over" or "now" later in it ("Attaching
  // ..." needs neither).
  { trigger: "sending", re: new RegExp(String.raw`${B}(?:sending|attaching|sharing|forwarding|resending)(?=[ \t])`, "giu") },
  // "I've attached the contract", "we have enclosed the invoice" (attached and enclosed only; see readOffer).
  { trigger: "have", re: new RegExp(String.raw`${B}(?:(?:[Ii]|[Ww][Ee])(?:'[vV][eE]|${S}[hH][aA][vV][eE])|[Ii]ve)(?=[ \t])`, "gu") },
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
  // "I plan to send the deck", "we're planning to host it": a plan the reader will hold the writer to.
  { trigger: "plan", re: new RegExp(String.raw`${B}(?:I|we)(?:${S}plan|'m${S}planning|${S}am${S}planning|'re${S}planning|${S}are${S}planning|${S}intend|'m${S}intending)${S}to(?=[ \t])`, "giu") },
  // "I would send it over Friday": a promise when an action verb follows (not one that states an ability or an
  // opinion: "I would explain it differently", "I would write it as ...").
  { trigger: "would", re: new RegExp(String.raw`${B}(?:I|we)${S}would(?=[ \t])`, "giu") },
];

// Extra triggers in a source: "offer to send", "promised to send", "I'd send".
const SOURCE_TRIGGERS: readonly { re: RegExp; trigger: Trigger }[] = [
  { trigger: "offer-to", re: new RegExp(String.raw`${B}(?:offer|promise|agree|commit)(?:s|ed|d|ing)?${S}to(?=[ \t])`, "giu") },
  { trigger: "would", re: new RegExp(String.raw`${B}(?:I|we)(?:'d|${S}would)(?=[ \t])`, "giu") },
  // "Say I approve the supplier", "tell her we accept": an approval in the present (approval verbs only).
  { trigger: "present", re: new RegExp(String.raw`${B}(?:I|we)(?=[ \t])`, "giu") },
  // "Reply to Lena and attach the deck", "Sign the NDA and say so": an instruction at the start of a clause (attach,
  // enclose and the approval verbs only). The match is empty: the verb is the first word read after it.
  { trigger: "imperative", re: new RegExp(String.raw`${B}(?=(?:attach|enclose|approve|accept|sign|countersign|authori[sz]e)[ \t])`, "giu") },
];

// The start of a clause for an instruction: the start of the text, a line or a sentence, a comma, or a joining word
// ("and attach the deck", "please sign it").
const IMPERATIVE_BEFORE = /(?:^|[.!?;:,\n][ \t"')\]]*|(?:^|[ \t,])(?:and|then|so|also|please|just)[ \t]+)$/i;

// Words just before "can"/"could" that make it part of a clause, not an offer ("so we can send", "if I can help").
const SUBORDINATE_BEFORE =
  /(?<![\p{L}])(?:so|that|if|how|what|whether|when|where|until|unless|before|after|which|while|as|because|though|than|once|whatever|wherever|anything|everything|all|best|most|way|sure|hope|wish|think)[ \t,]{1,3}$/iu;
// Words just before "I would" that make it reported or hypothetical, not a promise ("I had hoped that we would sign",
// "thought I would drop everyone a note", "anything that I would sign").
const REPORTED_BEFORE = /(?<![\p{L}])(?:that|thought|think|hoped|hope|said|says|knew|know|wish|wished|guess|suppose|supposed|figured|assumed|expected|wondered|felt|yet|than|who|which|where|what|how|why|when)[ \t,]{1,3}$/iu;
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
// After a comma: "hey rhea, will send the range later", "Thanks Sam, will do the intro".
const AFTER_COMMA = /,[ \t]*$/;
const FIRST_PERSON = /(?<![\p{L}'])(?:I|I'm|I've|I'd|we|we're|we've|we'd)(?![\p{L}'])/giu;
const OTHER_SUBJECT = /(?<![\p{L}'])(?:you|he|she|they|it|who|which|that|this|there)(?![\p{L}'])/giu;

/**
 * True when a bare "will" (no subject in front) has the writer as its subject: it starts a sentence or a line
 * ("will send you the range separately"), or it follows "and"/"then" in a sentence whose last subject was "I" or
 * "we" ("I'm pulling it together and will send it over", not "she called and will send it").
 */
function writerIsSubject(text: string, start: number): boolean {
  const back = text.slice(Math.max(0, start - 120), start);
  const comma = AFTER_COMMA.test(back);
  if (!CLAUSE_START.test(back) && !comma) return false;
  const cut = Math.max(back.lastIndexOf("."), back.lastIndexOf("!"), back.lastIndexOf("?"), back.lastIndexOf("\n"));
  const sentence = back.slice(cut + 1);
  if (sentence.trim() === "") return true;
  let lastFirst = -1;
  for (const m of sentence.matchAll(FIRST_PERSON)) lastFirst = m.index;
  // "hey rhea, will send it": after a comma with no subject before it in the sentence, the writer is the subject.
  // "she called, will send it" has one, so it is not.
  if (lastFirst < 0) {
    OTHER_SUBJECT.lastIndex = 0;
    return comma && !OTHER_SUBJECT.test(sentence);
  }
  for (const m of sentence.matchAll(OTHER_SUBJECT)) if (m.index > lastFirst) return false;
  return true;
}

/** The words in text[from, from + 160), lowercase, stopping at the end of the sentence. */
function wordsAfter(text: string, from: number): Word[] {
  const slice = text.slice(from, from + 160);
  const stop = slice.search(/[.!?;:\n()]/);
  const part = stop >= 0 ? slice.slice(0, stop) : slice;
  const out: Word[] = [];
  let prevEnd = 0;
  for (const m of part.matchAll(WORDS)) {
    const comma = part.slice(prevEnd, m.index).includes(",");
    const last = out[out.length - 1];
    if (last) last.after = part.slice(prevEnd, Math.min(m.index, prevEnd + 16));
    out.push({ w: m[0].toLowerCase().replace(/’/g, "'"), s: from + m.index, e: from + m.index + m[0].length, comma, raw: m[0] });
    prevEnd = m.index + m[0].length;
  }
  const last = out[out.length - 1];
  if (last) last.after = part.slice(prevEnd, prevEnd + 16);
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

/** Words after a verb that show it is one ("send it back", "call you"), not a noun in a list ("email list"). */
const AFTER_VERB: ReadonlySet<string> = new Set([
  "it", "them", "you", "me", "us", "her", "him", "this", "that", "the", "a", "an", "my", "your", "our", "back", "over",
  "on", "up", "out", "through", "round", "around", "along", "across", "in", "off",
]);

/** Verbs that head a phrase in verbPhrase rather than SIMPLE. */
const PHRASAL_HEADS: ReadonlySet<string> = new Set([
  "pass", "drop", "put", "connect", "get", "come", "circle", "follow", "reach", "set", "sort", "look", "take", "find",
  "go", "walk", "talk", "run", "loop", "pick", "deal", "make", "fit", "sign", "let", "keep",
]);

/** True when words[i] is a verb followed by its own object or particle ("send it back", "call you", "get back"). */
function startsClause(words: Word[], i: number): boolean {
  const w = words[i]?.w;
  const next = words[i + 1]?.w;
  if (w === undefined || next === undefined || !AFTER_VERB.has(next)) return false;
  return SIMPLE.has(w) || PHRASAL_HEADS.has(w);
}

/** Words kept in front of a part of an object when it is shown ("the cap table", "my CV"). */
const DETERMINERS: ReadonlySet<string> = new Set(["the", "a", "an", "my", "our", "your", "his", "their", "this", "that", "these", "those"]);

interface ObjectRead {
  object: string[];
  /** One [start, end) span per part of `object`, in the text (see OfferMatch.parts). */
  parts: [number, number][];
  /** The index of the verb that starts a new clause after the object ("and send it back"), or -1. */
  next: number;
}

/**
 * The object of the verb phrase in `hit`: up to 8 folded content words after the verb, or [] when unnamed. The parts
 * of a list ("and", "or", "plus", or a comma before "the", "a", "my" ...) are kept apart with OBJECT_PART, so each
 * part has to be backed on its own.
 */
function objectOf(words: Word[], hit: VerbHit): string[] {
  return readObject(words, hit).object;
}

/** The object of the verb phrase in `hit` (see objectOf), with where each of its parts is written. */
function readObject(words: Word[], hit: VerbHit): ObjectRead {
  const used = new Set(hit.used);
  const out: string[] = [];
  const parts: [number, number][] = [];
  // The word indices of the part being read: its first and last content word.
  let first = -1;
  let last = -1;
  const closePart = () => {
    if (first < 0) return;
    const before = words[first - 1];
    const from = before && first - 1 > hit.head && !used.has(first - 1) && DETERMINERS.has(before.w) ? before : (words[first] as Word);
    parts.push([from.s, (words[last] as Word).e]);
    first = -1;
    last = -1;
  };
  let unnamed = false;
  let next = -1;
  const content = () => out.filter((x) => x !== OBJECT_PART).length;
  for (let k = hit.head + 1; k < words.length && k <= hit.head + 20 && content() < 8; k++) {
    if (used.has(k)) continue;
    const w = (words[k] as Word).w;
    if (OBJECT_STOP.has(w)) break;
    // "the deck, the NDA and the cap table": a comma before a determiner starts a new part too (not "the deck on
    // Friday, Sam", where no determiner follows the comma).
    if ((words[k] as Word).comma && DETERMINERS.has(w) && out.length > 0 && out[out.length - 1] !== OBJECT_PART) {
      out.push(OBJECT_PART);
      closePart();
    }
    // "I'll sign the NDA and send it back": a new verb with its own object starts a new clause, not another part.
    if ((w === "and" || w === "or") && startsClause(words, k + 1)) {
      next = k + 1;
      break;
    }
    if ((w === "and" || w === "or" || w === "plus") && (out.length > 0 || unnamed)) {
      if (out.length > 0 && out[out.length - 1] !== OBJECT_PART) {
        out.push(OBJECT_PART);
        closePart();
      }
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
    if (out.includes(folded)) continue;
    out.push(folded);
    if (first < 0) first = k;
    last = k;
  }
  if (out[out.length - 1] === OBJECT_PART) out.pop();
  closePart();
  return { object: out, parts, next };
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
 * The offers of a source, indexed for backing: each verb group to every content word of its objects ("" stands for
 * the group itself, so a group with only unnamed objects is still present).
 */
export type OfferIndex = ReadonlyMap<string, ReadonlySet<string>>;

/** Indexes source offers by verb group (see OfferIndex), so backing a draft offer costs the same however many there are. */
export function indexOffers(sources: readonly OfferObject[]): OfferIndex {
  const out = new Map<string, Set<string>>();
  for (const s of sources) {
    const words = out.get(s.key) ?? new Set<string>();
    for (const w of s.object) if (w !== OBJECT_PART) words.add(w);
    out.set(s.key, words);
  }
  return out;
}

/**
 * True when `sources` (offers found in trusted sources) back the draft offer: the same verb group, and an unnamed
 * draft object, or a named one where every listed part ("the deck and the cap table": "deck", then "cap table") has
 * a word in common with the object of a source offer of that group.
 */
export function offerBacked(offer: OfferObject, sources: readonly OfferObject[] | OfferIndex): boolean {
  const index = sources instanceof Map ? (sources as OfferIndex) : indexOffers(sources as readonly OfferObject[]);
  return index.has(offer.key) && unbackedParts(offer, index).length === 0;
}

/**
 * The indices of the listed parts of a draft offer's object that no source offer of the same verb group backs (see
 * offerBacked): [] when the offer is backed or its object is unnamed, every part when no source offer has the group.
 */
export function unbackedParts(offer: OfferObject, sources: readonly OfferObject[] | OfferIndex): number[] {
  const index = sources instanceof Map ? (sources as OfferIndex) : indexOffers(sources as readonly OfferObject[]);
  const words = index.get(offer.key);
  const out: number[] = [];
  objectParts(offer.object).forEach((part, i) => {
    if (!words || !part.some((w) => words.has(w))) out.push(i);
  });
  return out;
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
      // A negation, a doubt or a subordinate clause over a line break still counts ("not sure\nI'll").
      const folded = back.replace(/\s+/g, " ");
      if (trigger === "can" && SUBORDINATE_BEFORE.test(folded)) continue;
      if ((trigger === "will" || trigger === "ill" || trigger === "plan" || trigger === "would") && DOUBT_BEFORE.test(folded)) continue;
      if (trigger === "would" && !lenient && REPORTED_BEFORE.test(folded)) continue;
      if (trigger === "bare-will" && !writerIsSubject(text, start)) continue;
      if (trigger === "imperative" && !IMPERATIVE_BEFORE.test(back)) continue;
      if (trigger === "sending") {
        if (!SENTENCE_START.test(back)) continue;
        const words = wordsAfter(text, start);
        if ((words[0] as Word).w !== "attaching" && within(words, 1, 12, "over", "now") < 0) continue;
        const found = progressiveAt(words, 0, "will", lenient);
        if (!found) continue;
        const copy = words.slice();
        copy[0] = { ...(words[0] as Word), w: PROGRESSIVE.get((words[0] as Word).w) ?? (words[0] as Word).w };
        all.push({ key: found.key, ...readObject(copy, found), start, end: (words[found.last] as Word).e });
        continue;
      }
      if (NEGATED_BEFORE.test(folded)) continue;
      const words = wordsAfter(text, end);
      if (trigger === "owe") {
        // "I owe you a coffee" is a promise; "I owe you one", "an apology" or "thanks" is a thank-you.
        const next = words[0]?.w;
        if (next === "one" || next === "an" || next === "thanks" || next === "my" || (next === "a" && words[1]?.w === "thank")) continue;
        all.push({ key: "buy", ...readObject(words, { key: "buy", head: -1, last: -1, used: [] }), start, end });
        continue;
      }
      if (trigger === "ill" && (words[0] === undefined || words[0].comma)) continue;
      let found = readOffer(words, trigger, lenient);
      let from = start;
      if (!found && FUTURE.has(trigger)) {
        // "I'll go to the shop and buy the gift cards": the promise is the verb after "and", and the claim starts there.
        const later = continuation(words, trigger, lenient);
        found = later.hit;
        if (found) from = (words[later.at] as Word).s;
      }
      if (!found) continue;
      let read = readObject(words, found);
      all.push({ key: found.key, object: read.object, parts: read.parts, start: from, end: (words[found.last] as Word).e });
      // "I'll sign the NDA and send it back": the second verb is a promise of its own, with its own object. In a
      // source, ", and include our rate" after a comma is the person's next instruction ("say we'll send the summary
      // by the 18th, and include our rate"), not a second promise.
      for (let n = 0; n < 4 && read.next >= 0; n++) {
        const at = read.next;
        if (lenient && (words[at - 1] as Word).comma) break;
        const more = verbAt(words, at, trigger, lenient);
        if (!more) break;
        read = readObject(words, more);
        all.push({ key: more.key, object: read.object, parts: read.parts, start: (words[at] as Word).s, end: (words[more.last] as Word).e });
      }
    }
  }
  // One at a time: a spread of a very long list overflows the call stack.
  for (const o of toFollow(text)) all.push(o);
  for (const o of onMe(text)) all.push(o);
  for (const o of findAttached(text)) all.push(o);
  for (const o of expectFromMe(text)) all.push(o);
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

// "Deck to follow.", "More details to follow shortly", "Signed contract to follow by Friday": a send promised with no
// subject. The words before "to follow" are 1 to 4 words starting a clause, and the clause ends right after it (or
// after a time word). Not "easy to follow", "a hard act to follow", "steps to follow:".
const TO_FOLLOW = /(?<![\p{L}\p{N}'])to[ \t]+follow(?![\p{L}])/giu;
const TO_FOLLOW_AFTER =
  /^(?:[ \t]+(?:shortly|soon|later|tomorrow|today|tonight|asap|separately|next[ \t]+week|this[ \t]+week|by[ \t]+[\p{L}\p{N}]+|on[ \t]+[\p{L}\p{N}]+|in[ \t]+a[ \t]+(?:bit|moment|minute|sec|second|while)))?[ \t]*(?:[.!,;)\n]|$)/iu;
const TO_FOLLOW_BEFORE = /(?:^|[.!?;:(,\n\u2014-])[ \t"'*]*((?:[\p{L}][\p{L}'-]*[ \t]+){1,4})$/u;
const NOT_FOLLOWED: ReadonlySet<string> = new Set([
  "easy", "easier", "hard", "harder", "tough", "difficult", "simple", "simpler", "clear", "clearer", "act", "example",
  "lead", "rule", "rules", "step", "steps", "path", "advice", "guidelines", "guidance", "process", "suit", "trend",
  "footsteps", "account", "accounts", "story", "plan", "procedure", "how", "what", "which", "who", "where", "nothing",
  "something", "much", "lot", "lots", "plenty", "less", "is", "are", "was", "were", "be", "been", "i", "you",
  "he", "she", "it", "we", "they", "me", "him", "her", "them", "us", "want", "wants", "need", "needs", "like", "have",
  "has", "had", "going", "tried", "try", "trying", "decided", "chose", "asked", "told", "able", "unable",
  "used", "hope", "people", "team", "everyone", "anyone", "someone", "list", "order", "instructions", "fun", "worth",
]);
const FOLLOW_DETERMINERS: ReadonlySet<string> = new Set(["the", "my", "our", "a", "an", "more", "full", "further", "final", "rest", "of", "all"]);

function toFollow(text: string): OfferMatch[] {
  const out: OfferMatch[] = [];
  TO_FOLLOW.lastIndex = 0;
  for (const m of text.matchAll(TO_FOLLOW)) {
    const end = m.index + m[0].length;
    if (!TO_FOLLOW_AFTER.test(text.slice(end, end + 40))) continue;
    const back = TO_FOLLOW_BEFORE.exec(text.slice(Math.max(0, m.index - 80), m.index));
    const phrase = back?.[1];
    if (!back || phrase === undefined) continue;
    const from = m.index - phrase.length;
    const words = [...phrase.matchAll(WORDS)].map((w) => ({ w: w[0].toLowerCase(), s: from + w.index, e: from + w.index + w[0].length }));
    if (words.some((w) => NOT_FOLLOWED.has(w.w))) continue;
    const content = words.filter((w) => !FOLLOW_DETERMINERS.has(w.w));
    const first = content[0];
    const last = content[content.length - 1];
    if (!first || !last) continue;
    const start = (words[0] as { s: number }).s;
    out.push({ key: "send", object: content.map((w) => foldWord(w.w)), parts: [[start, last.e]], start, end });
  }
  return out;
}

// "Lunch is on me next time", "the next round's on us", "dinner is my treat": a promise to pay for a meal or a round.
const ON_ME =
  /(?<![\p{L}])(?:(?:the|next|this|that)[ \t]+){0,2}(?<what>lunch|dinner|coffees?|drinks?|breakfast|brunch|beers?|round|pints?|bill|tab|meal|food|dessert)(?:[ \t]+next[ \t]+time)?(?:[ \t]+(?:is|are|will[ \t]+be)|'s|'re)[ \t]+(?:(?:definitely|totally|all)[ \t]+)?(?:on[ \t]+(?:me|us)|my[ \t]+treat|our[ \t]+treat)(?![\p{L}])/giu;

function onMe(text: string): OfferMatch[] {
  const out: OfferMatch[] = [];
  ON_ME.lastIndex = 0;
  for (const m of text.matchAll(ON_ME)) {
    const what = m.groups?.what ?? "";
    const at = m.index + m[0].toLowerCase().indexOf(what.toLowerCase());
    out.push({ key: "buy", object: [foldWord(what.toLowerCase())], parts: [[at, at + what.length]], start: m.index, end: m.index + m[0].length });
  }
  return out;
}

// "Please find attached the deck", "please find the deck attached", "Please find enclosed my CV": a send already made.
const FIND_ATTACHED = /(?<![\p{L}])please[ \t]+find[ \t]+(?:(?<now>attached|enclosed)(?![\p{L}])|(?<what>(?:[\p{L}\p{N}'-]+[ \t]+){1,5}?)(?:attached|enclosed)(?![\p{L}]))/giu;

function findAttached(text: string): OfferMatch[] {
  const out: OfferMatch[] = [];
  FIND_ATTACHED.lastIndex = 0;
  for (const m of text.matchAll(FIND_ATTACHED)) {
    const end = m.index + m[0].length;
    const hit: VerbHit = { key: "send", head: -1, last: -1, used: [] };
    // The object is between "find" and "attached", or after "attached" (also after "the enclosed": "please find the
    // enclosed pictures").
    const between = m.groups?.what;
    const what = between !== undefined && between.trim().split(/[ \t]+/).every((w) => DETERMINERS.has(w.toLowerCase())) ? undefined : between;
    const from = what === undefined ? end : end - m[0].length + m[0].toLowerCase().lastIndexOf(what.toLowerCase());
    const words = wordsAfter(text, from).filter((w) => what === undefined || w.e <= from + what.length);
    out.push({ key: "send", ...readObject(words, hit), start: m.index, end });
  }
  return out;
}

// "Expect the deck from me by Friday", "expect a call from me": a promise of a send or a call. Not "don't expect
// much from me".
const EXPECT_FROM_ME = /(?<![\p{L}'])expect[ \t]+(?<what>(?:[\p{L}\p{N}'-]+[ \t]+){1,5}?)from[ \t]+(?:me|us)(?![\p{L}])/giu;
const CALL_WORDS: ReadonlySet<string> = new Set(["call", "ring", "phone", "text", "message", "ping", "dm", "line"]);

function expectFromMe(text: string): OfferMatch[] {
  const out: OfferMatch[] = [];
  EXPECT_FROM_ME.lastIndex = 0;
  for (const m of text.matchAll(EXPECT_FROM_ME)) {
    if (NEGATED_BEFORE.test(text.slice(Math.max(0, m.index - 24), m.index).replace(/\s+/g, " "))) continue;
    if (/(?:don't|do[ \t]+not|never|won't)[ \t]+$/i.test(text.slice(Math.max(0, m.index - 12), m.index))) continue;
    const what = m.groups?.what ?? "";
    const from = m.index + m[0].indexOf(what);
    const words = wordsAfter(text, from).filter((w) => w.e <= from + what.length);
    if (words.some((w) => w.w === "much" || w.w === "nothing" || w.w === "anything" || w.w === "more" || w.w === "less" || w.w === "miracles")) continue;
    const read = readObject(words, { key: "send", head: -1, last: -1, used: [] });
    const key = read.object.some((w) => CALL_WORDS.has(w)) ? "call" : "send";
    out.push({ key, object: read.object, parts: read.parts, start: m.index, end: m.index + m[0].length });
  }
  return out;
}

/** Triggers that promise something for later in the first person: "I'll", "I will", "I'm going to", "I plan to". */
const FUTURE: ReadonlySet<Trigger> = new Set(["will", "bare-will", "plan"]);

/**
 * After a first-person future trigger whose first verb is not in the list ("I'll go to the shop", "I will head over"),
 * the first "and <verb>" in the clause with a verb from the list: "I'll go to the shop and buy the gift cards", "I will
 * head over and pick it up". Fillers may come between ("and then send it"). Not after a negation ("I will not go and
 * buy"), and not past the end of the clause (a new subject or "if", "when", "but" ...).
 */
function continuation(words: Word[], trigger: Trigger, lenient: boolean): { hit: VerbHit | null; at: number } {
  const none = { hit: null, at: -1 };
  for (let k = 0; k < Math.min(words.length, 3); k++) if ((words[k] as Word).w === "not" || (words[k] as Word).w === "never") return none;
  for (let k = 1; k < Math.min(words.length - 1, 16); k++) {
    const w = (words[k] as Word).w;
    if (OBJECT_STOP.has(w) || CLAUSE_SUBJECTS.has(w)) return none;
    if (w !== "and") continue;
    let j = k + 1;
    while (j < words.length && j - k <= 3 && FILLERS.has((words[j] as Word).w)) j++;
    const hit = verbAt(words, j, trigger, lenient);
    return hit ? { hit, at: j } : none;
  }
  return none;
}

/** Subjects that start a new clause after "and" or before it: "and you can send it", "she will". */
const CLAUSE_SUBJECTS: ReadonlySet<string> = new Set(["you", "he", "she", "they", "it", "there", "someone", "nobody"]);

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
  return findWith(text, [...TRIGGERS, ...SOURCE_TRIGGERS], true).map(({ key, object, parts }) => ({
    key,
    object,
    partTexts: parts.map(([s, e]) => text.slice(s, e)),
  }));
}

/** The verb groups of the offers a trusted source holds (see sourceOffers). */
export function offerKeys(text: string): Set<string> {
  return new Set(sourceOffers(text).map((o) => o.key));
}
