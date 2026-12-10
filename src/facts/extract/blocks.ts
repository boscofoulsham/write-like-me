// Regex building blocks shared by the number, money and date extractors: a number in digits, and a number in words.

import { MAGNITUDE_WORDS, NUMBER_WORDS } from "../lexicon/words.ts";

export const NUM = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?`;

// Number words, longest first so that "seventeen" is tried before "seven".
export const W = [...NUMBER_WORDS.keys(), ...MAGNITUDE_WORDS.keys()].sort((a, b) => b.length - a.length).join("|");

export const PHRASE = String.raw`(?:an?[ \t]+)?(?:${W})\b(?:(?:[ \t]+and[ \t]+|[ \t]*-[ \t]*|[ \t]+)(?:${W})\b){0,8}`;
