// The verb of an offer: a verb from a group (lexicon/offer.ts), or a phrasal verb with its particle ("get back to",
// "put you in touch", "go through"), and the checks that rule one out after a given trigger: a verb that states an
// ability after "can" ("I can write Python"), a sign-off ("I'll update you"), a trade after "buy" ("buy at $35").

import {
  AFTER_THAT_OBJECT,
  BUY_OBJECTS,
  BUY_VERBS,
  LOVE_KEYS,
  MESSAGE_WORDS,
  NOT_BROUGHT,
  NOT_TICKERS,
  PASS_ON_NOUNS,
  PASS_ON_OBJECTS,
  PRONOUN_OBJECTS,
  SIGNED_OFF,
  SORTED,
  SPEAKING_SLOTS,
  SPEECH_VERBS,
  TO_WHOM,
  VERB_GROUPS,
  type OfferTrigger as Trigger,
} from "../lexicon/offer.ts";

interface Verb {
  key: string;
  /** Reads as an ability or a statement after "can"/"could" or "I'd love to" ("I can write", "I'd like to ask"). */
  ability?: boolean;
}

/** Verbs that are an offer on their own, base form to group (see VERB_GROUPS). */
export const SIMPLE: ReadonlyMap<string, Verb> = new Map(
  VERB_GROUPS.flatMap((g) => g.verbs.map((v): [string, Verb] => [v, g.ability ? { key: g.key, ability: true } : { key: g.key }])),
);

/** -ing forms for "I'll be sending": the base form with a final silent e dropped, or a final consonant doubled. */
export function ingToBase(word: string): string[] {
  if (!word.endsWith("ing") || word.length < 5) return [];
  const stem = word.slice(0, -3);
  const out = [stem, `${stem}e`];
  if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) out.push(stem.slice(0, -1));
  return out;
}

export interface Word {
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
export function within(words: Word[], i: number, n: number, ...ws: string[]): number {
  for (let k = i; k < Math.min(words.length, i + n); k++) if (ws.includes((words[k] as Word).w)) return k;
  return -1;
}

/**
 * The verb group at words[i], with the index of the last word it used, or null. Phrasal verbs need their particle
 * ("get back", "put you in touch", "go through", "make it work").
 */
export function verbAt(words: Word[], i: number, trigger: Trigger, lenient: boolean): VerbHit | null {
  const hit = verbPhrase(words, i, trigger, lenient);
  if (!hit) return null;
  return { ...hit, head: i, used: hit.used ?? range(i, hit.last) };
}

export interface VerbHit {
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
      const line = within(words, i + 1, 3, ...MESSAGE_WORDS);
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
        const line = within(words, i + 1, 3, ...MESSAGE_WORDS, "dm");
        if (line >= 0) return { key: "call", last: i, used: [i, line] };
      }
      const k = within(words, i + 1, 4, "over", "across", "round");
      return k >= 0 ? { key: "send", last: i, used: [i, k] } : null;
    }
    case "speak":
      // "I'll speak at the meetup", "happy to speak on the panel": not "speak soon" or "speak to Sam".
      if (next === "at") return { key: "speak", last: i + 1 };
      return next === "on" && (after === "the" || after === "a" || after === "your" || after === "our") && within(words, i + 3, 2, ...SPEAKING_SLOTS) >= 0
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
