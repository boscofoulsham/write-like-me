// Letters from other alphabets that look like Latin ones: a Cyrillic "а" in "As аgreed" or a Greek "ο" in "sοrt
// code" hides a phrase from every pattern in the fact checker while reading the same to a person. prepare
// (normalise.ts) folds them to Latin before anything is matched, and the draft reports each word it folded as a
// claim of kind "lookalike" (see extract.ts), which no source backs.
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
]);

const LATIN = /[A-Za-z]/;
/** A Cyrillic or Greek letter. */
export const OTHER_SCRIPT = /[Ͱ-ϿЀ-ԯ]/;
const OTHER_SCRIPT_G = /[Ͱ-ϿЀ-ԯ]/g;
const LATIN_G = /[A-Za-z]/g;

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
 * letter). A word is folded when it mixes Latin and Cyrillic or Greek letters ("pаy" with a Cyrillic "а"), or when
 * every letter in it is a lookalike ("рау") and the text as a whole is mostly Latin letters. A word in a Cyrillic or
 * Greek text ("привет", "και" in a Greek message) is left alone.
 */
export function foldLookalikes(text: string): LookalikeFold {
  if (!OTHER_SCRIPT.test(text)) return { text, words: [] };
  const latinMostly = (text.match(LATIN_G)?.length ?? 0) > (text.match(OTHER_SCRIPT_G)?.length ?? 0);
  const words: [number, number][] = [];
  const out = text.replace(WORD, (word, offset: number) => {
    if (!OTHER_SCRIPT.test(word)) return word;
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
