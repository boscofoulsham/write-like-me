// Relationship claims: phrases that assert shared history between the writer and the reader ("great to meet
// you", "as we discussed", "you mentioned", "a mutual friend suggested I reach out").
//
// Heuristic, documented because it is deliberately simple:
// - A draft phrase is matched by one of the patterns below and given a type (met, discussed, ...).
// - It counts as supported when some source shows that this kind of contact really happened. For each type there
//   is a small evidence pattern, mostly past-tense verbs and "after/following our call" style nouns: "met",
//   "spoke", "chatted", "had a call", "after the meeting" for meetings; "mentioned", "said", "wrote" for "you
//   mentioned"; "introduced", "referred", "mutual" for introductions; "emailed", "sent", "follow-up" for
//   follow-ups. A source that itself contains a relationship phrase of the same type (a thread saying "as we
//   discussed") also counts. "called" is left out on purpose: "a business called X" is far more common in fact
//   sheets than "we called".
// - Known limits: evidence is per source, not per person, so "met Sam" in the facts backs "great to meet you" in a
//   note to Max. Future-tense mentions ("we will meet") mostly do not count because the evidence is past tense, but
//   words such as "sent" or "said" can appear in an unrelated sentence. Hypotheticals in the draft ("it would be
//   great to meet you") are excluded by checking the few words just before the match for "be".

export type RelType =
  | "met"
  | "discussed"
  | "mentioned"
  | "promised"
  | "introduced"
  | "spoke"
  | "contacted"
  | "worked";

interface RelPattern {
  type: RelType;
  re: RegExp;
  /** Rejects a match from the text just before it (kept out of the regex so that no look-behind is unbounded). */
  rejectBefore?: RegExp;
}

// "It would be great to meet you" is a wish, not a claim that a meeting happened.
const HYPOTHETICAL_BEFORE = /\bbe[ \t]{1,3}(?:so[ \t]{1,3}|really[ \t]{1,3})?$/i;

// All patterns start on a fixed word and use bounded, unambiguous quantifiers, so each runs in linear time.
const PATTERNS: readonly RelPattern[] = [
  {
    type: "met",
    rejectBefore: HYPOTHETICAL_BEFORE,
    re: /\b(?:great|lovely|nice|good|brilliant|wonderful|fantastic|a[ \t]+pleasure|a[ \t]+delight|so[ \t]+good|so[ \t]+nice|really[ \t]+good|really[ \t]+nice|really[ \t]+great)[ \t]+(?:to[ \t]+)?(?:meet|meeting|see|seeing|chat|chatting|speak|speaking|talk|talking|catch[ \t]+up|catching[ \t]+up|connect|connecting)(?:[ \t]+(?:with|to))?[ \t]+you\b(?!')/gi,
  },
  { type: "met", re: /\b(?:we|you[ \t]+and[ \t]+I|I)[ \t]+(?:first[ \t]+)?met\b/gi },
  { type: "met", re: /\bwe(?:'ve|[ \t]+have)[ \t]+(?:already[ \t]+)?met\b/gi },
  { type: "met", re: /\b(?:you[ \t]+(?:may|might)[ \t]+)?remember[ \t]+me\b/gi },
  {
    type: "met",
    re: /\b(?:thanks|thank[ \t]+you)(?:[ \t]+(?:so|very))?(?:[ \t]+much)?(?:[ \t]+again)?[ \t]+for[ \t]+(?:meeting|chatting|speaking|talking|the[ \t]+(?:call|chat|meeting|coffee|catch-?[ \t]?up|conversation)|your[ \t]+time[ \t]+(?:yesterday|today|earlier|this[ \t]+(?:morning|afternoon|week)|last[ \t]+\w+|on[ \t]+\w+|at[ \t]+\w+)|taking[ \t]+the[ \t]+time[ \t]+to[ \t]+(?:meet|chat|speak|talk))\b/gi,
  },
  { type: "met", re: /\b(?:I[ \t]+)?(?:really[ \t]+)?enjoyed[ \t]+(?:meeting|chatting|speaking|talking|our[ \t]+(?:call|chat|meeting|coffee|conversation))\b/gi },
  {
    type: "discussed",
    re: /\bas[ \t]+(?:we[ \t]+|you[ \t]+and[ \t]+I[ \t]+|I[ \t]+)?(?:discussed|agreed|talked[ \t]+about|spoke[ \t]+about|mentioned)\b(?![ \t]+(?:above|below))/gi,
  },
  {
    type: "discussed",
    re: /\b(?:per|following|following[ \t]+up[ \t]+on|further[ \t]+to|after|from|re)[ \t]+our[ \t]+(?:call|chat|conversation|discussion|meeting|talk|coffee|catch-?[ \t]?up|exchange|emails?|messages?)\b/gi,
  },
  {
    type: "discussed",
    re: /\b(?:our|the)[ \t]+(?:call|chat|conversation|meeting|coffee)[ \t]+(?:yesterday|earlier|this[ \t]+(?:morning|afternoon|week)|last[ \t]+\w+|on[ \t]+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b/gi,
  },
  { type: "discussed", re: /\bwe[ \t]+(?:discussed|agreed)\b/gi },
  {
    type: "mentioned",
    re: /\b(?:you|as[ \t]+you|like[ \t]+you)[ \t]+(?:mentioned|said|told[ \t]+me|suggested|recommended|noted|were[ \t]+saying|pointed[ \t]+out)\b/gi,
  },
  { type: "promised", re: /\b(?:as[ \t]+promised|as[ \t]+I[ \t]+promised|I[ \t]+promised)\b/gi },
  { type: "introduced", re: /\bmutual[ \t]+(?:friends?|connections?|contacts?|acquaintances?)\b/gi },
  {
    type: "introduced",
    re: /\b(?:suggested|recommended)[ \t]+(?:that[ \t]+)?I[ \t]+(?:reach[ \t]+out|get[ \t]+in[ \t]+touch|contact|email|message|write|speak|connect|drop)\b/gi,
  },
  {
    type: "introduced",
    re: /\b(?:introduced[ \t]+(?:us|me)|put[ \t]+(?:us|me)[ \t]+in[ \t]+touch|passed[ \t]+(?:on|along)[ \t]+your|pointed[ \t]+me[ \t]+(?:to|towards)[ \t]+you|gave[ \t]+me[ \t]+your|referred[ \t]+me|said[ \t]+I[ \t]+should[ \t]+(?:reach|get|contact|email|message|speak))\b/gi,
  },
  { type: "introduced", re: /\bthanks?(?:[ \t]+you)?[ \t]+for[ \t]+the[ \t]+(?:intro|introduction)\b/gi },
  {
    type: "spoke",
    re: /\b(?:since|when|the[ \t]+last[ \t]+time|last[ \t]+time)[ \t]+we[ \t]+(?:last[ \t]+)?(?:spoke|talked|chatted|met|caught[ \t]+up)\b/gi,
  },
  { type: "spoke", re: /\bwe[ \t]+(?:spoke|talked|chatted|caught[ \t]+up)\b/gi },
  {
    type: "contacted",
    re: /\b(?:following[ \t]+up[ \t]+(?:on|from)[ \t]+my|just[ \t]+following[ \t]+up|circling[ \t]+back|bumping[ \t]+this|my[ \t]+(?:last|previous|earlier)[ \t]+(?:email|message|note|mail|dm)|I[ \t]+(?:reached[ \t]+out|emailed|messaged|wrote)[ \t]+(?:to[ \t]+you[ \t]+)?(?:last|a[ \t]+few|earlier|on|recently))\b/gi,
  },
  {
    type: "worked",
    re: /\b(?:we[ \t]+(?:worked|studied|played)[ \t]+together|when[ \t]+we[ \t]+were[ \t]+(?:at|in)[ \t]+\w+[ \t]+together|(?:my|your)[ \t]+(?:old|former)[ \t]+(?:colleague|boss|manager|teammate|classmate))\b/gi,
  },
];

const PAST_CONTACT = String.raw`\b(?:met|spoke|spoken|chatted|talked|caught\s+up|had\s+(?:a|an|our|the|their)\s+(?:call|chat|meeting|coffee|conversation|catch-?\s?up|intro\s+call)|(?:after|following|from|during|since)\s+(?:the|our|their|your|a|an|last|his|her)\s+(?:call|chat|meeting|coffee|conversation|catch-?\s?up|event|conference|meetup|summit|interview|session)|(?:call|chat|meeting|coffee|conversation|catch-?\s?up)\s+(?:yesterday|earlier|this\s+morning|last\s+\w+|on\s+\w+day)|know\s+each\s+other|have\s+met|'ve\s+met)\b`;

const EVIDENCE: Readonly<Record<RelType, RegExp>> = {
  met: new RegExp(PAST_CONTACT, "i"),
  spoke: new RegExp(PAST_CONTACT, "i"),
  discussed: new RegExp(`${PAST_CONTACT}|\\b(?:discussed|agreed)\\b`, "i"),
  mentioned:
    /\b(?:mentioned|said|says|told|asked|asks|wrote|writes|suggested|recommended|noted|replied|explained|shared)\b/i,
  promised: /\b(?:promised|agreed\s+to|offered\s+to|said\s+\w+\s+would|committed\s+to|owes?)\b/i,
  introduced:
    /\b(?:introduced|intro|introduction|referred|referral|mutual|suggested|recommended|put\s+\w+\s+in\s+touch|connected\s+us)\b/i,
  contacted:
    /\b(?:emailed|messaged|sent|wrote|applied|previous|follow-?\s?up|following\s+up|chase|chaser|reminder|no\s+reply|not\s+replied|hasn't\s+replied|haven't\s+heard|bump)\b/i,
  worked: /\b(?:worked\s+(?:with|together|alongside)|colleagues?|teammates?|former|used\s+to\s+work)\b/i,
};

export interface RelMatch {
  type: RelType;
  start: number;
  end: number;
}

/** Every relationship phrase in the text, earliest first, overlapping matches dropped. */
export function findRelationships(text: string): RelMatch[] {
  const all: RelMatch[] = [];
  for (const p of PATTERNS) {
    p.re.lastIndex = 0;
    for (const m of text.matchAll(p.re)) {
      if (p.rejectBefore && p.rejectBefore.test(text.slice(Math.max(0, m.index - 20), m.index))) continue;
      all.push({ type: p.type, start: m.index, end: m.index + m[0].length });
    }
  }
  all.sort((a, b) => a.start - b.start || b.end - a.end);
  const out: RelMatch[] = [];
  let lastEnd = -1;
  for (const r of all) {
    if (r.start < lastEnd) continue;
    out.push(r);
    lastEnd = r.end;
  }
  return out;
}

/** The relationship types a source shows evidence for. */
export function relationshipEvidence(text: string): Set<RelType> {
  const out = new Set<RelType>();
  for (const [type, re] of Object.entries(EVIDENCE) as [RelType, RegExp][]) {
    if (re.test(text)) out.add(type);
  }
  for (const r of findRelationships(text)) out.add(r.type);
  return out;
}
