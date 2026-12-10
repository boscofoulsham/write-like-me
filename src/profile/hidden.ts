// Characters a reader cannot see but an agent reads: tag characters (U+E0000 to U+E007F, which can spell out a whole
// hidden sentence after a visible one), private-use characters, bidi controls and every other format character
// (zero-width space, word joiner, soft hyphen, BOM, invisible operators), and variation selectors that do not follow
// an emoji or a CJK ideograph. Some of these are part of ordinary writing, and are kept:
//   - a zero-width joiner inside an emoji sequence (woman technologist, U+1F469 U+200D U+1F4BB; rainbow flag), and a
//     zero-width joiner or non-joiner between two letters of a script that needs it (Arabic and Persian, the Indic
//     scripts, Sinhala, Khmer, Myanmar and others);
//   - the tag characters of an emoji subdivision flag (the England, Scotland and Wales flags: U+1F3F4, then two to
//     seven tag letters or digits, then the cancel tag U+E007F);
//   - a variation selector after an emoji or emoji-capable character (a red heart, U+2764 U+FE0F; a keycap "1") or
//     after a CJK ideograph (ideographic variation sequences).
// Accents, combining marks and emoji themselves are ordinary characters and never hidden.
// Everything here is one pass over the text, so it is linear.

const ZWNJ = 0x200c;
const ZWJ = 0x200d;
const CANCEL_TAG = 0xe007f;
const BLACK_FLAG = 0x1f3f4;

const FORMAT = /\p{Cf}/u;
const PICTOGRAPHIC = /\p{Extended_Pictographic}/u;
const EMOJI_MODIFIER = /\p{Emoji_Modifier}/u;
const EMOJI = /[\p{Emoji}\p{Extended_Pictographic}]/u;
const CJK = /[\p{Script_Extensions=Han}\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}\p{Script_Extensions=Hangul}]/u;
/** Scripts where a zero-width joiner or non-joiner between two letters changes how they join or form a conjunct. */
const JOINING_SCRIPT =
  /[\p{Script_Extensions=Arabic}\p{Script_Extensions=Syriac}\p{Script_Extensions=Nko}\p{Script_Extensions=Mongolian}\p{Script_Extensions=Devanagari}\p{Script_Extensions=Bengali}\p{Script_Extensions=Gurmukhi}\p{Script_Extensions=Gujarati}\p{Script_Extensions=Oriya}\p{Script_Extensions=Tamil}\p{Script_Extensions=Telugu}\p{Script_Extensions=Kannada}\p{Script_Extensions=Malayalam}\p{Script_Extensions=Sinhala}\p{Script_Extensions=Khmer}\p{Script_Extensions=Myanmar}\p{Script_Extensions=Tibetan}\p{Script_Extensions=Thaana}]/u;

function isTag(c: number): boolean {
  return c >= 0xe0000 && c <= 0xe007f;
}
function isPrivateUse(c: number): boolean {
  return (c >= 0xe000 && c <= 0xf8ff) || (c >= 0xf0000 && c <= 0xffffd) || (c >= 0x100000 && c <= 0x10fffd);
}
function isVariationSelector(c: number): boolean {
  return (c >= 0xfe00 && c <= 0xfe0f) || (c >= 0xe0100 && c <= 0xe01ef);
}
/** A tag letter or digit, as an emoji subdivision flag spells its region ("gbeng"). */
function isFlagTag(c: number): boolean {
  return (c >= 0xe0030 && c <= 0xe0039) || (c >= 0xe0061 && c <= 0xe007a);
}

/** True for characters that are hidden whatever is around them; contextual ones are checked in hiddenFlags. */
function maybeHidden(ch: string, c: number): boolean {
  return isPrivateUse(c) || isVariationSelector(c) || (c > 0x7f && FORMAT.test(ch));
}

/** Every character hiddenFlags may report, or that starts a pair outside the Basic Multilingual Plane: a quick pre-test. */
// eslint-disable-next-line no-misleading-character-class -- variation selectors are matched one by one, on purpose
const QUICK = /[\u00AD\u0600-\u0605\u061C\u06DD\u070F\u0890\u0891\u08E2\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFE00-\uFE0F\uFEFF\uFFF9-\uFFFB\uE000-\uF8FF\u{10000}-\u{10FFFF}]/u;

/**
 * For each code point of the text (as `[...text]` splits it), whether it is a hidden character. Returns null when
 * there is none, which is the usual case and is found with one quick test.
 */
export function hiddenFlags(text: string): { chars: string[]; hidden: boolean[] } | null {
  if (!QUICK.test(text)) return null;
  const chars = [...text];
  const codes = chars.map((ch) => ch.codePointAt(0) ?? 0);
  const hidden = new Array<boolean>(chars.length).fill(false);
  let any = false;
  for (let i = 0; i < chars.length; i++) {
    const c = codes[i] ?? 0;
    const ch = chars[i] ?? "";
    if (!maybeHidden(ch, c)) continue;
    // An emoji subdivision flag: U+1F3F4, two to seven tag letters or digits, the cancel tag. Kept whole.
    if (c === BLACK_FLAG) continue;
    if (isTag(c) && isFlagTag(c) && codes[i - 1] === BLACK_FLAG) {
      let j = i;
      while (j < chars.length && isFlagTag(codes[j] ?? 0) && j - i < 7) j++;
      if (j - i >= 2 && codes[j] === CANCEL_TAG) {
        i = j;
        continue;
      }
    }
    const prev = chars[i - 1] ?? "";
    const next = chars[i + 1] ?? "";
    const pc = codes[i - 1] ?? -1;
    if (c === ZWJ && PICTOGRAPHIC.test(next) && (PICTOGRAPHIC.test(prev) || EMOJI_MODIFIER.test(prev) || pc === 0xfe0f || pc === CANCEL_TAG)) continue;
    if ((c === ZWJ || c === ZWNJ) && JOINING_SCRIPT.test(prev) && JOINING_SCRIPT.test(next)) continue;
    if (isVariationSelector(c) && (EMOJI.test(prev) || CJK.test(prev))) continue;
    hidden[i] = true;
    any = true;
  }
  return any ? { chars, hidden } : null;
}

/** True when the text holds at least one hidden character. */
export function hasHidden(text: string): boolean {
  return hiddenFlags(text) !== null;
}

/** The text with its hidden characters removed (emoji sequences, accents and joiners a script needs are kept). */
export function stripHidden(text: string): string {
  const f = hiddenFlags(text);
  if (f === null) return text;
  let out = "";
  f.chars.forEach((ch, i) => {
    if (!f.hidden[i]) out += ch;
  });
  return out;
}

/** The escape for one character: "\\u200b" in the Basic Multilingual Plane, "\\u{e0041}" outside it. */
export function escapeChar(ch: string): string {
  const c = ch.codePointAt(0) ?? 0;
  return c > 0xffff ? `\\u{${c.toString(16)}}` : `\\u${c.toString(16).padStart(4, "0")}`;
}

/** C0 and C1 control characters (other than tab, line feed and a carriage return before a line feed), and the line and paragraph separators. */
function isControl(c: number): boolean {
  return (c <= 0x1f && c !== 0x09 && c !== 0x0a && c !== 0x0d) || (c >= 0x7f && c <= 0x9f) || c === 0x2028 || c === 0x2029;
}

/**
 * The text with every hidden character, and every control character, written as a \u escape, so a person reading it
 * in a terminal sees that something is there. Tab, line feed and a carriage return before a line feed are kept.
 * Nothing is dropped. Returns the text unchanged when there is nothing to escape.
 */
export function escapeHidden(text: string): string {
  const f = hiddenFlags(text);
  const chars = f?.chars ?? [...text];
  let changed = false;
  let out = "";
  chars.forEach((ch, i) => {
    const c = ch.codePointAt(0) ?? 0;
    const loneReturn = c === 0x0d && chars[i + 1] !== "\n";
    if (f?.hidden[i] === true || isControl(c) || loneReturn) {
      out += escapeChar(ch);
      changed = true;
    } else out += ch;
  });
  return changed ? out : text;
}

/** How many hidden characters the text holds. */
export function countHidden(text: string): number {
  return hiddenFlags(text)?.hidden.filter(Boolean).length ?? 0;
}
