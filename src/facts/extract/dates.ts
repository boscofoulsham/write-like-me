// Dates and times: ISO and numeric dates (British order unless only the US one is valid), day and month names in any
// case (a lowercase "may" or "march" only where it reads as a month), relative dates ("next week", "3 days ago"),
// times, quarters, year ranges, weekdays and years.

import {
  fullYear,
  monthIndex,
  relativeKey,
  timeKey,
  weekdayIndex,
} from "../normalise.ts";
import { W } from "./blocks.ts";
import { add, before, each, type State } from "./state.ts";
import type { Norm } from "./types.ts";

const MON = String.raw`(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:tember|t)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)`;

const DAY = String.raw`(?:3[01]|[12]\d|0?[1-9])`;

const ORD = String.raw`(?:st|nd|rd|th)?`;

const YEAR = String.raw`(?:19|20)\d{2}`;

const RE = {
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
  year: /(?<![\p{L}\p{N}_.,\u00A3$\u20AC\u00A5#/:'])(?<!\p{L}-)(?<y>(?:19|20)\d{2})s?(?![\p{L}\p{N}%]|[.,]\d)/gu,
};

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

// Words just before a sort code: "sort code 11-22-33", "s/c: 20-45-77", "sort-code".
const SORT_CODE_BEFORE = /(?<![\p{L}])(?:sort[ \t-]?code|s\/c|sc)[ \t]*(?:is|was|of|number|no\.?)?[ \t:#.-]*$/iu;

function validDayMonth(day: number, month: number): boolean {
  return day >= 1 && day <= 31 && month >= 1 && month <= 12;
}

export function extractDates(st: State): void {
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
