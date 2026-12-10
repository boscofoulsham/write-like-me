// Letters from other alphabets that look like Latin ones: a Cyrillic "а" in "As аgreed", a Greek "ο" in "sοrt code",
// an IPA "ɑ" in "I ɑpprove", a small capital "ᴀ", an Armenian "օ" or a Cherokee "Ꭺ" hides a phrase from every pattern
// in the fact checker while reading the same to a person. prepare (normalise.ts) folds them to Latin before anything
// is matched, and the draft reports each word it folded as a claim of kind "lookalike" (see extract.ts), which no
// source backs.
//
// The same idea as the classifier's table in src/onboarding/sensitive.ts, kept separate so the fact checker does not
// depend on onboarding.

/** Cyrillic and Greek letters that look like a Latin letter, to that letter. */
export const CONFUSABLES: ReadonlyMap<string, string> = new Map([
  // Cyrillic, lower case.
  ["а", "a"], ["в", "b"], ["е", "e"], ["ѕ", "s"], ["і", "i"], ["ј", "j"], ["о", "o"],
  ["р", "p"], ["с", "c"], ["у", "y"], ["х", "x"], ["һ", "h"], ["ԁ", "d"], ["ԛ", "q"],
  ["ԝ", "w"], ["ӏ", "l"], ["к", "k"], ["м", "m"], ["н", "h"], ["т", "t"], ["є", "e"],
  ["ї", "i"], ["ґ", "r"], ["ѐ", "e"], ["ё", "e"],
  // Cyrillic, upper case.
  ["А", "A"], ["В", "B"], ["Е", "E"], ["К", "K"], ["М", "M"], ["Н", "H"], ["О", "O"],
  ["Р", "P"], ["С", "C"], ["Т", "T"], ["У", "Y"], ["Х", "X"], ["І", "I"], ["Ј", "J"],
  ["Ѕ", "S"], ["Ӏ", "I"], ["Ѐ", "E"], ["Ё", "E"],
  // Greek, lower case.
  ["α", "a"], ["ε", "e"], ["ι", "i"], ["κ", "k"], ["ν", "v"], ["ο", "o"], ["ρ", "p"],
  ["τ", "t"], ["υ", "u"], ["χ", "x"], ["γ", "y"],
  // Greek, upper case.
  ["Α", "A"], ["Β", "B"], ["Ε", "E"], ["Ζ", "Z"], ["Η", "H"], ["Ι", "I"], ["Κ", "K"],
  ["Μ", "M"], ["Ν", "N"], ["Ο", "O"], ["Ρ", "P"], ["Τ", "T"], ["Υ", "Y"], ["Χ", "X"],
  // IPA (U+0250-02AF): Latin alpha, script g, small capitals and hooked letters.
  ["\u0251", "a"], ["\u0252", "a"], ["\u0261", "g"], ["\u0262", "g"], ["\u0266", "h"], ["\u0269", "i"],
  ["\u026A", "i"], ["\u026D", "l"], ["\u0271", "m"], ["\u0273", "n"], ["\u0274", "n"], ["\u0280", "r"],
  ["\u0282", "s"], ["\u028F", "y"], ["\u0290", "z"], ["\u0299", "b"], ["\u029C", "h"], ["\u029D", "j"],
  ["\u029F", "l"],
  // Small capitals (phonetic extensions, U+1D00-1D7F).
  ["\u1D00", "a"], ["\u1D04", "c"], ["\u1D05", "d"], ["\u1D07", "e"], ["\u1D0A", "j"], ["\u1D0B", "k"],
  ["\u1D0D", "m"], ["\u1D0F", "o"], ["\u1D18", "p"], ["\u1D1B", "t"], ["\u1D1C", "u"], ["\u1D20", "v"],
  ["\u1D21", "w"], ["\u1D22", "z"],
  // Armenian.
  ["\u0585", "o"], ["\u057D", "u"], ["\u0578", "n"], ["\u0570", "h"], ["\u0581", "g"], ["\u0566", "q"],
  ["\u0561", "w"], ["\u057C", "n"], ["\u056C", "l"], ["\u0555", "O"], ["\u054D", "U"], ["\u054F", "S"],
  ["\u053C", "L"],
  // Cherokee, upper case and the matching lower case (U+AB70-ABBF).
  ...cherokee([
    ["\u13AA", "A"], ["\u13F4", "B"], ["\u13DF", "C"], ["\u13A0", "D"], ["\u13AC", "E"], ["\u13C0", "G"],
    ["\u13BB", "H"], ["\u13A5", "I"], ["\u13AB", "J"], ["\u13E6", "K"], ["\u13DE", "L"], ["\u13B7", "M"],
    ["\u13BE", "O"], ["\u13EB", "O"], ["\u13E2", "P"], ["\u13D2", "R"], ["\u13DA", "S"], ["\u13A2", "T"],
    ["\u13D9", "V"], ["\u13B3", "W"], ["\u13D4", "W"], ["\u13A9", "Y"], ["\u13C3", "Z"],
  ]),
]);

/** Each Cherokee capital and its lower-case form, to the Latin capital and its lower-case form. */
function cherokee(pairs: [string, string][]): [string, string][] {
  return pairs.flatMap(([c, l]): [string, string][] => [[c, l], [c.toLowerCase(), l.toLowerCase()]]);
}

const LATIN = /[A-Za-z]/;
// Greek and Coptic, Cyrillic and its supplement, IPA, phonetic extensions and small capitals, Armenian, Cherokee and
// its lower case.
const OTHER = String.raw`\u0370-\u03FF\u0400-\u052F\u0250-\u02AF\u1D00-\u1DBF\u0530-\u058F\u13A0-\u13FF\uAB70-\uABBF`;
/** A letter from another alphabet that may pass for a Latin one: see OTHER. */
export const OTHER_SCRIPT = new RegExp(`[${OTHER}]`);
const OTHER_SCRIPT_G = new RegExp(`[${OTHER}]`, "g");
const LATIN_G = /[A-Za-z]/g;

/**
 * IPA letters that are ordinary letters in Latin alphabets (Azerbaijani "ə", Ewe, Twi or Hausa "ɛ", "ɔ", "ɖ", "ɣ",
 * "ʋ", "ɓ", "ɗ"): a word such as "Azərbaycan" is written that way, so these alone do not make a word a lookalike.
 */
const ORTHOGRAPHY: ReadonlySet<string> = new Set([
  "\u0253", "\u0254", "\u0256", "\u0257", "\u0259", "\u025B", "\u0260", "\u0263", "\u0268", "\u0272", "\u0283",
  "\u028A", "\u028B", "\u0292", "\u0294",
]);

/** A run of letters, digits and marks: one word for the lookalike check. Bounded so a long run costs nothing extra. */
const WORD = /[\p{L}\p{N}\p{M}]{1,200}/gu;

export interface LookalikeFold {
  /** The text with lookalike letters folded to Latin in the words that qualify. Same length as the input. */
  text: string;
  /** [start, end) of each word that was folded, in order. */
  words: [number, number][];
}

/**
 * Folds lookalike letters to Latin, one word at a time, without changing any offsets (each letter becomes one
 * letter). A word is folded when it mixes Latin letters with letters from another alphabet in OTHER ("pаy" with a
 * Cyrillic "а", "ɑpprove" with an IPA "ɑ", "ᴀpprove" with a small capital; the ORTHOGRAPHY letters alone do not
 * count), or when every letter in it is a lookalike ("рау") and the text as a whole is mostly Latin letters. A word in
 * a Cyrillic or Greek text ("привет", "και" in a Greek message) is left alone. A letter with no Latin twin stays as
 * written, but its word is still reported.
 */
export function foldLookalikes(text: string): LookalikeFold {
  if (!OTHER_SCRIPT.test(text)) return { text, words: [] };
  const latinMostly = (text.match(LATIN_G)?.length ?? 0) > (text.match(OTHER_SCRIPT_G)?.length ?? 0);
  const words: [number, number][] = [];
  const out = text.replace(WORD, (word, offset: number) => {
    let other = false;
    for (const c of word) {
      if (OTHER_SCRIPT.test(c) && !ORTHOGRAPHY.has(c)) {
        other = true;
        break;
      }
    }
    if (!other) return word;
    const mixed = LATIN.test(word);
    if (!mixed) {
      if (!latinMostly) return word;
      for (const c of word) if (/\p{L}/u.test(c) && !CONFUSABLES.has(c)) return word;
    }
    const folded = [...word].map((c) => CONFUSABLES.get(c) ?? c).join("");
    words.push([offset, offset + word.length]);
    return folded;
  });
  return { text: out, words };
}
