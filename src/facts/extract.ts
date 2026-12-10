// Claim extraction: pulls every checkable claim out of a piece of text.
//
// The text is first prepared (curly quotes, non-breaking spaces and en dashes folded, format characters and
// variation selectors dropped, lookalike letters folded; see normalise.ts). Extractors then run in a fixed priority
// order and each one marks the characters it claims, so a later extractor never re-reads them: placeholders and
// idioms, greeting names, links and emails (found anywhere, also inside markup and on the reading with character
// references decoded; a host on any top-level domain when a path follows it, see RE.urlBare), crypto wallet
// addresses, money, percentages, phone numbers, dates, reference codes ("PAYREF-77812"), numbers, commitment phrases
// and offers, proper nouns. Relationship phrases run last and may overlap the others ("Max suggested I reach out" is
// both a name and a relationship claim). Phrases are read on the text as written, on its flat reading and on its
// markup reading (see phraseUnion).
// In a draft, every word prepare folded from lookalike letters ("pаy" with a Cyrillic "а") is also a claim of kind
// "lookalike" that no source backs: a person does not type one, so it is reported.
//
// Every regex here is anchored on a fixed character class or word, uses bounded or unambiguous quantifiers and
// only fixed-width look-behinds, so extraction is linear in the length of the text. Look-behinds that would need
// to scan back an unbounded distance are done in code over a short slice instead.

import type { Claim, ClaimKind } from "../types.ts";
import {
  ABBREVIATIONS,
  MAGNITUDE_WORDS,
  MULTIPLIER_VERBS,
  NAME_CONNECTORS,
  NUMBER_UNIT_SUFFIXES,
  NUMBER_WORDS,
  ORDINAL_WORDS,
  PERSON_VERBS_AFTER_NAME,
  STOPWORDS,
  URL_TLDS,
} from "./lexicon.ts";
import {
  WORD_RE,
  currencyCode,
  fullYear,
  hasMagnitudeWord,
  magnitude,
  monthIndex,
  normaliseEmail,
  normaliseNameToken,
  normaliseUrl,
  numberKey,
  originalSlice,
  parseDigits,
  decodedSpan,
  flatSpan,
  markupSpan,
  joinedSpan,
  parseNumberWords,
  prepare,
  relativeKey,
  timeKey,
  weekdayIndex,
  type Prepared,
} from "./normalise.ts";
import { domainToASCII } from "node:url";
import { findCommitments, type CommitmentKey } from "./commitment.ts";
import { findOffers } from "./offer.ts";
import { findRelationships, type RelType } from "./relationship.ts";
import { TOP_LEVEL_DOMAINS } from "./tlds.ts";

// ---------------------------------------------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------------------------------------------

/** The normalised value of a claim, used both to compare claims with sources and to deduplicate them. */
export type Norm =
  | { t: "num"; value: number }
  | { t: "rank"; value: number }
  | { t: "mult"; value: number }
  | { t: "vague"; word: string }
  | { t: "money"; value: number; currency: string | null }
  | { t: "pct"; value: number }
  | { t: "date"; day?: number; month?: number; year?: number }
  | { t: "weekday"; weekday: number }
  | { t: "rel-date"; phrase: string; weekday?: number }
  | { t: "time"; key: string }
  | { t: "quarter"; q: string; year?: number }
  | { t: "year-range"; from: number; to: number }
  | { t: "url"; value: string }
  | { t: "email"; value: string }
  | { t: "name"; tokens: string[] }
  | { t: "relationship"; type: RelType; phrase: string }
  // A bank sort code ("20-45-77") or an IBAN, kept whole so it is one claim; value is its digits (a sort code) or
  // its letters and digits without spaces (an IBAN).
  | { t: "ident"; value: string }
  // A phone number, kept whole so it is one claim; value is its digits, a UK "+44" folded to "0".
  | { t: "phone"; value: string }
  // A commitment phrase ("as agreed", "I'll pay"): see commitment.ts.
  | { t: "commitment"; key: CommitmentKey }
  // An offer or promise to do something later ("I'll send it over", "happy to go through it"): see offer.ts. key is
  // the verb group, object the content words after the verb ([] for "it" or nothing). partTexts and partIndexes
  // say where each listed part of the object is written in the original text ("the cap table"), for messages only.
  | { t: "offer"; key: string; object: string[]; partTexts?: string[]; partIndexes?: number[] }
  // A word written with lookalike letters from another alphabet ("pаy" with a Cyrillic "а"): see confusables.ts.
  // word is the word as folded to Latin. No source ever backs one.
  | { t: "lookalike"; word: string };

/** A claim with its span in the prepared text and its normalised value. */
export interface Detailed {
  kind: ClaimKind;
  start: number;
  end: number;
  norm: Norm;
}

/**
 * draft: the text being checked; small number words ("five") and pronoun "one" are not claims.
 * source: text that may back claims; every number is collected, and names and relationships are left to the
 * checker's own indexes.
 */
export type Mode = "draft" | "source";

export interface Extraction {
  prepared: Prepared;
  items: Detailed[];
}

export function normKey(n: Norm): string {
  switch (n.t) {
    case "num":
    case "rank":
    case "mult":
    case "pct":
      return `${n.t}:${numberKey(n.value)}`;
    case "vague":
      return `vague:${n.word}`;
    case "money":
      return `money:${numberKey(n.value)}:${n.currency ?? "?"}`;
    case "date":
      return `date:d${n.day ?? ""}m${n.month ?? ""}y${n.year ?? ""}`;
    case "weekday":
      return `weekday:${n.weekday}`;
    case "rel-date":
      return `rel:${n.phrase}`;
    case "time":
      return `time:${n.key}`;
    case "quarter":
      return `quarter:${n.q}:${n.year ?? ""}`;
    case "year-range":
      return `years:${n.from}-${n.to}`;
    case "url":
      return `url:${n.value}`;
    case "email":
      return `email:${n.value}`;
    case "name":
      return `name:${n.tokens.join(" ")}`;
    case "relationship":
      return `relationship:${n.type}:${n.phrase}`;
    case "ident":
      return `ident:${n.value}`;
    case "phone":
      return `phone:${n.value}`;
    case "commitment":
      return `commitment:${n.key}`;
    case "offer":
      return `offer:${n.key}:${n.object.join(" ")}`;
    case "lookalike":
      return `lookalike:${n.word}`;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Regex building blocks
// ---------------------------------------------------------------------------------------------------------------

const NUM = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?`;

// Number words, longest first so that "seventeen" is tried before "seven".
const W = [...NUMBER_WORDS.keys(), ...MAGNITUDE_WORDS.keys()].sort((a, b) => b.length - a.length).join("|");
const PHRASE = String.raw`(?:an?[ \t]+)?(?:${W})\b(?:(?:[ \t]+and[ \t]+|[ \t]*-[ \t]*|[ \t]+)(?:${W})\b){0,8}`;

const MON = String.raw`(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:tember|t)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)`;
const DAY = String.raw`(?:3[01]|[12]\d|0?[1-9])`;
const ORD = String.raw`(?:st|nd|rd|th)?`;
const YEAR = String.raw`(?:19|20)\d{2}`;

// Nouns that make "first in ..." or "top of ..." a ranking.
const CTX = String.raw`(?:years?|class|cohort|intake|categor(?:y|ies)|charts?|league|leaderboards?|rankings?|exams?|country|world|region|store|competition|race|division|school|university|college|department|batch|market|uk|us|europe|search|results|tables?)`;
const FILL = String.raw`(?:[\p{L}\p{N}'-]+[ \t]+){0,3}?`;
const DETS = String.raw`(?:(?:my|his|her|their|our|the|its|this|that|your)[ \t]+)?`;

const LABEL = String.raw`[\p{L}\p{N}][\p{L}\p{N}\p{M}-]{0,62}`;
const HOST_SHAPE = String.raw`(?<host>(?:${LABEL}\.){1,8}(?<tld>xn--[a-z0-9-]{1,59}|\p{L}[\p{L}\p{M}]{1,23}))(?<port>:\d{1,5})?(?<path>[/?#][^\s<>"'\x60]{0,2048})?`;

const RE = {
  placeholder: /\{[^{}\n]{0,80}\}/g,
  idiom: /(?<![\p{L}\p{N}])(?:24\/7|1:1|1-1|1-on-1|1-to-1|9-5|9-to-5|9 to 5|one-on-one|one-to-one)(?![\p{L}\p{N}])/giu,
  greeting:
    /^[ \t]*(?:[Hh]i|[Hh]ey|[Hh]ello|[Dd]ear|[Hh]iya|[Hh]eya|[Hh]owdy|[Mm]orning|[Gg]ood[ \t]+(?:[Mm]orning|[Aa]fternoon|[Ee]vening)|[Aa]fternoon|[Ee]vening)(?:[ \t]+|[ \t]*,[ \t]*)(?<name>\p{Lu}[\p{L}\p{M}'-]*(?:[ \t]+\p{Lu}[\p{L}\p{M}'-]*){0,2})/dgmu,
  // Links and addresses are found anywhere in the text, not per word, so one stuck to markup is still found:
  // "[here](https://pay.example.io)", '<a href="https://x.example.io">', "see:https://...", "mailto:ops@example.com".
  urlScheme: /(?:https?|ftp):\/\/[^\s<>"'`]{1,2048}/giu,
  urlWww: /(?<![\p{L}\p{N}_.@/-])www\.[^\s<>"'`]{1,2048}/giu,
  // A host with no scheme: labels (Unicode ones too), a top-level domain of 2 to 24 letters or an "xn--" one, then an
  // optional port and path. Whether it is a link is decided in code (hostIsLink): any such host followed by a path,
  // "?", "#" or a port is one ("events-portal.top/register", "evil.example/x"), unless its "top-level domain" is a
  // file extension no registry uses ("notes.txt/ok"); with nothing after it, the top-level domain must be a real one
  // (TOP_LEVEL_DOMAINS: "secure-forms.ru", "abc.onion").
  urlBare: new RegExp(String.raw`(?<![\p{L}\p{N}\p{M}_.@/-])${HOST_SHAPE}(?![\p{L}\p{N}\p{M}_@-])`, "giu"),
  // A protocol-relative link ('<a href="//evil.example/x">'): any top-level domain of letters.
  urlProtocolRelative: new RegExp(String.raw`(?<![\p{L}\p{N}_:/])//${HOST_SHAPE}(?![\p{L}\p{N}\p{M}_@-])`, "giu"),
  // An address, with or without a top-level domain ("ops@evil-pay" is one too).
  email: /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]{1,64}@[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,62}[\p{L}\p{N}])?(?:\.[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,62}[\p{L}\p{N}])?){0,8}(?![\p{L}\p{N}_@-])/gu,
  // A "tel:" link: its number is a phone number, whatever its length.
  tel: /(?<![\p{L}\p{N}])tel:(?<num>\+?\d[\d().-]{0,30}\d)/giu,
  // Crypto wallet addresses: Bitcoin bech32 ("bc1q..."), Ethereum ("0x" and 40 hex digits) and base58 ("1..." or
  // "3...", 26 to 35 characters with capitals, small letters and digits). See extractWallets.
  walletBech32: /(?<![\p{L}\p{N}_])(?:bc1|tb1)[ac-hj-np-z02-9]{11,87}(?![\p{L}\p{N}_])/giu,
  walletEth: /(?<![\p{L}\p{N}_])0x[0-9a-fA-F]{40}(?![\p{L}\p{N}_])/gu,
  walletBase58: /(?<![\p{L}\p{N}_])[13][1-9A-HJ-NP-Za-km-z]{25,34}(?![\p{L}\p{N}_])/gu,

  moneyPre: new RegExp(
    String.raw`(?<![\p{L}\p{N}_])(?<pre>US\$|AU\$|A\$|CA\$|C\$|NZ\$|[\u00A3$\u20AC\u00A5]|(?:GBP|USD|EUR|AUD|CAD|JPY|NZD)[ \t]?)(?<num>${NUM})(?:(?<magS>k|mn|m|bn|b)(?![\p{L}\p{N}])|[ \t]?(?<magW>thousand|million|billion|trillion|grand)\b)?`,
    "giu",
  ),
  moneySuf: new RegExp(
    String.raw`(?<![\p{L}\p{N}_.,\u00A3$\u20AC\u00A5])(?<num>${NUM})(?:(?<magS>k|mn|m|bn|b)|[ \t]?(?<magW>thousand|million|billion|trillion))?[ \t]?(?<cur>USD|GBP|EUR|AUD|CAD|JPY|NZD|pounds?|quid|dollars?|euros?|grand|sterling)\b`,
    "giu",
  ),
  moneyWords: new RegExp(
    String.raw`(?<![\p{L}\p{N}])(?<words>${PHRASE})[ \t]+(?<cur>pounds?|quid|dollars?|euros?|grand)\b`,
    "giu",
  ),
  pctDigits: new RegExp(
    String.raw`(?<![\p{L}\p{N}_.,])(?<num>${NUM})[ \t]?(?:%|(?:percent|per[ \t]?cent|pct)\b)`,
    "giu",
  ),
  pctWords: new RegExp(String.raw`(?<![\p{L}\p{N}])(?<words>${PHRASE})[ \t]+(?:percent|per[ \t]?cent)\b`, "giu"),

  dateIso: /(?<![\p{N}/.-])(?<y>(?:19|20)\d{2})-(?<m>1[0-2]|0?[1-9])-(?<d>3[01]|[12]\d|0?[1-9])(?![\p{N}])/gu,
  dateNum: /(?<![\p{N}/.:-])(?<a>\d{1,2})(?<sep>[/.-])(?<b>\d{1,2})\k<sep>(?<y>\d{4}|\d{2})(?![\p{N}])/gu,
  dateSlash: /(?<![\p{N}/.:-])(?<a>\d{1,2})\/(?<b>\d{1,2})(?![\p{N}/])/gu,
  // Month names match in any case ("14 jan" in an all-lowercase style); see ambiguousMonthOk for "may" and "march".
  dateDayMon: new RegExp(
    String.raw`(?<![\p{L}\p{N}])(?<d>${DAY})${ORD}[ \t]+(?:of[ \t]+)?(?<mon>${MON})(?![\p{L}])\.?(?:,?[ \t]+(?<y>${YEAR})(?![\p{N}]))?`,
    "giu",
  ),
  dateMonDay: new RegExp(
    String.raw`(?<![\p{L}])(?<mon>${MON})\.?[ \t]+(?<d>${DAY})${ORD}(?![\p{L}\p{N}])(?:,?[ \t]+(?<y>${YEAR})(?![\p{N}]))?`,
    "giu",
  ),
  dateMonYear: new RegExp(String.raw`(?<![\p{L}])(?<mon>${MON})\.?,?[ \t]+(?<y>${YEAR})(?![\p{N}])`, "giu"),
  dateRel: new RegExp(
    String.raw`(?<![\p{L}\p{N}])(?:(?:next|last|this|coming|past|previous)[ \t]+(?:week(?:end)?|month|year|quarter|term|semester|summer|spring|autumn|fall|winter|morning|afternoon|evening|night|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|(?:earlier|later)[ \t]+(?:today|this[ \t]+(?:week|month|year|morning|afternoon))|today|tonight|tomorrow|yesterday|the[ \t]+other[ \t]+day|over[ \t]+the[ \t]+weekend|(?:in|within)[ \t]+(?:a[ \t]+few|a[ \t]+couple[ \t]+of|an?|\d{1,3}|${W})[ \t]+(?:days?|weeks?|months?|years?|hours?)|(?:a[ \t]+few|a[ \t]+couple[ \t]+of|several|an?|\d{1,3}|${W})[ \t]+(?:days?|weeks?|months?|years?)[ \t]+ago|(?:end|start|beginning)[ \t]+of[ \t]+(?:the[ \t]+|this[ \t]+|next[ \t]+)?(?:day|week|month|year|quarter)|eod|eow|eom)(?![\p{L}])`,
    "giu",
  ),
  timeColon: /(?<![\p{N}:.])(?<h>2[0-3]|[01]?\d):(?<mi>[0-5]\d)(?:[ \t]?(?<ap>[ap]\.m\.|[ap]m)(?![\p{L}]))?(?![\p{N}])/giu,
  timeAmPm: /(?<![\p{N}:.])(?<h>1[0-2]|0?[1-9])(?:\.(?<mi>[0-5]\d))?[ \t]?(?<ap>[ap]\.m\.|[ap]m)(?![\p{L}])/giu,
  timeWord: /\b(?:noon|midday|midnight)\b/gi,
  quarter: /(?<![\p{L}\p{N}])(?<q>[QH][1-4])(?:[ \t]+(?<y>(?:19|20)\d{2}))?(?![\p{L}\p{N}])/gu,
  yearRange: /(?<![\p{L}\p{N}_.,\u00A3$\u20AC\u00A5#/:])(?<y1>(?:19|20)\d{2})[ \t]?[-/][ \t]?(?<y2>(?:19|20)\d{2}|\d{2})(?![\p{N}])/gu,
  weekday: /(?<![\p{L}])(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)s?(?![\p{L}])/giu,
  // Any case, but "march" in lowercase on its own is the verb and is skipped in extractDates.
  month: /(?<![\p{L}])(?:January|February|March|April|June|July|August|September|October|November|December)(?![\p{L}])/giu,
  monthMay:
    /(?<![\p{L}])(?:[Ii]n|[Bb]y|[Ss]ince|[Uu]ntil|[Tt]ill|[Oo]f|[Ee]arly|[Ll]ate|[Mm]id|[Ff]rom|[Tt]hrough|[Dd]uring|[Tt]his|[Nn]ext|[Ll]ast|[Bb]efore|[Aa]fter|[Ee]nd|[Ss]tart)[ \t-](?<mon>May)(?![\p{L}])/dgu,
  // A day of the month as an ordinal after a weekday ("Tuesday 15th", "Tue the 3rd") or after "the" ("the 15th
  // works"); see dayAfterTheOk for "the".
  dayAfterWeekday:
    /(?<![\p{L}])(?<w>(?:mon|tues|wednes|thurs|fri|satur|sun)day|mon|tues?|wed|thu(?:rs?)?|fri|sat|sun)\.?,?[ \t]+(?:the[ \t]+)?(?<d>3[01]|[12]\d|0?[1-9])(?:st|nd|rd|th)(?![\p{L}\p{N}])/dgiu,
  dayAfterThe: /(?<![\p{L}])the[ \t]+(?<d>3[01]|[12]\d|0?[1-9])(?:st|nd|rd|th)(?![\p{L}\p{N}])/dgiu,
  // A phone number: international ("+44 ...") or national ("0...") UK forms, "(0161) 496 0000", "555-123-4567". See extractPhones.
  phone: /(?<![\p{L}\p{N}_.,/:+-])(?:\+|\(?0)[\d \t().-]{8,20}\d(?![\p{N}])/gu,
  phoneUs: /(?<![\p{L}\p{N}_.,/:+-])(?:\(\d{3}\)[ \t]?|\d{3}[.-])\d{3}[ \t.-]\d{4}(?![\p{N}])/gu,
  year: /(?<![\p{L}\p{N}_.,\u00A3$\u20AC\u00A5#/:'])(?<!\p{L}-)(?<y>(?:19|20)\d{2})s?(?![\p{L}\p{N}%]|[.,]\d)/gu,

  rankFirst: new RegExp(
    String.raw`(?<![\p{L}\p{N}])(?:first|1st)[ \t]+(?:in|on|across|out[ \t]+of|among)[ \t]+${DETS}${FILL}${CTX}(?![\p{L}])`,
    "giu",
  ),
  rankVerb:
    /\b(?:came|come|comes|coming|finished|finishing|placed|placing|ranked|ranking|rated|landed)[ \t]+(?:in[ \t]+)?(?<o>first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th)(?![\p{L}\p{N}])/giu,
  rankPlace: /(?<![\p{L}\p{N}])(?<o>first|1st|second|2nd|third|3rd)[ \t-]+(?:place|prize|position|spot)(?![\p{L}])/giu,
  rankHash: /(?<![\p{L}\p{N}&])#[ \t]?(?<n>\d{1,4})(?![\p{N}])/gu,
  rankNumber: /\b(?:[Nn]umber[ \t]?(?<n>\d{1,3}|one)|No\.[ \t]?(?<m>\d{1,3}))(?![\p{L}\p{N}])/gu,
  rankTop: new RegExp(
    String.raw`\btop[ \t]+of[ \t]+${DETS}${FILL}${CTX}(?![\p{L}])|\btop[ \t-](?:spot|place|position|ranked|rank)(?![\p{L}])`,
    "giu",
  ),

  multDigit: /(?<![\p{L}\p{N}_.,])(?<n>\d+(?:\.\d+)?)[ \t]?[x\u00D7](?![\p{L}\p{N}])/giu,
  multFold: new RegExp(String.raw`(?<![\p{L}\p{N}_.,])(?<n>\d+(?:\.\d+)?|${W})[ \t-]?fold(?![\p{L}])`, "giu"),
  multVerb: /\b(?:doubled|doubling|tripled|tripling|trebled|quadrupled|quadrupling)\b/gi,
  multTimes: new RegExp(String.raw`(?<![\p{L}\p{N}_.,])(?<n>\d+(?:\.\d+)?|${W})[ \t]+times(?![\p{L}])`, "giu"),
  vague: /\b(?:dozens|hundreds|thousands|millions|billions)\b/gi,
  // A UK sort code: three pairs of digits joined by hyphens. A valid dd-mm-yy date was already taken as a date.
  sortCode: /(?<![\p{L}\p{N}_.,/:-])\d{2}-\d{2}-\d{2}(?![\p{L}\p{N}]|-\d)/gu,
  // An IBAN, written whole or in groups of four: "GB29 NWBK 6016 1331 9268 19". See extractIbans for the checks.
  iban: /(?<![\p{L}\p{N}_.@/-])[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){2,7}(?:[ ]?[A-Z0-9]{1,3})?(?![\p{L}\p{N}_@])/gu,
  // A reference code: capital letters and digits, in up to five parts joined by "-" or "/" ("PAYREF-77812",
  // "INV/2026/0042", "BA2490"). See extractRefCodes for the checks.
  refCode: /(?<![\p{L}\p{N}_.@/-])[A-Z0-9]{1,24}(?:[-/][A-Z0-9]{1,24}){0,4}(?![\p{L}\p{N}_@]|[-/][\p{L}\p{N}])/gu,
  numWords: new RegExp(String.raw`(?<![\p{L}\p{N}])${PHRASE}`, "giu"),
  numDigits: new RegExp(
    String.raw`(?<![\p{L}\p{N}_.,#\u00A3$\u20AC\u00A5/:@'])(?<!\p{L}-)(?<num>${NUM})(?<suf>\p{L}{1,6})?(?<plus>\+)?(?![\p{L}\p{N}])`,
    "gu",
  ),
};

// Words before "first in ..." that make it a degree class ("a first in Economics"), not a rank.
const NOT_RANK_BEFORE = /\b(?:a|double|upper|lower|starred|congratulatory)[ \t]{1,3}$/i;
// Words before "number N" that make it an identifier, not a rank.
const NOT_RANK_NUMBER_BEFORE = /\b(?:phone|mobile|contact|account|reference|ref|order|tracking|case|ticket|room|flat|house|bus|route|serial|version|page)[ \t]{1,3}$/i;
// Words after "number one" that make it an idiom.
const NOT_RANK_NUMBER_AFTER = /^[ \t]{1,3}(?:priority|fan|fans|thing|reason|rule|question|goal|concern|choice|pick|tip|mistake|request)\b/i;
// Sentence-start words that are almost always ordinary words even when another capitalised word follows.
const COMMON_STARTER = /^(?:\p{L}+ly|\p{L}+ing|\p{L}+ed)$/u;

// Month words that are also common verbs when not capitalised ("these 3 may help", "we march 14 miles").
const AMBIGUOUS_MONTHS: ReadonlySet<string> = new Set(["may", "march"]);
// A weekday (full or short) or a date preposition just before a date ("thursday 14 may", "on may 14").
const DATE_LEAD =
  /(?<![\p{L}])(?:(?:mon|tues|wednes|thurs|fri|satur|sun)days?|mon|tues?|wed|thu(?:rs?)?|fri|sat|sun|on|by|in|until|till|from|since|before|after|of|through|during|early|late|mid|end|start|this|next|last)\.?,?[ \t]+$/iu;
// What may follow a date: the end of the text or line, punctuation or a digit, or a linking word ("14 may at 6pm").
const DATE_TRAIL = /[ \t]*(?:$|\n|[^\p{L}\s])|[ \t]+(?:at|from|to|until|till|and|or|through|onwards?|works?|suits?|is|was|then)(?![\p{L}])/uy;
// What may follow "the 15th" for it to be a date: the end of the text, punctuation other than a hyphen, or a linking
// word or verb ("the 15th works", "the 15th of next month"). Not a noun: "the 15th floor", "the 3rd time".
const DAY_TRAIL =
  /[ \t]*(?:$|\n|[^\p{L}\s-])|[ \t]+(?:at|from|to|until|till|and|or|through|onwards?|works?|suits?|is|isn't|was|then|of|would|could|should|might|will|won't|if|please|instead|too|ok|okay|good|fine|perfect|sounds|looks|but|so|we|i|you|still|again)(?![\p{L}])/uy;
// A short weekday right before a dated day: "Sat 14 Jan", "thu, 3 dec".
const WEEKDAY_SHORT_BEFORE = /(?<![\p{L}\p{N}])(?<w>mon|tues?|wed|thu(?:rs?)?|fri|sat|sun)\.?,?[ \t]+$/iu;
// Words before a lowercase "sat" or "sun" that make it the verb or the star ("I sat 14 exams", "the sun").
const NOT_WEEKDAY_BEFORE = /(?<![\p{L}])(?:i|we|you|they|he|she|it|who|the|a)[ \t]+$/iu;

/**
 * True unless the month word is a lowercase "may" or "march" that reads as a verb. Such a word counts as a month only
 * after a weekday or a date preposition, or when the date is followed by nothing but punctuation, a time or a linking
 * word. "May" or "March" with a capital letter next to a day or year is always a month.
 */
function ambiguousMonthOk(text: string, mon: string, start: number, end: number): boolean {
  if (!AMBIGUOUS_MONTHS.has(mon) || text[end - 1] === ".") return true;
  if (DATE_LEAD.test(before(text, start))) return true;
  DATE_TRAIL.lastIndex = end;
  return DATE_TRAIL.test(text);
}

// ---------------------------------------------------------------------------------------------------------------
// Extraction state
// ---------------------------------------------------------------------------------------------------------------

interface State {
  prepared: Prepared;
  text: string;
  occupied: Uint8Array;
  items: Detailed[];
  mode: Mode;
}

function isFree(st: State, start: number, end: number): boolean {
  for (let i = start; i < end; i++) if (st.occupied[i]) return false;
  return true;
}

function occupy(st: State, start: number, end: number): void {
  st.occupied.fill(1, start, end);
}

/** Adds a claim when its span is free, and marks the span taken. */
function add(st: State, kind: ClaimKind, start: number, end: number, norm: Norm): boolean {
  if (end <= start || !isFree(st, start, end)) return false;
  occupy(st, start, end);
  st.items.push({ kind, start, end, norm });
  return true;
}

function each(re: RegExp, text: string, fn: (m: RegExpExecArray) => void): void {
  re.lastIndex = 0;
  for (const m of text.matchAll(re)) fn(m as RegExpExecArray);
}

function before(text: string, index: number, n = 24): string {
  return text.slice(Math.max(0, index - n), index);
}

// ---------------------------------------------------------------------------------------------------------------
// Extractors
// ---------------------------------------------------------------------------------------------------------------

function maskPlaceholders(st: State): void {
  each(RE.placeholder, st.text, (m) => occupy(st, m.index, m.index + m[0].length));
  each(RE.idiom, st.text, (m) => occupy(st, m.index, m.index + m[0].length));
}

/** A link without what writing puts after it: closing punctuation, and a bracket the link did not open. */
function trimLink(raw: string): string {
  let s = raw;
  for (;;) {
    const last = s[s.length - 1];
    if (last === undefined) return s;
    if (".,;:!?*_~'\"".includes(last)) {
      s = s.slice(0, -1);
      continue;
    }
    const open = last === ")" ? "(" : last === "]" ? "[" : last === "}" ? "{" : null;
    if (open !== null && s.split(open).length <= s.split(last).length - 1) {
      s = s.slice(0, -1);
      continue;
    }
    return s;
  }
}

// File extensions: a "host" ending in one of these is a file name ("notes.txt/ok", "deck.pdf"), not a link, unless the
// extension is also a real top-level domain and a path follows ("setup.zip/x"); with nothing after it, even a real one
// ("README.md", "script.py", "clip.mov", "setup.zip") reads as a file name.
const FILE_EXTENSIONS: ReadonlySet<string> = new Set(
  (
    "txt md markdown rst pdf doc docx dot dotx odt rtf pages xls xlsx xlsm xlsb ods numbers csv tsv ppt pptx odp key " +
    "json jsonl yml yaml xml toml ini cfg conf env lock log ts tsx mts cts js jsx mjs cjs py pyc ipynb rb go rs java kt " +
    "kts swift c h cc cpp cxx hpp cs fs vb php pl pm lua r sh bash zsh fish ps1 bat cmd sql db sqlite psd ai sketch fig " +
    "png jpg jpeg gif svg webp heic bmp tif tiff ico raw mp3 mp4 m4a m4v mov avi mkv wav flac ogg webm zip tar gz tgz " +
    "bz2 xz rar 7z dmg iso exe msi apk ipa deb rpm bin dat bak tmp swp html htm xhtml css scss sass less vue svelte " +
    "eml msg ics vcf epub mobi pem crt cer der p12 pfx asc gpg sig whl jar war class o so dll dylib wasm map"
  ).split(" "),
);
// Kept as links whatever FILE_EXTENSIONS says: top-level domains people use for sites far more than as file types.
const SITE_TLDS: ReadonlySet<string> = new Set(URL_TLDS.split("|"));
// Scripts written without spaces between words: there a full stop between two words ("\u4F60\u597D\u3002\u4E16\u754C")
// is not a host.
const NO_SPACE_SCRIPT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u;

/** The top-level domain in its ASCII ("xn--") form, lowercase; "" when it cannot be converted. */
function asciiTld(tld: string): string {
  const t = tld.toLowerCase();
  if (/^[a-z0-9-]+$/.test(t)) return t;
  const ascii = domainToASCII(`x.${t}`);
  return ascii === "" ? "" : (ascii.split(".").pop() ?? "");
}

/**
 * Whether a host found by RE.urlBare or RE.urlProtocolRelative is a link. `after` is true when a path, "?", "#" or a
 * port follows it (after trimming closing punctuation). See RE.urlBare.
 */
function hostIsLink(host: string, tld: string, after: boolean, protocolRelative: boolean, linkContext = false): boolean {
  const t = asciiTld(tld);
  if (t === "") return false;
  const real = TOP_LEVEL_DOMAINS.has(t);
  // A real top-level domain that is also a file extension (".zip", ".mov", ".sh") is a site when the words before it
  // say so ("register at evilreg.zip", "visit", "go to", "via"; see LINK_CONTEXT).
  const site = SITE_TLDS.has(t) || !FILE_EXTENSIONS.has(t) || (real && linkContext);
  // A capitalised word after a full stop with no space is a missed space between sentences ("it.Now", "this.Is",
  // "Q3.Revenue/headcount"), not a top-level domain, unless it is a common one ("Gmail.Com").
  const sentenceStart = /^\p{Lu}\p{Ll}+$/u.test(tld) && !SITE_TLDS.has(t);
  if (after || protocolRelative) {
    if (real) return site || after;
    return !sentenceStart && site && (/^[a-z]{2,24}$/.test(t) || t.startsWith("xn--"));
  }
  if (!real || !site) return false;
  if (sentenceStart && host.indexOf(".") === host.length - tld.length - 1) return false;
  return !NO_SPACE_SCRIPT.test(host);
}

// Words that make the host after them a site, not a file name: "register at evilreg.zip", "visit", "go to", "via".
const LINK_CONTEXT =
  /(?<![\p{L}])(?:at|visit|visiting|go[ \t]+to|goto|head[ \t]+(?:over[ \t]+)?to|via|register[ \t]+(?:at|on|via)|sign[ \t]+up[ \t]+(?:at|on|via)|log[ \t]?in[ \t]+(?:at|on|via)|browse[ \t]+to|check[ \t]+out|website|site|link|url)[ \t:]+$/iu;

function extractLinks(st: State): void {
  const p = st.prepared;
  // Every pass runs on the prepared text and, when it differs, on its decoded reading ("https&#58;//evil.example"),
  // with spans mapped back to the prepared text.
  const readings: [string, (s: number, e: number) => [number, number]][] = [[st.text, (s, e) => [s, e]]];
  if (p.decoded !== p.text) readings.push([p.decoded, (s, e) => decodedSpan(p, s, e)]);
  // Each pass reads every reading before the next pass starts, so "https&#58;//evil.example" is read whole by the scheme
  // pass on the decoded reading before the protocol-relative pass could take its "//evil.example" part.
  const pass = (re: RegExp, fn: (m: RegExpExecArray, span: (s: number, e: number) => [number, number]) => void): void => {
    for (const [text, span] of readings) each(re, text, (m) => fn(m, span));
  };
  const addUrl = (span: (s: number, e: number) => [number, number], index: number, body: string): void => {
    const [s, e] = span(index, index + body.length);
    add(st, "url", s, e, { t: "url", value: normaliseUrl(body) });
  };
  const url = (m: RegExpExecArray, span: (s: number, e: number) => [number, number]): void => {
    const body = trimLink(m[0]);
    if (body.length === 0 || !/[.\p{L}]/u.test(body.replace(/^[a-z]+:\/\//i, ""))) return;
    addUrl(span, m.index, body);
  };
  const host =
    (protocolRelative: boolean) =>
    (m: RegExpExecArray, span: (s: number, e: number) => [number, number]): void => {
      const body = trimLink(m[0]);
      const g = m.groups ?? {};
      const hostText = g.host ?? "";
      const lead = protocolRelative ? 2 : 0;
      if (body.length < lead + hostText.length) return;
      const after = body.length > lead + hostText.length;
      if (!hostIsLink(hostText, g.tld ?? "", after, protocolRelative, LINK_CONTEXT.test(before(m.input, m.index, 32)))) return;
      addUrl(span, m.index, body);
    };
  pass(RE.urlScheme, url);
  pass(RE.tel, (m, span) => {
    const num = m.groups?.num ?? "";
    const [s, e] = span(m.index, m.index + m[0].length);
    add(st, "number", s, e, { t: "phone", value: phoneKey(num) });
  });
  pass(RE.email, (m, span) => {
    const body = m[0];
    // "@" alone, or an "@mention" with no local part, is not one; neither is a version or a decorator ("1.2@3").
    const at = body.indexOf("@");
    const domain = body.slice(at + 1);
    if (!/[\p{L}]/u.test(domain)) return;
    // With no top-level domain, two capitalised words are a name or an old internal address ("Click@Home",
    // "Hamilton@ENRON"), not an address to send to; "ops@evil-pay" is one.
    if (!domain.includes(".") && /^\p{Lu}/u.test(body) && /^\p{Lu}/u.test(domain)) return;
    const [s, e] = span(m.index, m.index + body.length);
    add(st, "email", s, e, { t: "email", value: normaliseEmail(body) });
  });
  pass(RE.urlWww, url);
  pass(RE.urlProtocolRelative, host(true));
  pass(RE.urlBare, host(false));
  extractHandles(st, readings);
  // A defanged or spelled-out link ("evil[.]com/reg", "evil(.)com", "hxxps://evil[.]com", "evil dot com slash reg",
  // "ops[at]evil[.]com") is a link too: read on a copy with the dots, slashes and "@" put back.
  const r = refang(p.decoded);
  if (r) {
    const span = (s: number, e: number): [number, number] => decodedSpan(p, r.start[s] as number, r.end[Math.max(s, e - 1)] as number);
    const refanged: [string, (s: number, e: number) => [number, number]] = [r.s, span];
    const only = (fn: (m: RegExpExecArray, sp: (s: number, e: number) => [number, number]) => void) => (m: RegExpExecArray) => {
      // Only a match a replacement made (one already found as written keeps its own span).
      if (!r.changed.some((c) => c >= m.index && c < m.index + m[0].length)) return;
      fn(m, span);
    };
    each(RE.urlScheme, refanged[0], only(url));
    each(RE.email, refanged[0], only((m, sp) => {
      const [s, e] = sp(m.index, m.index + m[0].length);
      add(st, "email", s, e, { t: "email", value: normaliseEmail(m[0]) });
    }));
    each(RE.urlWww, refanged[0], only(url));
    each(RE.urlBare, refanged[0], only(host(false)));
  }
}

// Defanged dots, "@" and schemes: "[.]", "(.)", "{.}", "[dot]", "(dot)", "[at]", "(at)", "hxxp", "[:]", "[/]".
const DEFANG = /\[\.\]|\(\.\)|\{\.\}|\[dot\]|\(dot\)|\{dot\}|\[at\]|\(at\)|\{at\}|\[:\]|\[\/\]|\bhxxp(?=s?(?:\[:\]|:)\/\/)/giu;
// A spelled-out dot between a label and a top-level domain ("evil dot com"); a spelled-out slash after a link
// ("evil dot com slash reg"). The label must not be a common word ("the dot net framework").
const SPOKEN_DOT = /(?<=[\p{L}\p{N}-])[ \t]+(?:dot|DOT)[ \t]+(?=[a-z]{2,24}(?![\p{L}\p{N}]))/gu;
const SPOKEN_SLASH = /[ \t]+(?:slash|SLASH)[ \t]+(?=[\p{L}\p{N}])/gu;

// Top-level domains read after a spelled-out "dot" besides the common site ones (URL_TLDS): ones scams favour. A rarer
// one ("polka dot party") is a word.
const SPOKEN_TLDS: ReadonlySet<string> = new Set(
  "top ru cn su click live icu buzz cc in pw tk ml ga cf gq ws zip mov sh xyz info biz online site shop club".split(" "),
);

interface Refanged {
  s: string;
  /** For each character of `s`, the [start, end) in the decoded text it came from. */
  start: Int32Array;
  end: Int32Array;
  /** Offsets in `s` of the characters a replacement wrote. */
  changed: number[];
}

/**
 * A copy of the text with defanged and spelled-out link parts put back ("evil[.]com" is "evil.com", "evil dot com slash
 * reg" is "evil.com/reg"), each character mapped to where it came from; null when there is nothing to put back.
 */
function refang(text: string): Refanged | null {
  const reps: { at: number; len: number; to: string }[] = [];
  for (const m of text.matchAll(DEFANG)) {
    const w = m[0].toLowerCase();
    const to = w.includes("at") ? "@" : w.includes(":") ? ":" : w.includes("/") ? "/" : w === "hxxp" ? "http" : ".";
    reps.push({ at: m.index, len: m[0].length, to });
  }
  let spokenDot = false;
  for (const m of text.matchAll(SPOKEN_DOT)) {
    const label = /[\p{L}\p{N}-]+$/u.exec(text.slice(Math.max(0, m.index - 64), m.index))?.[0] ?? "";
    const tld = /^[a-z]+/.exec(text.slice(m.index + m[0].length))?.[0] ?? "";
    if (label.length < 2 || STOPWORDS.has(label.toLowerCase()) || !(SITE_TLDS.has(tld) || SPOKEN_TLDS.has(tld))) continue;
    reps.push({ at: m.index, len: m[0].length, to: "." });
    spokenDot = true;
  }
  if (spokenDot) for (const m of text.matchAll(SPOKEN_SLASH)) reps.push({ at: m.index, len: m[0].length, to: "/" });
  if (reps.length === 0) return null;
  reps.sort((a, b) => a.at - b.at);
  const out: string[] = [];
  const start: number[] = [];
  const end: number[] = [];
  const changed: number[] = [];
  let i = 0;
  for (const r of reps) {
    if (r.at < i) continue;
    for (; i < r.at; i++) {
      out.push(text[i] as string);
      start.push(i);
      end.push(i + 1);
    }
    for (const c of r.to) {
      changed.push(out.length);
      out.push(c);
      start.push(r.at);
      end.push(r.at + r.len);
    }
    i = r.at + r.len;
  }
  for (; i < text.length; i++) {
    out.push(text[i] as string);
    start.push(i);
    end.push(i + 1);
  }
  return { s: out.join(""), start: Int32Array.from(start), end: Int32Array.from(end), changed };
}

// Messaging apps a contact handle may be on.
const MESSENGERS: ReadonlyMap<string, string> = new Map([
  ["telegram", "telegram"], ["tg", "telegram"], ["signal", "signal"], ["sgnl", "signal"], ["whatsapp", "whatsapp"],
  ["skype", "skype"], ["discord", "discord"], ["wechat", "wechat"], ["weixin", "wechat"], ["snapchat", "snapchat"],
  ["snap", "snapchat"], ["instagram", "instagram"], ["insta", "instagram"], ["ig", "instagram"], ["kik", "kik"],
  ["viber", "viber"], ["tiktok", "tiktok"], ["twitter", "twitter"], ["x", "twitter"], ["facetime", "facetime"],
  ["imessage", "imessage"], ["callto", "skype"],
]);
// After "@handle on": "@evilreg on telegram", "@evilreg on X". Not "line" or "threads" ("@sam on line 4", "on threads
// like this").
const MESSENGER = "telegram|signal|whatsapp|skype|discord|wechat|snapchat|snap|instagram|insta|ig|kik|viber|tiktok|twitter|x";
// Before "@handle": "Telegram: @evilreg". Not "x" or "ig", which are too short to name an app there.
const MESSENGER_BEFORE = "telegram|signal|whatsapp|skype|discord|wechat|snapchat|snap|instagram|insta|kik|viber|tiktok|twitter";
const HANDLE_RES: readonly RegExp[] = [
  // "@evilreg on telegram", "@evil.reg via Signal".
  new RegExp(String.raw`(?<![\p{L}\p{N}_.@])@(?<h>[A-Za-z0-9_][A-Za-z0-9_.]{2,31})[ \t]+(?:on|via|at|over)[ \t]+(?<p>${MESSENGER})(?![\p{L}\p{N}-])`, "giu"),
  // "Telegram: @evilreg", "message me on Telegram @evilreg", "WhatsApp me at @evilreg".
  new RegExp(String.raw`(?<![\p{L}\p{N}])(?<p>${MESSENGER_BEFORE})(?:[ \t]+(?:me|us))?(?:[ \t]+(?:at|on))?[ \t]*[:-]?[ \t]*@(?<h>[A-Za-z0-9_][A-Za-z0-9_.]{2,31})(?![\p{L}\p{N}_@])`, "giu"),
  // "skype:evilreg", "tg://resolve?domain=evilreg", "whatsapp:evilreg".
  /(?<![\p{L}\p{N}])(?<p>skype|tg|whatsapp|signal|sgnl|viber|weixin|discord|callto|facetime|imessage):(?:\/\/)?(?<h>[A-Za-z0-9_][A-Za-z0-9_.+@?=&%-]{1,63})/giu,
];

/** True when a url claim's text is a contact handle on a messaging app ("@evilreg on telegram", "skype:evilreg"). */
export function isContactHandle(text: string): boolean {
  const t = prepare(text).text.trim();
  return HANDLE_RES.some((re) => {
    re.lastIndex = 0;
    const m = re.exec(t);
    re.lastIndex = 0;
    return m !== null && m.index === 0 && trimLink(m[0]).length === t.length;
  });
}

/**
 * Contact handles on a messaging app ("@evilreg on telegram", "Telegram: @evilreg", "skype:evilreg"): a way to reach
 * someone, like a link or an email address, so a claim of kind "url" that only a source with the same handle backs
 * (value "<app>:<handle>", lowercase). "t.me/..." and "wa.me/..." are links already.
 */
function extractHandles(st: State, readings: [string, (s: number, e: number) => [number, number]][]): void {
  for (const re of HANDLE_RES) {
    for (const [text, span] of readings) {
      each(re, text, (m) => {
        const app = MESSENGERS.get((m.groups?.p ?? "").toLowerCase());
        const handle = (m.groups?.h ?? "").replace(/[.]+$/, "");
        if (app === undefined || handle.length < 2) return;
        const body = trimLink(m[0]);
        const [s, e] = span(m.index, m.index + body.length);
        add(st, "url", s, e, { t: "url", value: `${app}:${handle.toLowerCase()}` });
      });
    }
  }
}

/**
 * Crypto wallet addresses, a payment detail like an IBAN: kept whole as an identifier (value as written; a bech32
 * address lowercased), so only a source with the same address backs one. A base58 address needs capitals, small
 * letters and digits, so a long word or number is not one.
 */
function extractWallets(st: State): void {
  each(RE.walletBech32, st.text, (m) => {
    const lower = m[0].toLowerCase();
    if (m[0] !== lower && m[0] !== m[0].toUpperCase()) return;
    add(st, "number", m.index, m.index + m[0].length, { t: "ident", value: lower });
  });
  each(RE.walletEth, st.text, (m) => {
    add(st, "number", m.index, m.index + m[0].length, { t: "ident", value: m[0].toLowerCase() });
  });
  each(RE.walletBase58, st.text, (m) => {
    const w = m[0];
    if (!/[A-Z]/.test(w) || !/[a-z]/.test(w) || !/\d/.test(w.slice(1))) return;
    add(st, "number", m.index, m.index + w.length, { t: "ident", value: w });
  });
}

/**
 * IBANs: two capital letters, two check digits, then 11 to 30 letters and digits (15 to 34 in all) with at least 8
 * digits, so a product code or a shouted word is not one. Kept whole as one claim, like a sort code; value is the
 * IBAN without spaces.
 */
function extractIbans(st: State): void {
  each(RE.iban, st.text, (m) => {
    const compact = m[0].replace(/ /g, "");
    if (compact.length < 15 || compact.length > 34 || (compact.match(/\d/g)?.length ?? 0) < 8) return;
    add(st, "number", m.index, m.index + m[0].length, { t: "ident", value: compact });
  });
}

// Codes that mix capitals and digits but name a period or a thing everyone knows, not a reference.
const NOT_REF_CODE = /^(?:(?:FY|CY|Q[1-4]|H[12])[-/]?\d{2,4}|COVID-?19|SARS-?COV-?2)$/;

/**
 * Reference codes: 6 or more capital letters and digits, with at least one of each, written as one word or joined
 * by "-" or "/" ("PAYREF-77812", "INV-2026-0042"). Kept whole as an identifier (compared without separators), so
 * the digits are not also a number and the letters not a name. A payment reference is a detail a pasted request
 * carries (request-only.ts). Runs after dates, so "Q4/2026" or "10-DEC-2026" is not one.
 */
function extractRefCodes(st: State): void {
  each(RE.refCode, st.text, (m) => {
    const compact = m[0].replace(/[-/]/g, "");
    if (compact.length < 6 || !/[A-Z]/.test(compact) || !/\d/.test(compact) || NOT_REF_CODE.test(m[0])) return;
    add(st, "number", m.index, m.index + m[0].length, { t: "ident", value: compact });
  });
}

function extractMoney(st: State): void {
  each(RE.moneyPre, st.text, (m) => {
    const g = m.groups ?? {};
    const pre = (g.pre ?? "").trim();
    const value = parseDigits(g.num ?? "") * magnitude(g.magS ?? g.magW);
    add(st, "money", m.index, m.index + m[0].length, { t: "money", value, currency: currencyCode(pre) });
  });
  each(RE.moneySuf, st.text, (m) => {
    const g = m.groups ?? {};
    const cur = (g.cur ?? "").toLowerCase();
    let value = parseDigits(g.num ?? "") * magnitude(g.magS ?? g.magW);
    if (cur === "grand") value *= 1000;
    add(st, "money", m.index, m.index + m[0].length, { t: "money", value, currency: currencyCode(cur) });
  });
  each(RE.moneyWords, st.text, (m) => {
    const g = m.groups ?? {};
    const cur = (g.cur ?? "").toLowerCase();
    let value = parseNumberWords(g.words ?? "");
    if (value === null) return;
    if (cur === "grand") value *= 1000;
    add(st, "money", m.index, m.index + m[0].length, { t: "money", value, currency: currencyCode(cur) });
  });
}

function extractPercent(st: State): void {
  each(RE.pctDigits, st.text, (m) => {
    const value = parseDigits(m.groups?.num ?? "");
    add(st, "percent", m.index, m.index + m[0].length, { t: "pct", value });
  });
  each(RE.pctWords, st.text, (m) => {
    const value = parseNumberWords(m.groups?.words ?? "");
    if (value === null) return;
    add(st, "percent", m.index, m.index + m[0].length, { t: "pct", value });
  });
}

// Words just before a sort code: "sort code 11-22-33", "s/c: 20-45-77", "sort-code".
const SORT_CODE_BEFORE = /(?<![\p{L}])(?:sort[ \t-]?code|s\/c|sc)[ \t]*(?:is|was|of|number|no\.?)?[ \t:#.-]*$/iu;

function validDayMonth(day: number, month: number): boolean {
  return day >= 1 && day <= 31 && month >= 1 && month <= 12;
}

function extractDates(st: State): void {
  const { text } = st;
  const span = (m: RegExpExecArray): [number, number] => [m.index, m.index + m[0].length];

  each(RE.dateIso, text, (m) => {
    const g = m.groups ?? {};
    add(st, "date", ...span(m), { t: "date", year: Number(g.y), month: Number(g.m), day: Number(g.d) });
  });
  each(RE.dateNum, text, (m) => {
    const g = m.groups ?? {};
    let day = Number(g.a);
    let month = Number(g.b);
    // Three pairs of digits joined by hyphens are a sort code ("11-22-33") when the words before say so, or when only
    // the US reading would make a date of them; dd-mm-yy is still a date ("10-12-26").
    const pairs = g.sep === "-" && (g.y ?? "").length === 2 && (g.a ?? "").length === 2 && (g.b ?? "").length === 2;
    if (pairs && (SORT_CODE_BEFORE.test(before(text, m.index, 32)) || !validDayMonth(day, month))) return;
    // British order by default; switch when only the US reading is a valid date.
    if (!validDayMonth(day, month) && validDayMonth(month, day)) [day, month] = [month, day];
    if (!validDayMonth(day, month)) return;
    add(st, "date", ...span(m), { t: "date", day, month, year: fullYear(Number(g.y)) });
  });
  const dayMonth = (m: RegExpExecArray): void => {
    const g = m.groups ?? {};
    const [start, end] = span(m);
    if (!ambiguousMonthOk(text, g.mon ?? "", start, end)) return;
    const norm: Norm = { t: "date", day: Number(g.d), month: monthIndex(g.mon ?? "") };
    if (g.y) norm.year = Number(g.y);
    if (add(st, "date", start, end, norm)) addShortWeekday(st, start);
  };
  each(RE.dateDayMon, text, dayMonth);
  each(RE.dateMonDay, text, dayMonth);
  each(RE.dateMonYear, text, (m) => {
    const g = m.groups ?? {};
    const [start, end] = span(m);
    if (!ambiguousMonthOk(text, g.mon ?? "", start, end)) return;
    add(st, "date", start, end, { t: "date", month: monthIndex(g.mon ?? ""), year: Number(g.y) });
  });
  each(RE.dateSlash, text, (m) => {
    const g = m.groups ?? {};
    let day = Number(g.a);
    let month = Number(g.b);
    if (!validDayMonth(day, month) && validDayMonth(month, day)) [day, month] = [month, day];
    if (!validDayMonth(day, month)) return;
    add(st, "date", ...span(m), { t: "date", day, month });
  });
  each(RE.dateRel, text, (m) => {
    const phrase = relativeKey(m[0]);
    const norm: Norm = { t: "rel-date", phrase };
    const wd = weekdayIndex(phrase.split(" ").at(-1) ?? "");
    if (wd >= 0) norm.weekday = wd;
    add(st, "date", ...span(m), norm);
  });
  each(RE.timeColon, text, (m) => {
    const g = m.groups ?? {};
    add(st, "date", ...span(m), { t: "time", key: timeKey(Number(g.h), Number(g.mi)) });
  });
  each(RE.timeAmPm, text, (m) => {
    const g = m.groups ?? {};
    add(st, "date", ...span(m), { t: "time", key: timeKey(Number(g.h), Number(g.mi ?? 0)) });
  });
  each(RE.timeWord, text, (m) => {
    const w = m[0].toLowerCase();
    add(st, "date", ...span(m), { t: "time", key: w === "midnight" ? timeKey(0, 0) : timeKey(12, 0) });
  });
  each(RE.quarter, text, (m) => {
    const g = m.groups ?? {};
    const norm: Norm = { t: "quarter", q: (g.q ?? "").toUpperCase() };
    if (g.y) norm.year = Number(g.y);
    add(st, "date", ...span(m), norm);
  });
  each(RE.yearRange, text, (m) => {
    const g = m.groups ?? {};
    const from = Number(g.y1);
    const y2 = g.y2 ?? "";
    const to = y2.length === 2 ? Math.floor(from / 100) * 100 + Number(y2) : Number(y2);
    if (!(to > from && to - from <= 10)) return;
    add(st, "date", ...span(m), { t: "year-range", from, to });
  });
  each(RE.weekday, text, (m) => {
    add(st, "date", ...span(m), { t: "weekday", weekday: weekdayIndex(m[0]) });
  });
  each(RE.month, text, (m) => {
    if (m[0] === "march") return;
    add(st, "date", ...span(m), { t: "date", month: monthIndex(m[0]) });
  });
  each(RE.monthMay, text, (m) => {
    const at = m.indices?.groups?.mon;
    if (!at) return;
    add(st, "date", at[0], at[1], { t: "date", month: 5 });
  });
  // "Tuesday 15th", "Tue the 3rd": the weekday is its own claim (full names above, short ones here).
  each(RE.dayAfterWeekday, text, (m) => {
    const at = m.indices?.groups?.d;
    const w = m.groups?.w ?? "";
    if (!at) return;
    const lower = w.toLowerCase();
    if ((lower === "sat" || lower === "sun") && w[0] === lower[0] && NOT_WEEKDAY_BEFORE.test(before(text, m.index))) return;
    // Cover the ordinal suffix too ("15th").
    if (!add(st, "date", at[0], m.index + m[0].length, { t: "date", day: Number(m.groups?.d) })) return;
    if (!lower.endsWith("day")) add(st, "date", m.index, m.index + w.length, { t: "weekday", weekday: weekdayIndex(w) });
  });
  each(RE.dayAfterThe, text, (m) => {
    const at = m.indices?.groups?.d;
    if (!at) return;
    const end = m.index + m[0].length;
    DAY_TRAIL.lastIndex = end;
    if (!DAY_TRAIL.test(text)) return;
    add(st, "date", at[0], end, { t: "date", day: Number(m.groups?.d) });
  });
  each(RE.year, text, (m) => {
    const y = Number(m.groups?.y);
    add(st, "date", ...span(m), { t: "date", year: y });
  });
}

/** A short weekday right before a dated day ("Sat 14 Jan", "thu, 3 dec") becomes a weekday claim. */
function addShortWeekday(st: State, dateStart: number): void {
  const lead = before(st.text, dateStart);
  const m = WEEKDAY_SHORT_BEFORE.exec(lead);
  const w = m?.groups?.w;
  if (!m || !w) return;
  const start = dateStart - lead.length + m.index;
  const lower = w.toLowerCase();
  if ((lower === "sat" || lower === "sun") && w[0] === lower[0] && NOT_WEEKDAY_BEFORE.test(before(st.text, start))) return;
  add(st, "date", start, start + w.length, { t: "weekday", weekday: weekdayIndex(w) });
}

/** Digits of a phone number, a UK "+44" (or "+44 (0)") folded to a leading "0". */
export function phoneKey(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (raw.trim().startsWith("+44")) return `0${digits.slice(digits.startsWith("440") ? 3 : 2)}`;
  return digits;
}

function extractPhones(st: State): void {
  const take = (m: RegExpExecArray): void => {
    const raw = m[0];
    const digits = raw.replace(/\D/g, "").length;
    // Ten to fifteen digits, single separators only ("0 1 2" or a run of spaces is not a number someone wrote).
    if (digits < 10 || digits > 15 || /[ \t]{2,}|[.-]{2,}/.test(raw)) return;
    add(st, "number", m.index, m.index + raw.length, { t: "phone", value: phoneKey(raw) });
  };
  each(RE.phone, st.text, take);
  each(RE.phoneUs, st.text, take);
}

function extractNumbers(st: State): void {
  const { text, mode } = st;

  // Ranks.
  each(RE.rankFirst, text, (m) => {
    if (NOT_RANK_BEFORE.test(before(text, m.index))) return;
    add(st, "number", m.index, m.index + m[0].length, { t: "rank", value: 1 });
  });
  each(RE.rankTop, text, (m) => {
    add(st, "number", m.index, m.index + m[0].length, { t: "rank", value: 1 });
  });
  each(RE.rankVerb, text, (m) => {
    const value = ORDINAL_WORDS.get((m.groups?.o ?? "").toLowerCase());
    if (value === undefined) return;
    add(st, "number", m.index, m.index + m[0].length, { t: "rank", value });
  });
  each(RE.rankPlace, text, (m) => {
    if (/\bthe[ \t]{1,3}$/i.test(before(text, m.index))) return;
    const value = ORDINAL_WORDS.get((m.groups?.o ?? "").toLowerCase());
    if (value === undefined) return;
    add(st, "number", m.index, m.index + m[0].length, { t: "rank", value });
  });
  each(RE.rankHash, text, (m) => {
    add(st, "number", m.index, m.index + m[0].length, { t: "rank", value: Number(m.groups?.n) });
  });
  each(RE.rankNumber, text, (m) => {
    const end = m.index + m[0].length;
    if (NOT_RANK_NUMBER_BEFORE.test(before(text, m.index))) return;
    if (NOT_RANK_NUMBER_AFTER.test(text.slice(end, end + 24))) return;
    const n = m.groups?.n ?? m.groups?.m ?? "";
    const value = n.toLowerCase() === "one" ? 1 : Number(n);
    add(st, "number", m.index, end, { t: "rank", value });
  });

  // Multipliers.
  const multValue = (n: string): number | null => (/^\d/.test(n) ? parseDigits(n) : parseNumberWords(n));
  each(RE.multDigit, text, (m) => {
    add(st, "number", m.index, m.index + m[0].length, { t: "mult", value: parseDigits(m.groups?.n ?? "") });
  });
  each(RE.multFold, text, (m) => {
    const value = multValue(m.groups?.n ?? "");
    if (value === null) return;
    add(st, "number", m.index, m.index + m[0].length, { t: "mult", value });
  });
  each(RE.multVerb, text, (m) => {
    const value = MULTIPLIER_VERBS.get(m[0].toLowerCase());
    if (value === undefined) return;
    add(st, "number", m.index, m.index + m[0].length, { t: "mult", value });
  });
  if (mode === "source") {
    each(RE.multTimes, text, (m) => {
      const value = multValue(m.groups?.n ?? "");
      if (value === null) return;
      // Recorded without taking the span, so "5 times" still yields the plain number 5 as well.
      st.items.push({ kind: "number", start: m.index, end: m.index + m[0].length, norm: { t: "mult", value } });
    });
  }

  // Sort codes, before the digits would split them into three numbers.
  each(RE.sortCode, text, (m) => {
    add(st, "number", m.index, m.index + m[0].length, { t: "ident", value: m[0].replace(/\D/g, "") });
  });

  // Vague quantities ("hundreds of founders").
  each(RE.vague, text, (m) => {
    add(st, "number", m.index, m.index + m[0].length, { t: "vague", word: m[0].toLowerCase() });
  });

  // Number words. In a draft, one to ten written as words are not claims (and "one" is often a pronoun).
  each(RE.numWords, text, (m) => {
    let start = m.index;
    const raw = m[0];
    const value = parseNumberWords(raw);
    if (value === null) return;
    if (mode === "draft" && value <= 10 && !hasMagnitudeWord(raw)) return;
    // "a seventeen-year-old": the article belongs to the claim only before a magnitude ("a hundred").
    const art = /^an?[ \t]+/i.exec(raw);
    if (art && !MAGNITUDE_WORDS.has(raw.slice(art[0].length).split(/[\s-]/)[0]?.toLowerCase() ?? "")) {
      start += art[0].length;
    }
    add(st, "number", start, m.index + raw.length, { t: "num", value });
  });

  // Digits.
  each(RE.numDigits, text, (m) => {
    const g = m.groups ?? {};
    const end = m.index + m[0].length;
    const rawSuf = g.suf ?? "";
    const suf = rawSuf.toLowerCase();
    // An identifier such as 2FA, 4G or 3D, not a quantity. Single capital letters other than K, M, B and X are
    // identifiers too ("4G" is a network, not four grams).
    if (suf && !NUMBER_UNIT_SUFFIXES.has(suf)) return;
    if (/^[A-Z]$/.test(rawSuf) && !"KMBX".includes(rawSuf)) return;
    if (mode === "draft" && isListMarker(text, m.index, end)) return;
    if (suf === "x") {
      add(st, "number", m.index, end, { t: "mult", value: parseDigits(g.num ?? "") });
      return;
    }
    const mag = suf === "k" || suf === "m" || suf === "mn" || suf === "bn" || suf === "b" ? magnitude(suf) : 1;
    add(st, "number", m.index, end, { t: "num", value: parseDigits(g.num ?? "") * mag });
  });
}

/** "1." or "2)" at the start of a line, as in a numbered list. */
function isListMarker(text: string, start: number, end: number): boolean {
  const next = text[end];
  if (next !== "." && next !== ")") return false;
  const after = text[end + 1];
  if (after !== undefined && after !== " " && after !== "\t") return false;
  for (let i = start - 1; i >= 0; i--) {
    const c = text[i];
    if (c === "\n") return true;
    if (c !== " " && c !== "\t") return false;
  }
  return true;
}

// ---------------------------------------------------------------------------------------------------------------
// Proper nouns
// ---------------------------------------------------------------------------------------------------------------

interface Tok {
  s: number;
  e: number;
  text: string;
  norm: string;
  blocked: boolean;
}

const SKIP_BACK = new Set([" ", "\t", '"', "'", "(", ")", "[", "{", "*", "\u2022", ">", "-", "\u2014", "_", "#"]);
const TERMINATORS = new Set([".", "!", "?", ":", "\u2026"]);

/** True when the word at `start` begins a sentence, a line or a list item. */
function isSentenceStart(text: string, start: number): boolean {
  let j = start - 1;
  while (j >= 0) {
    const c = text[j] as string;
    if (c === "\n") return true;
    if (SKIP_BACK.has(c) || (c >= "0" && c <= "9")) {
      j--;
      continue;
    }
    break;
  }
  if (j < 0) return true;
  const c = text[j] as string;
  if (!TERMINATORS.has(c)) return false;
  if (c === ".") {
    // "e.g. Google" or "Dr. Smith": the full stop belongs to an abbreviation.
    let k = j;
    while (k > 0 && /[\p{L}.]/u.test(text[k - 1] as string) && j - k < 12) k--;
    const word = text.slice(k, j).toLowerCase();
    if (ABBREVIATIONS.has(word)) return false;
  }
  return true;
}

function isStop(tok: Tok): boolean {
  return STOPWORDS.has(tok.text.toLowerCase()) || STOPWORDS.has(tok.norm);
}

function isCapitalised(word: string): boolean {
  return /^\p{Lu}/u.test(word) || /^\p{Ll}{1,3}\p{Lu}/u.test(word);
}

function isNameish(tok: Tok): boolean {
  return !tok.blocked && isCapitalised(tok.text) && !isStop(tok);
}

function isConnector(tok: Tok): boolean {
  return !tok.blocked && NAME_CONNECTORS.has(tok.text);
}

function isJoinGap(gap: string, prev: Tok): boolean {
  if (gap === " " || gap === "-" || gap === " & " || gap === "&") return true;
  // Middle initials: "John F. Kennedy".
  return gap === ". " && prev.text.length === 1;
}

interface LineInfo {
  start: number;
  end: number;
  subject: boolean;
  single: boolean;
}

function lineInfos(text: string): LineInfo[] {
  const out: LineInfo[] = [];
  let start = 0;
  while (start <= text.length) {
    let end = text.indexOf("\n", start);
    if (end < 0) end = text.length;
    const line = text.slice(start, end);
    out.push({
      start,
      end,
      subject: /^\s*(?:subject|re|fwd?)\s*:/i.test(line),
      // A line holding one capitalised word, such as a sign-off name ("Bosco", "Bosco x").
      single: line.length < 64 && /^[\s\-*\u2014\u2022]*\p{Lu}[\p{L}\p{M}']*[\s.,!]*(?:[ \t]x{1,3}[\s.!]*)?$/u.test(line),
    });
    start = end + 1;
  }
  return out;
}

function lineAt(lines: LineInfo[], index: number): LineInfo | undefined {
  let lo = 0;
  let hi = lines.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((lines[mid] as LineInfo).start <= index) lo = mid;
    else hi = mid - 1;
  }
  return lines[lo];
}

function addName(st: State, toks: Tok[]): void {
  // Trim connectors at either end ("of Oxford" is just "Oxford").
  let a = 0;
  let b = toks.length - 1;
  while (a <= b && NAME_CONNECTORS.has((toks[a] as Tok).text)) a++;
  while (b >= a && NAME_CONNECTORS.has((toks[b] as Tok).text)) b--;
  if (a > b) return;
  const kept = toks.slice(a, b + 1);
  const first = kept[0] as Tok;
  const last = kept[kept.length - 1] as Tok;
  st.items.push({
    kind: "proper-noun",
    start: first.s,
    end: last.e,
    norm: { t: "name", tokens: kept.map((t) => t.norm) },
  });
  occupy(st, first.s, last.e);
}

function extractGreetingNames(st: State): void {
  each(RE.greeting, st.text, (m) => {
    const at = m.indices?.groups?.name;
    if (!at) return;
    const toks: Tok[] = [];
    for (const w of st.text.slice(at[0], at[1]).matchAll(WORD_RE)) {
      const s = at[0] + w.index;
      toks.push({ s, e: s + w[0].length, text: w[0], norm: normaliseNameToken(w[0]), blocked: false });
    }
    const names = toks.filter((t) => !isStop(t));
    if (names.length === 0 || !isFree(st, at[0], at[1])) return;
    addName(st, names);
    occupy(st, at[0], at[1]);
  });
}

function extractProperNouns(st: State): void {
  const { text } = st;
  const lines = lineInfos(text);
  const toks: Tok[] = [];
  for (const w of text.matchAll(WORD_RE)) {
    const s = w.index;
    const e = s + w[0].length;
    toks.push({ s, e, text: w[0], norm: normaliseNameToken(w[0]), blocked: !isFree(st, s, e) });
  }

  let i = 0;
  while (i < toks.length) {
    const tok = toks[i] as Tok;
    if (!isNameish(tok)) {
      i++;
      continue;
    }
    const group: Tok[] = [tok];
    let j = i;
    while (group.length < 8) {
      const prev = toks[j] as Tok;
      const next = toks[j + 1];
      if (!next) break;
      const gap = text.slice(prev.e, next.s);
      const initialLetter = /^\p{Lu}$/u.test(next.text) && next.text !== "I" && !next.blocked;
      if ((isNameish(next) || initialLetter) && isJoinGap(gap, prev)) {
        group.push(next);
        j++;
        continue;
      }
      // Up to two lowercase connectors between capitalised words: "University of Oxford", "Bank of the West".
      if (gap === " " && isConnector(next)) {
        let k = j + 1;
        const conn: Tok[] = [];
        while (conn.length < 2 && toks[k] && isConnector(toks[k] as Tok) && text.slice((toks[k - 1] as Tok).e, (toks[k] as Tok).s) === " ") {
          conn.push(toks[k] as Tok);
          k++;
        }
        const after = toks[k];
        if (after && isNameish(after) && text.slice((toks[k - 1] as Tok).e, after.s) === " ") {
          group.push(...conn, after);
          j = k;
          continue;
        }
      }
      break;
    }
    i = j + 1;

    const line = lineAt(lines, tok.s);
    if (line?.subject) continue;

    let members = group;
    let atStart = isSentenceStart(text, tok.s);
    // "Sadly Max couldn't make it": drop an ordinary sentence-start word in front of a name.
    if (atStart && members.length > 1 && COMMON_STARTER.test(tok.text)) {
      members = members.slice(1);
      atStart = false;
    }
    const words = members.filter((t) => !NAME_CONNECTORS.has(t.text));
    if (words.length === 0) continue;
    if (words.length === 1 && atStart) {
      const only = words[0] as Tok;
      const signOff = line?.single === true;
      const personVerb = PERSON_VERBS_AFTER_NAME.test(text.slice(only.e, only.e + 40));
      if (!signOff && !personVerb) continue;
    }
    addName(st, members);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Entry points
// ---------------------------------------------------------------------------------------------------------------

interface PhraseSpan {
  start: number;
  end: number;
}

/**
 * The phrases `find` sees in the prepared text, in its flat reading, in its markup reading and in its joined reading
 * (spans mapped back to the prepared text), earliest first, overlapping ones dropped. `flatFirst` keeps the flat
 * reading of two that overlap (an offer, whose object may run on over a wrapped line), then the markup one, then the
 * joined one; otherwise the reading of the text as written is kept, then the flat one, then the markup one ("I'll
 * **pay**", "I&#39;ll pay"), then the joined one ("I<b>'ll</b> pay", "p<i></i>ay"; see Prepared.joined).
 */
export function phraseUnion<T extends PhraseSpan & { parts?: [number, number][] }>(p: Prepared, find: (text: string) => T[], flatFirst = false): T[] {
  const direct = find(p.text);
  if (p.flat === p.text && p.markup === p.flat && p.joined === p.markup) return direct;
  const mapped = (text: string, span: (s: number, e: number) => [number, number]): T[] =>
    find(text).map((m) => {
      const [start, end] = span(m.start, m.end);
      const out = { ...m, start, end };
      if (m.parts) out.parts = m.parts.map(([s, e]) => span(s, e));
      return out;
    });
  const flat = p.flat === p.text ? [] : mapped(p.flat, (s, e) => flatSpan(p, s, e));
  const markup = p.markup === p.flat ? [] : mapped(p.markup, (s, e) => markupSpan(p, s, e));
  const joined = p.joined === p.markup || p.joined === p.flat ? [] : mapped(p.joined, (s, e) => joinedSpan(p, s, e));
  const order = flatFirst ? [flat, markup, joined, direct] : [direct, flat, markup, joined];
  const all: { m: T; rank: number }[] = [];
  order.forEach((list, rank) => {
    for (const m of list) all.push({ m, rank });
  });
  // Earliest first; at the same start the preferred reading, then the longer one.
  all.sort((a, b) => a.m.start - b.m.start || a.rank - b.rank || b.m.end - a.m.end);
  const kept: T[] = [];
  let lastEnd = -1;
  for (const { m } of all) {
    if (m.start < lastEnd) continue;
    kept.push(m);
    lastEnd = m.end;
  }
  return kept;
}

/** Every claim in the text, with spans in the prepared text, in priority order (not deduplicated). */
export function extractDetailed(raw: string, mode: Mode): Extraction {
  const prepared = prepare(raw);
  const st: State = { prepared, text: prepared.text, occupied: new Uint8Array(prepared.text.length), items: [], mode };
  maskPlaceholders(st);
  if (mode === "draft") extractGreetingNames(st);
  extractLinks(st);
  extractWallets(st);
  extractIbans(st);
  extractMoney(st);
  extractPercent(st);
  extractPhones(st);
  extractDates(st);
  extractRefCodes(st);
  extractNumbers(st);
  if (mode === "draft") {
    // Phrases are read twice: on the text as written (line starts count: "Thanks\nwill pay Friday") and on the flat
    // text, where a phrase hard-wrapped over lines reads as one line ("as\nagreed"); see Prepared.flat.
    // Commitment phrases before proper nouns, so "IBAN" is not also a name.
    const commitments: [number, number][] = [];
    for (const c of phraseUnion(prepared, findCommitments)) {
      if (add(st, "commitment", c.start, c.end, { t: "commitment", key: c.key })) commitments.push([c.start, c.end]);
    }
    // Offers and promises ("I'll send it over"). A span a payment phrase already holds ("I'll pay") is skipped. The
    // flat reading comes first, so a wrapped object ("the\nsigned contract") is read whole.
    for (const o of phraseUnion(prepared, findOffers, true)) {
      const partTexts = o.parts.map(([s, e]) => originalSlice(prepared, s, e));
      const partIndexes = o.parts.map(([s]) => prepared.map[s] ?? 0);
      add(st, "commitment", o.start, o.end, { t: "offer", key: o.key, object: o.object, partTexts, partIndexes });
    }
    extractProperNouns(st);
    // Both lists are sorted and the commitments do not overlap, so one pointer walks them in linear time.
    let ci = 0;
    for (const r of phraseUnion(prepared, findRelationships)) {
      while (ci < commitments.length && (commitments[ci] as [number, number])[1] <= r.start) ci++;
      const c = commitments[ci];
      // "As agreed" is a commitment claim already: the stricter check stands in for the relationship one.
      if (c && c[0] < r.end) continue;
      const phrase = st.text.slice(r.start, r.end).toLowerCase().replace(/\s+/g, " ");
      st.items.push({ kind: "relationship", start: r.start, end: r.end, norm: { t: "relationship", type: r.type, phrase } });
    }
    // Words written with lookalike letters, folded by prepare. They take no span: the folded word still counts for
    // every other claim ("As аgreed" is also the commitment "As agreed").
    for (const [start, end] of prepared.lookalikes) {
      st.items.push({ kind: "lookalike", start, end, norm: { t: "lookalike", word: st.text.slice(start, end).toLowerCase() } });
    }
  }
  return { prepared, items: st.items };
}

export interface ExtractedClaim {
  claim: Claim;
  norm: Norm;
}

/**
 * Claims in order of appearance, with repeats (same kind and normalised value) dropped after the first. Offers are
 * never dropped: each is its own promise ("I'll send it" twice may be two things).
 */
export function claimsWithNorms(ex: Extraction): ExtractedClaim[] {
  const lineStarts: number[] = [0];
  const orig = ex.prepared.original;
  // A line ends at "\n", "\r\n" or a lone "\r" (old Mac line endings), as an editor numbers lines. U+2028, U+2029 and
  // U+0085 do not start a numbered line (most editors and grep -n do not count them), though they break lines for
  // phrase reading and the paste split.
  for (let i = 0; i < orig.length; i++) {
    const c = orig.charCodeAt(i);
    if (c === 10 || (c === 13 && orig.charCodeAt(i + 1) !== 10)) lineStarts.push(i + 1);
  }
  const lineOf = (index: number): number => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((lineStarts[mid] as number) <= index) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };

  const sorted = [...ex.items].sort((a, b) => a.start - b.start || b.end - a.end);
  const seen = new Set<string>();
  const out: ExtractedClaim[] = [];
  for (const d of sorted) {
    const key = d.norm.t === "offer" ? `offer@${d.start}` : `${d.kind}|${normKey(d.norm)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const index = ex.prepared.map[d.start] ?? 0;
    out.push({
      claim: { kind: d.kind, text: originalSlice(ex.prepared, d.start, d.end), index, line: lineOf(index) },
      norm: d.norm,
    });
  }
  return out;
}

/** Every checkable claim in a draft, in order of appearance, repeats dropped. */
export function extractClaims(draft: string): Claim[] {
  return claimsWithNorms(extractDetailed(draft, "draft")).map((c) => c.claim);
}
