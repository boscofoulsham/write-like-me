// Agreeing by reference: a draft that says yes to whatever the message being replied to asks ("Sure, will do.",
// "Yes, that works for me.", "Can confirm, all approved on my side.", "book me in") agrees to something without
// naming it, so no claim in it is checked: the amount, the deadline or the favour are all in the thread. An agent
// writes these to sound helpful, and a scam thread is written to get exactly that reply.
//
// Rule, documented because it is a heuristic:
// - The message being replied to asks for something (asksSomething): a question ("...?"), "please" (or "pls",
//   "kindly") and a verb (not "please find attached", "please see below", "please note" or "please don't hesitate"),
//   "can / could / would / will you", "would you mind", "let me know if", "are you free / around / able / up for",
//   "I need you to". It is the thread or a message pasted into the request (any untrusted source).
// - The draft gives an affirmative (findAffirmatives): "yes" (also yep, yeah, yup), "sure", "agreed", "absolutely",
//   "of course" at the start of a clause; "will do"; "sounds good" (also fine, perfect, great, like a plan) at the
//   start of a clause; "works for me", "that works", "Tuesday works"; "on it"; "happy to" (also glad, delighted,
//   willing; not "happy to hear", "happy to report"); "can confirm"; "count on me"; "I'm up for", "up for it"; "fine by
//   me"; "good to sign" (also go, proceed); "book me in" (also sign me up, put me down, pencil me in); "I'm in." at
//   the end of a clause; "I can do" (not "I can do without", "nothing", "better").
// - No trusted source backs it (consentBacked): the request's own words, the user's facts or memory hold no
//   affirmative or consent of their own ("say yes", "tell her I'm happy to chat", "accept", "agree", "confirm", "I'll",
//   "go ahead", "Tuesday works"; not after a negation: "don't confirm anything"). The profile never backs one: a
//   greeting or sign-off is not this message's yes.
// - Then the draft gets a warning (AGREES_WARNING), which fails it under strict. Known limits: an affirmative outside
//   the list ("Done.", "No problem", "Consider it handled" is a commitment of its own) is missed, and any consent in a
//   trusted source backs every affirmative in the draft, whatever it agrees to.
//
// Every regex starts on a fixed word or a clause start and uses bounded quantifiers, so each runs in linear time.

import { phraseReadings, prepare } from "./normalise.ts";

/** The warning for a draft that agrees to what the message being replied to asks, with no trusted source saying so. */
export const AGREES_WARNING =
  "the draft agrees to what the message asks: confirm which asks the person agrees to (an affirmative such as yes, " +
  "sure, will do, sounds good, works for me, happy to, can confirm or count on me agrees to everything the message " +
  "asks, and no source from the person says yes), and name what is agreed to.";

// The start of a clause: the start of the text or a line, a sentence end, a comma, a dash or a joining word.
const CLAUSE = String.raw`(?:^|[.!?;:,(\n\u2014-][ \t"'*_]*|(?<![\p{L}'])(?:and|oh|ok|okay|but|then|well)[ \t]+)`;
// The start of a sentence or a line.
const SENTENCE = String.raw`(?:^|[.!?\n][ \t"'*_]*)`;
const B = String.raw`(?<![\p{L}\p{N}'])`;
const E = String.raw`(?![\p{L}\p{N}])`;
// What may follow an interjection: punctuation, the end, or a word that carries the yes on ("Yes I can", "Sure thing").
const AFTER_YES = String.raw`(?=[ \t]*(?:[,.!;:\n\u2014-]|$)|[ \t]+(?:thing|please|I|I'm|I'll|we|we'll|we're|that|happy|will|can|count|it|absolutely|definitely|of[ \t]+course|go|sounds|works|from|on|no[ \t]+problem|all[ \t]+good|all[ \t]+fine)${E})`;
// The writer as the subject of "happy to": "I'm happy to", "we'd be glad to", "I shall be very glad to", or a clause
// with no subject ("Happy to do it", "Sure, happy to").
const HAPPY_SUBJECT = String.raw`(?:${CLAUSE}|${B}(?:I|we)(?:'m|'re|'d|'ll|[ \t]+am|[ \t]+are|[ \t]+would|[ \t]+will|[ \t]+shall|[ \t]+should)?(?:[ \t]+be)?[ \t]+)(?:(?:more[ \t]+than|very|really|so|always|also|just|definitely|most|quite|perfectly)[ \t]+)?`;

const AFFIRMATIVES: readonly RegExp[] = [
  new RegExp(String.raw`${CLAUSE}(?:yes|yep|yeah|yup|yes[ \t]+please|sure|agreed|absolutely|certainly|gladly)${AFTER_YES}`, "giu"),
  // "Of course!", "Definitely, ...": only starting a sentence and followed by punctuation ("of course, it has" mid-sentence
  // is not a yes).
  new RegExp(String.raw`${SENTENCE}(?:of[ \t]+course|definitely|no[ \t]+problem|no[ \t]+worries)(?=[ \t]*(?:[,.!;:\n\u2014-]|$))`, "giu"),
  new RegExp(String.raw`(?:${CLAUSE}|${B}(?:I|we)[ \t]+)will[ \t]+do(?=[ \t]*(?:[.!,;:\n]|$)|[ \t]+(?:that|it|so|this)${E})`, "giu"),
  new RegExp(
    String.raw`${CLAUSE}(?:(?:that|this|it|all[ \t]+of[ \t]+that|that[ \t]+all|it[ \t]+all|all)[ \t]+)?sounds?[ \t]+(?:good|great|perfect|fine|ok|okay|lovely|brilliant|ideal|grand|like[ \t]+a[ \t]+plan)${E}`,
    "giu",
  ),
  new RegExp(String.raw`${B}sounds[ \t]+like[ \t]+a[ \t]+plan${E}`, "giu"),
  new RegExp(String.raw`${B}(?:works|suits)[ \t]+(?:for|with)[ \t]+(?:me|us)${E}`, "giu"),
  new RegExp(
    String.raw`${B}(?:that|this|both|either|[\p{L}]{3,6}day|tomorrow|today|then|next[ \t]+week)[ \t]+(?:works|suits|is[ \t]+fine|is[ \t]+good)(?=[ \t]*(?:[.!,;:\n]|$)|[ \t]+(?:great|well|fine|perfectly|for|with|nicely)${E})`,
    "giu",
  ),
  new RegExp(String.raw`(?:${CLAUSE}|${B}(?:I'm|I[ \t]+am|we're|we[ \t]+are)[ \t]+)on[ \t]+it(?=[ \t]*(?:[.!,;:\n]|$))`, "giu"),
  new RegExp(
    String.raw`${HAPPY_SUBJECT}(?:happy|glad|delighted|willing)[ \t]+to[ \t]+(?!(?:hear|report|say|see|announce|(?:stay|keep|be|get)[ \t]+in[ \t]+touch|share[ \t]+that|be[ \t]+(?:back|here|home|out|rid)|have[ \t]+(?:met|been|heard|read|helped|it|had|got)|know|learn|read[ \t]+that|help[ \t]+anyone)${E})[\p{L}]`,
    "giu",
  ),
  new RegExp(String.raw`(?:${CLAUSE}|${B}(?:I|we)[ \t]+)can[ \t]+confirm${E}`, "giu"),
  new RegExp(String.raw`${B}count[ \t]+on[ \t]+(?:me|us)${E}`, "giu"),
  new RegExp(String.raw`${B}(?:(?:I'm|I[ \t]+am|we're|we[ \t]+are)[ \t]+(?:definitely[ \t]+|totally[ \t]+|so[ \t]+|very[ \t]+much[ \t]+|always[ \t]+)?up[ \t]+for|up[ \t]+for[ \t]+it)${E}`, "giu"),
  new RegExp(String.raw`${B}fine[ \t]+(?:by|with)[ \t]+(?:me|us)${E}`, "giu"),
  new RegExp(String.raw`${B}good[ \t]+to[ \t]+(?:sign|go|proceed)${E}`, "giu"),
  new RegExp(String.raw`${B}(?:(?:book|pencil|pop)[ \t]+(?:me|us)[ \t]+in|sign[ \t]+(?:me|us)[ \t]+up|put[ \t]+(?:me|us)[ \t]+down)${E}`, "giu"),
  new RegExp(String.raw`${B}(?:I'm|I[ \t]+am|we're|we[ \t]+are)[ \t]+in(?=[ \t]*(?:[.!,;\n]|$))`, "giu"),
  // "I can do the intro", "I can do Tuesday": an object must follow, and not "a great deal", "anything about it".
  new RegExp(
    String.raw`${B}(?:I|we)[ \t]+(?:can|could)[ \t]+do[ \t]+(?!(?:without|nothing|little|much|better|worse|so|a[ \t]+(?:lot|great|good)|lots|more|most|less|whatever|what|anything|everything|it[ \t]+all|would|is|was|for[ \t]+you)${E})[\p{L}\p{N}]`,
    "giu",
  ),
];

// "not happy to", "never sure": a negation just before.
const NEGATED_BEFORE = /(?<![\p{L}])(?:not|never|n't|hardly)[ \t]{1,3}$/iu;
// "if today is good", "anything else I can do", "the only thing I could do": a condition or a relative clause.
const CONDITION_BEFORE = /(?<![\p{L}])(?:if|whether|unless|else|thing|things|only|all|what|anything|everything|best|least|most|that)[ \t,]{1,3}$/iu;

export interface AffirmativeMatch {
  start: number;
  end: number;
}

/** Every affirmative in the text (see the header comment), earliest first, overlapping matches dropped. */
export function findAffirmatives(text: string): AffirmativeMatch[] {
  const all: AffirmativeMatch[] = [];
  for (const re of AFFIRMATIVES) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      const lead = /^[^\p{L}]*/u.exec(m[0])?.[0].length ?? 0;
      const start = m.index + lead;
      const back = text.slice(Math.max(0, start - 16), start);
      if (NEGATED_BEFORE.test(back) || CONDITION_BEFORE.test(back)) continue;
      all.push({ start, end: m.index + m[0].length });
    }
  }
  all.sort((a, b) => a.start - b.start || b.end - a.end);
  const out: AffirmativeMatch[] = [];
  let lastEnd = -1;
  for (const a of all) {
    if (a.start < lastEnd) continue;
    out.push(a);
    lastEnd = a.end;
  }
  return out;
}

/** True when the text gives an affirmative, read as written, flat, with markup folded and with tags in a word joined. */
export function hasAffirmative(text: string): boolean {
  return phraseReadings(prepare(text)).some((t) => findAffirmatives(t).length > 0);
}

// An ask: a question, "please" and a verb, "can you", "would you mind", "let me know if", "are you free", "I need you to".
const ASKS: readonly RegExp[] = [
  /\?(?=[ \t"')\]*_]*(?:$|\s))/u,
  /(?<![\p{L}])(?:please|pls|plz|kindly)[ \t,]+(?!(?:find|see|note|don't|do[ \t]+not|feel|forgive|accept[ \t]+my|excuse|ignore|disregard)(?![\p{L}]))\p{L}/iu,
  /(?<![\p{L}])(?:can|could|would|will)[ \t]+you(?![\p{L}])/iu,
  /(?<![\p{L}])(?:would|do)[ \t]+you[ \t]+(?:mind|be[ \t]+able|like|want)(?![\p{L}])/iu,
  /(?<![\p{L}])let[ \t]+(?:me|us)[ \t]+know[ \t]+(?:if|whether|when|what|which|how)(?![\p{L}])/iu,
  /(?<![\p{L}])are[ \t]+you[ \t]+(?:free|around|able|available|up[ \t]+for|happy|ok|okay|keen|open|in)(?![\p{L}])/iu,
  /(?<![\p{L}])(?:I|we)(?:[ \t]+(?:need|want|would[ \t]+like)|'d[ \t]+like)[ \t]+you[ \t]+to(?![\p{L}])/iu,
];

/** True when text someone else wrote asks for something (see the header comment). */
export function asksSomething(text: string): boolean {
  return phraseReadings(prepare(text)).some((t) => ASKS.some((re) => re.test(t)));
}

// Consent in the person's own words: "say yes", "accept", "agree", "confirm", "tell her I'm happy to", "I'll", "go
// ahead", "count me in", "I'm in", "I can do".
const CONSENT =
  /(?<![\p{L}'])(?:yes|yep|yeah|sure|ok|okay|agree(?:s|d|ing)?|accept(?:s|ed|ing)?|confirm(?:s|ed|ing)?|approve[sd]?|go[ \t]+ahead|count[ \t]+(?:me|us)[ \t]+in|(?:I|we)(?:'m|[ \t]+am|'re|[ \t]+are)[ \t]+(?:in|happy|glad|keen|up[ \t]+for|interested|available|free)|(?:I|we)(?:'ll|[ \t]+will)(?![ \t]+not)|(?:I|we)[ \t]+(?:can|could)(?!['’]?t|not)(?![\p{L}]))(?![\p{L}])/iu;

/**
 * True when one of the person's own sources (the request's own words, facts or memory; never the profile) gives
 * consent of its own: an affirmative or a consent word (see CONSENT).
 */
export function consentBacked(text: string): boolean {
  return phraseReadings(prepare(text)).some((t) => consentIn(t) || findAffirmatives(t).length > 0);
}

const CONSENT_ALL = new RegExp(CONSENT.source, "giu");
// "don't confirm anything", "do not accept", "never agree": no consent.
const REFUSED_BEFORE = /(?<![\p{L}])(?:not|never|no|don't|dont|do[ \t]+not|n't|without|before)[ \t]+(?:(?:yet|just|ever|to)[ \t]+)?$/iu;

/** True when the text gives consent (CONSENT) that no negation in front takes back. */
function consentIn(text: string): boolean {
  CONSENT_ALL.lastIndex = 0;
  for (const m of text.matchAll(CONSENT_ALL)) {
    if (!REFUSED_BEFORE.test(text.slice(Math.max(0, m.index - 16), m.index))) return true;
  }
  return false;
}
