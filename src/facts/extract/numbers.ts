// Figures: ranks ("came second", "#1", "top of the class"), multipliers ("3x", "doubled"), vague quantities
// ("hundreds of"), number words ("seventeen", "a hundred") and digits with their units ("2.5k", "40+"). In a draft,
// one to ten in words and numbered-list markers are not claims.

import { MAGNITUDE_WORDS, MULTIPLIER_VERBS, NUMBER_UNIT_SUFFIXES, ORDINAL_WORDS } from "../lexicon/words.ts";
import { hasMagnitudeWord, magnitude, parseDigits, parseNumberWords } from "../normalise.ts";
import { extractSortCodes } from "./accounts.ts";
import { NUM, PHRASE, W } from "./blocks.ts";
import { add, before, each, type State } from "./state.ts";

// Nouns that make "first in ..." or "top of ..." a ranking.
const CTX = String.raw`(?:years?|class|cohort|intake|categor(?:y|ies)|charts?|league|leaderboards?|rankings?|exams?|country|world|region|store|competition|race|division|school|university|college|department|batch|market|uk|us|europe|search|results|tables?)`;

const FILL = String.raw`(?:[\p{L}\p{N}'-]+[ \t]+){0,3}?`;

const DETS = String.raw`(?:(?:my|his|her|their|our|the|its|this|that|your)[ \t]+)?`;

const RE = {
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

export function extractNumbers(st: State): void {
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
  extractSortCodes(st);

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
