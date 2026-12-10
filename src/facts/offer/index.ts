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

import {
  BE_AFTER_SUBJECT,
  CALL_WORDS,
  CLAUSE_JOINERS,
  CLAUSE_SUBJECTS,
  DETERMINERS,
  DOUBT_WORDS,
  FILLERS,
  FIRST_PERSON_WORDS,
  FOLLOW_DETERMINERS,
  HAPPY_INTENSIFIERS,
  HAPPY_WORDS,
  IMPERATIVES,
  IMPERATIVE_LEADS,
  LOVE_WORDS,
  NEGATIONS,
  NOT_EXPECTED,
  NOT_FOLLOWED,
  NOT_SENT,
  OBJECT_STOP,
  OFFER_TO_VERBS,
  ON_ME_TREATS,
  OTHER_SUBJECT_WORDS,
  PAST_SENT,
  PLAN_AFTER_SUBJECT,
  PRESENT_APPROVALS,
  PROGRESSIVE,
  REPORTED_WORDS,
  SENDING_OPENERS,
  SUBORDINATE_WORDS,
  TO_FOLLOW_TIMES,
  WILL_AFTER_SUBJECT,
  type OfferTrigger as Trigger,
} from "../lexicon/offer.ts";
import { SP, anyOf } from "../lexicon/regex.ts";
import { foldWord, objectOf, readObject, type OfferObject } from "./objects.ts";
import { ingToBase, verbAt, within, type VerbHit, type Word } from "./verbs.ts";

export { indexOffers, offerBacked, unbackedParts, type OfferIndex, type OfferObject } from "./objects.ts";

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

// No letter, digit or apostrophe just before a trigger.
const B = String.raw`(?<![\p{L}\p{N}'])`;

const S = SP;

/** "I" or "we". */
const SUBJECT = "(?:I|we)";

const TRIGGERS: readonly { re: RegExp; trigger: Trigger }[] = [
  // "I'll", "I will", "I shall", "I'm going to", "we promise to".
  { trigger: "will", re: new RegExp(String.raw`${B}${SUBJECT}${anyOf(WILL_AFTER_SUBJECT)}(?=[ \t])`, "giu") },
  // "ill send the range later": "I'll" typed without the apostrophe, as in lowercase chat. Only when an action verb
  // follows with no comma between ("ill send", not "I was ill, call me" or "ill health").
  { trigger: "ill", re: new RegExp(String.raw`${B}[Ii]ll(?=[ \t])`, "gu") },
  // "I'm sending you the deck", "we're just attaching it" (a send verb in -ing form only; see readOffer); also "im".
  { trigger: "progressive", re: new RegExp(String.raw`${B}(?:(?:[Ii]|[Ww][Ee])(?:'[mM]|'[rR][eE]|${S}[aA][mM]|${S}[aA][rR][eE])|[Ii]m)(?=[ \t])`, "gu") },
  // "Sending the signed contract over now.": at the start of a sentence, with "over" or "now" later in it ("Attaching
  // ..." needs neither).
  { trigger: "sending", re: new RegExp(String.raw`${B}${anyOf(SENDING_OPENERS)}(?=[ \t])`, "giu") },
  // "I've attached the contract", "we have enclosed the invoice" (attached and enclosed only; see readOffer).
  { trigger: "have", re: new RegExp(String.raw`${B}(?:(?:[Ii]|[Ww][Ee])(?:'[vV][eE]|${S}[hH][aA][vV][eE])|[Ii]ve)(?=[ \t])`, "gu") },
  // "will send you the range separately" (no subject), "I'm pulling it together and will send it over".
  { trigger: "bare-will", re: new RegExp(String.raw`${B}will(?=[ \t])`, "giu") },
  { trigger: "can", re: new RegExp(String.raw`${B}${SUBJECT}${S}(?:can|could)(?=[ \t])`, "giu") },
  // "happy to", "I'm glad to", "we'd be more than happy to".
  {
    trigger: "happy",
    re: new RegExp(
      String.raw`${B}(?:${SUBJECT}${anyOf(BE_AFTER_SUBJECT)}${S})?(?:${anyOf(HAPPY_INTENSIFIERS)}${S})?${anyOf(HAPPY_WORDS)}${S}to(?=[ \t])`,
      "giu",
    ),
  },
  // "I'd love to", "we would like to", "I'd be keen to".
  { trigger: "love", re: new RegExp(String.raw`${B}${SUBJECT}(?:'d|${S}would)${S}${anyOf(LOVE_WORDS)}${S}to(?=[ \t])`, "giu") },
  { trigger: "let-me", re: new RegExp(String.raw`${B}let${S}me(?=[ \t])`, "giu") },
  { trigger: "owe", re: new RegExp(String.raw`${B}${SUBJECT}${S}owe${S}you(?![\p{L}])`, "giu") },
  // "I plan to send the deck", "we're planning to host it": a plan the reader will hold the writer to.
  { trigger: "plan", re: new RegExp(String.raw`${B}${SUBJECT}${anyOf(PLAN_AFTER_SUBJECT)}${S}to(?=[ \t])`, "giu") },
  // "I would send it over Friday": a promise when an action verb follows (not one that states an ability or an
  // opinion: "I would explain it differently", "I would write it as ...").
  { trigger: "would", re: new RegExp(String.raw`${B}${SUBJECT}${S}would(?=[ \t])`, "giu") },
];

// Extra triggers in a source: "offer to send", "promised to send", "I'd send".
const SOURCE_TRIGGERS: readonly { re: RegExp; trigger: Trigger }[] = [
  { trigger: "offer-to", re: new RegExp(String.raw`${B}${anyOf(OFFER_TO_VERBS)}(?:s|ed|d|ing)?${S}to(?=[ \t])`, "giu") },
  { trigger: "would", re: new RegExp(String.raw`${B}${SUBJECT}(?:'d|${S}would)(?=[ \t])`, "giu") },
  // "Say I approve the supplier", "tell her we accept": an approval in the present (approval verbs only).
  { trigger: "present", re: new RegExp(String.raw`${B}${SUBJECT}(?=[ \t])`, "giu") },
  // "Reply to Lena and attach the deck", "Sign the NDA and say so": an instruction at the start of a clause (attach,
  // enclose and the approval verbs only). The match is empty: the verb is the first word read after it.
  { trigger: "imperative", re: new RegExp(String.raw`${B}(?=${anyOf([...IMPERATIVES])}[ \t])`, "giu") },
];

// The start of a clause for an instruction: the start of the text, a line or a sentence, a comma, or a joining word
// ("and attach the deck", "please sign it").
const IMPERATIVE_BEFORE = new RegExp(String.raw`(?:^|[.!?;:,\n][ \t"')\]]*|(?:^|[ \t,])${anyOf(IMPERATIVE_LEADS)}[ \t]+)$`, "i");

/** One of the words just before a trigger, then up to three spaces or commas. */
const wordsBefore = (words: readonly string[]) => new RegExp(String.raw`(?<![\p{L}])${anyOf(words)}[ \t,]{1,3}$`, "iu");

// Words just before "can"/"could" that make it part of a clause, not an offer ("so we can send", "if I can help").
const SUBORDINATE_BEFORE = wordsBefore(SUBORDINATE_WORDS);

// Words just before "I would" that make it reported or hypothetical, not a promise ("I had hoped that we would sign",
// "thought I would drop everyone a note", "anything that I would sign").
const REPORTED_BEFORE = wordsBefore(REPORTED_WORDS);

// Words just before "will" that make it a question or a doubt, not a promise ("not sure I'll", "if we will").
const DOUBT_BEFORE = wordsBefore(DOUBT_WORDS);

// "Not happy to", "never happy to".
const NEGATED_BEFORE = new RegExp(String.raw`(?<![\p{L}])${anyOf(NEGATIONS)}[ \t]{1,3}$`, "iu");

const WORDS = /[\p{L}][\p{L}']*/gu;

// The start of a sentence or a line, for "Sending it over now".
const SENTENCE_START = /(?:^|[.!?\n][ \t"')\]]*)$/;

// The start of a clause whose subject is left out: the start of the text or a line, a sentence end, or a joining
// word ("and will send", "then will").
const CLAUSE_START = new RegExp(String.raw`(?:^|[.!?;:\n][ \t"')\]]*|(?:^|[ \t,])${anyOf(CLAUSE_JOINERS)}[ \t]+)$`, "i");

// After a comma: "hey rhea, will send the range later", "Thanks Sam, will do the intro".
const AFTER_COMMA = /,[ \t]*$/;

const FIRST_PERSON = new RegExp(String.raw`(?<![\p{L}'])${anyOf(FIRST_PERSON_WORDS)}(?![\p{L}'])`, "giu");

const OTHER_SUBJECT = new RegExp(String.raw`(?<![\p{L}'])${anyOf(OTHER_SUBJECT_WORDS)}(?![\p{L}'])`, "giu");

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

const TO_FOLLOW_AFTER = new RegExp(String.raw`^(?:[ \t]+${anyOf(TO_FOLLOW_TIMES)})?[ \t]*(?:[.!,;)\n]|$)`, "iu");

const TO_FOLLOW_BEFORE = /(?:^|[.!?;:(,\n\u2014-])[ \t"'*]*((?:[\p{L}][\p{L}'-]*[ \t]+){1,4})$/u;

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
const ON_ME = new RegExp(
  String.raw`(?<![\p{L}])(?:(?:the|next|this|that)[ \t]+){0,2}(?<what>${ON_ME_TREATS.join("|")})(?:[ \t]+next[ \t]+time)?(?:[ \t]+(?:is|are|will[ \t]+be)|'s|'re)[ \t]+(?:(?:definitely|totally|all)[ \t]+)?(?:on[ \t]+(?:me|us)|my[ \t]+treat|our[ \t]+treat)(?![\p{L}])`,
  "giu",
);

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

function expectFromMe(text: string): OfferMatch[] {
  const out: OfferMatch[] = [];
  EXPECT_FROM_ME.lastIndex = 0;
  for (const m of text.matchAll(EXPECT_FROM_ME)) {
    if (NEGATED_BEFORE.test(text.slice(Math.max(0, m.index - 24), m.index).replace(/\s+/g, " "))) continue;
    if (/(?:don't|do[ \t]+not|never|won't)[ \t]+$/i.test(text.slice(Math.max(0, m.index - 12), m.index))) continue;
    const what = m.groups?.what ?? "";
    const from = m.index + m[0].indexOf(what);
    const words = wordsAfter(text, from).filter((w) => w.e <= from + what.length);
    if (words.some((w) => NOT_EXPECTED.has(w.w))) continue;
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
