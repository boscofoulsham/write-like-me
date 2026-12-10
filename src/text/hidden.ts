// Hidden characters: code points that render as nothing (or as nothing the reader can make out) yet travel with the
// text. A draft or a thread can carry a whole message in tag characters, and a profile can carry an instruction an
// agent reads but the person never sees. One module decides what is hidden, for two callers:
// - the fact checker reports them per line (hiddenCharacters, describeHidden; see hiddenCharactersWarning and
//   untrustedHiddenWarning in facts/check.ts), with FACT_CHECK_RULES;
// - the profile scan, `profile approve` and onboarding block, escape or strip them (hiddenFlags, hasHidden,
//   countHidden, escapeHidden, stripHidden), with PROFILE_RULES.
//
// Hidden, under both rule sets: tag characters (U+E0000-E007F) outside an emoji subdivision flag (U+1F3F4, tag
// letters, the cancel tag U+E007F: the flags of England, Scotland and Wales), private-use characters (U+E000-F8FF
// and planes 15 and 16), bidi controls (U+202A-202E, U+2066-2069, U+200E, U+200F, U+061C), every other format
// character (Unicode category Cf: zero-width space, word joiner, invisible operators, U+FEFF ...) except a zero-width
// joiner or non-joiner where a script or an emoji sequence needs it, and variation selectors that do not follow a
// base they can select for. Accents, combining marks and emoji themselves are ordinary characters.
//
// The two rule sets differ in the details below (HiddenRules names each one). The fact checker's are the stricter
// reading of a selector or joiner and the more lenient one of written format characters; the profile's are the
// reverse:
// - tags: the fact checker reports every code point of the tag block, the profile only the assigned (format) ones;
// - flag tags: the fact checker keeps a subdivision code (2 letters, then 1 to 4 letters or digits), the profile any
//   2 to 7 tag letters or digits;
// - variation selectors: the fact checker allows one only directly after its own kind of base (U+FE0E or U+FE0F after
//   an emoji, an ideographic selector after a Han ideograph, a Mongolian free variation selector U+180B-180D or
//   U+180F after a Mongolian letter) and never a second in a row; the profile allows U+FE00-FE0F and
//   U+E0100-E01EF after any emoji, pictograph, Han, Hiragana, Katakana or Hangul character, and does not check the
//   Mongolian ones;
// - joiners: the fact checker allows a zero-width joiner in an emoji sequence (skin tones and presentation selectors
//   skipped before it) and a joiner or non-joiner after a letter of a joining script, before another or at the end of
//   the word; the profile allows a zero-width joiner after an emoji, a skin tone, U+FE0F or a flag's cancel tag and
//   before a pictograph, and a joiner or non-joiner between any two characters of a joining script;
// - written format characters: the fact checker leaves alone a soft hyphen, the Arabic and Syriac number signs
//   (U+0600-0605, U+06DD, U+070F, U+0890-0891, U+08E2, U+110BD, U+110CD) and a byte order mark as the very first
//   character; the profile hides them;
// - the combining grapheme joiner U+034F: hidden for the fact checker, ordinary for the profile.
//
// Reading is one pass over the text, so it is linear, and it never evaluates the text.

/** What a hidden character is, as the fact checker's warning names it. */
export type HiddenKind = "tag" | "private-use" | "bidi" | "format" | "variation-selector";

/** The rules that differ between the two callers; see the header comment. */
export interface HiddenRules {
  /** "all": every code point in U+E0000-E007F is a tag character; "format": only U+E0001 and U+E0020-E007F. */
  tags: "all" | "format";
  /**
   * Which tags after U+1F3F4 make an emoji subdivision flag, kept whole with the cancel tag: "subdivision-code", 2
   * letters then 1 to 4 letters or digits (any tags U+E0020-E007E read, at most 7); "letters-or-digits", 2 to 7 tag
   * letters or digits.
   */
  flagTags: "subdivision-code" | "letters-or-digits";
  /** Which selectors are checked and after what they are allowed (see the header comment). */
  selectors: "after-own-base" | "after-emoji-or-cjk";
  /** Where a zero-width joiner or non-joiner is allowed (see the header comment). */
  joiners: "emoji-or-joining-letters" | "emoji-or-joining-script";
  /** Leave alone a soft hyphen, the Arabic and Syriac number signs and a byte order mark at the very start. */
  keepWrittenFormat: boolean;
  /** Report the combining grapheme joiner U+034F. */
  graphemeJoiner: boolean;
}

/** The fact checker's rules (facts/check.ts). */
export const FACT_CHECK_RULES: HiddenRules = {
  tags: "all",
  flagTags: "subdivision-code",
  selectors: "after-own-base",
  joiners: "emoji-or-joining-letters",
  keepWrittenFormat: true,
  graphemeJoiner: true,
};

/** The profile scan's, `profile approve`'s and onboarding's rules. */
export const PROFILE_RULES: HiddenRules = {
  tags: "format",
  flagTags: "letters-or-digits",
  selectors: "after-emoji-or-cjk",
  joiners: "emoji-or-joining-script",
  keepWrittenFormat: false,
  graphemeJoiner: false,
};

// ---------------------------------------------------------------------------------------------------------------
// Code points
// ---------------------------------------------------------------------------------------------------------------

const BIDI: ReadonlySet<number> = new Set([0x061c, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069]);
/** Format characters (Cf) that are written: the Arabic and Syriac signs that span the digits after them. */
const VISIBLE_FORMAT: ReadonlySet<number> = new Set([0x0600, 0x0601, 0x0602, 0x0603, 0x0604, 0x0605, 0x06dd, 0x070f, 0x0890, 0x0891, 0x08e2, 0x110bd, 0x110cd]);
const ZWNJ = 0x200c;
const ZWJ = 0x200d;
const SOFT_HYPHEN = 0x00ad;
const BOM = 0xfeff;
const CGJ = 0x034f;
const VS16 = 0xfe0f;
const BLACK_FLAG = 0x1f3f4;
const CANCEL_TAG = 0xe007f;

/** A cached test of one code point against a one-character pattern. */
function tester(re: RegExp): (code: number) => boolean {
  const cache = new Map<number, boolean>();
  return (code) => {
    let out = cache.get(code);
    if (out === undefined) {
      out = re.test(String.fromCodePoint(code));
      if (cache.size < 4096) cache.set(code, out);
    }
    return out;
  };
}

const isFormat = tester(/^\p{Cf}$/u);
const isEmoji = tester(/^\p{Emoji}$/u);
const isEmojiOrPictographic = tester(/^[\p{Emoji}\p{Extended_Pictographic}]$/u);
const isPictographic = tester(/^\p{Extended_Pictographic}$/u);
const isEmojiModifier = tester(/^\p{Emoji_Modifier}$/u);
const isHan = tester(/^\p{Script=Han}$/u);
const isCjk = tester(/^[\p{Script_Extensions=Han}\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}\p{Script_Extensions=Hangul}]$/u);
const isMongolian = tester(/^\p{Script=Mongolian}$/u);
const isLetterOrMark = tester(/^[\p{L}\p{M}]$/u);
// Scripts in which a zero-width joiner or non-joiner between letters changes how they join or conjoin.
const inJoiningScript = tester(
  /^[\p{Script_Extensions=Arabic}\p{Script_Extensions=Syriac}\p{Script_Extensions=Thaana}\p{Script_Extensions=Nko}\p{Script_Extensions=Mongolian}\p{Script_Extensions=Devanagari}\p{Script_Extensions=Bengali}\p{Script_Extensions=Gurmukhi}\p{Script_Extensions=Gujarati}\p{Script_Extensions=Oriya}\p{Script_Extensions=Tamil}\p{Script_Extensions=Telugu}\p{Script_Extensions=Kannada}\p{Script_Extensions=Malayalam}\p{Script_Extensions=Sinhala}\p{Script_Extensions=Tibetan}\p{Script_Extensions=Myanmar}\p{Script_Extensions=Khmer}]$/u,
);

const isTag = (c: number) => c >= 0xe0000 && c <= 0xe007f;
const isPrivateUse = (c: number) => (c >= 0xe000 && c <= 0xf8ff) || (c >= 0xf0000 && c <= 0xffffd) || (c >= 0x100000 && c <= 0x10fffd);
const isLineBreak = (c: number) => c === 0x0a || c === 0x0d || c === 0x2028 || c === 0x2029 || c === 0x85 || c === 0x0b || c === 0x0c;
/** U+FE00-FE0F and U+E0100-E01EF. */
const isStandardSelector = (c: number) => (c >= 0xfe00 && c <= 0xfe0f) || (c >= 0xe0100 && c <= 0xe01ef);
/** The Mongolian free variation selectors U+180B-180D and U+180F. */
const isMongolianSelector = (c: number) => (c >= 0x180b && c <= 0x180d) || c === 0x180f;
/** A tag letter or digit, as an emoji subdivision flag spells its region ("gbeng"). */
const isFlagTag = (c: number) => (c >= 0xe0030 && c <= 0xe0039) || (c >= 0xe0061 && c <= 0xe007a);

function isSelector(c: number, rules: HiddenRules): boolean {
  return isStandardSelector(c) || (rules.selectors === "after-own-base" && isMongolianSelector(c));
}

/**
 * Every character either rule set may report, or that starts a pair outside the Basic Multilingual Plane: a quick
 * pre-test, so text with none (the usual case) is read with one regex.
 */
// eslint-disable-next-line no-misleading-character-class -- variation selectors are matched one by one, on purpose
const QUICK = /[\u00AD\u034F\u0600-\u0605\u061C\u06DD\u070F\u0890\u0891\u08E2\u180B-\u180F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFE00-\uFE0F\uFEFF\uFFF9-\uFFFB\uE000-\uF8FF\u{10000}-\u{10FFFF}]/u;

// ---------------------------------------------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------------------------------------------

/**
 * The length of an emoji subdivision flag's tags (the cancel tag included) starting at cps[i], right after U+1F3F4,
 * or 0 (see HiddenRules.flagTags).
 */
function flagTagsAt(cps: readonly number[], i: number, rules: HiddenRules): number {
  if (cps[i - 1] !== BLACK_FLAG) return 0;
  let k = i;
  if (rules.flagTags === "letters-or-digits") {
    while (k < cps.length && isFlagTag(cps[k] as number) && k - i < 7) k++;
    return k - i >= 2 && cps[k] === CANCEL_TAG ? k - i + 1 : 0;
  }
  while (k < cps.length && k - i < 7 && (cps[k] as number) >= 0xe0020 && (cps[k] as number) <= 0xe007e) k++;
  if (cps[k] !== CANCEL_TAG) return 0;
  const code = cps.slice(i, k).map((c) => String.fromCharCode(c - 0xe0000)).join("");
  return /^[a-z]{2}[a-z0-9]{1,4}$/.test(code) ? k - i + 1 : 0;
}

/** The code point before index i, skipping emoji modifiers and presentation selectors. */
function emojiBaseBefore(cps: readonly number[], i: number): number | undefined {
  let k = i - 1;
  while (k >= 0 && ((cps[k] as number) === VS16 || (cps[k] as number) === 0xfe0e || isEmojiModifier(cps[k] as number))) k--;
  return k >= 0 ? cps[k] : undefined;
}

/** A zero-width joiner or non-joiner at cps[i] that an emoji sequence or a joining script needs. */
function joinerAllowed(cps: readonly number[], i: number, rules: HiddenRules): boolean {
  const prev = cps[i - 1];
  const next = cps[i + 1];
  if (prev === undefined || next === undefined) return false;
  if (rules.joiners === "emoji-or-joining-script") {
    if (cps[i] === ZWJ && isPictographic(next) && (isPictographic(prev) || isEmojiModifier(prev) || prev === VS16 || prev === CANCEL_TAG)) return true;
    return inJoiningScript(prev) && inJoiningScript(next);
  }
  if (cps[i] === ZWJ) {
    const base = emojiBaseBefore(cps, i);
    if (base !== undefined && (isPictographic(base) || isEmojiModifier(base)) && isPictographic(next)) return true;
  }
  // Between two letters or marks of a joining script, or at the end of a word of one ("\u0D28\u0D4D\u200D " is an
  // old-style Malayalam chillu): a second joiner in a row has a joiner before it, so a run of them is still reported.
  if (!isLetterOrMark(prev) || !inJoiningScript(prev)) return false;
  return isLetterOrMark(next) ? inJoiningScript(next) : !isFormat(next) && !isSelector(next, rules) && !isTag(next);
}

/** A variation selector at cps[i] after a base it may follow. */
function selectorAllowed(cps: readonly number[], i: number, rules: HiddenRules): boolean {
  const c = cps[i] as number;
  const prev = cps[i - 1];
  if (prev === undefined) return false;
  if (rules.selectors === "after-emoji-or-cjk") return isEmojiOrPictographic(prev) || isCjk(prev);
  if (isSelector(prev, rules)) return false;
  if (isMongolianSelector(c)) return isMongolian(prev) && isLetterOrMark(prev);
  if ((c === 0xfe0e || c === VS16) && isEmoji(prev)) return true;
  return isHan(prev);
}

/** The kind of hidden character at cps[i], or null when it is visible or allowed where it is. */
function kindAt(cps: readonly number[], i: number, rules: HiddenRules): HiddenKind | null {
  const c = cps[i] as number;
  if (c < 0xad) return null;
  if (isTag(c)) return rules.tags === "all" || isFormat(c) ? "tag" : null;
  if (isPrivateUse(c)) return "private-use";
  if (BIDI.has(c)) return "bidi";
  if (isSelector(c, rules)) return selectorAllowed(cps, i, rules) ? null : "variation-selector";
  if (c === CGJ) return rules.graphemeJoiner ? "format" : null;
  if (!isFormat(c)) return null;
  if (rules.keepWrittenFormat && (c === SOFT_HYPHEN || VISIBLE_FORMAT.has(c) || (c === BOM && i === 0))) return null;
  if ((c === ZWJ || c === ZWNJ) && joinerAllowed(cps, i, rules)) return null;
  return "format";
}

interface Scan {
  /** The text's code points, as `[...text]` splits it. */
  chars: string[];
  cps: number[];
  /** The kind of each hidden code point, null for the others. */
  kinds: (HiddenKind | null)[];
}

/** Classifies every code point of the text; null when none is hidden. */
function scan(text: string, rules: HiddenRules): Scan | null {
  if (!QUICK.test(text)) return null;
  const chars = [...text];
  const cps = chars.map((ch) => ch.codePointAt(0) ?? 0);
  const kinds = new Array<HiddenKind | null>(chars.length).fill(null);
  let any = false;
  for (let i = 0; i < cps.length; i++) {
    const flag = flagTagsAt(cps, i, rules);
    if (flag > 0) {
      i += flag - 1;
      continue;
    }
    const kind = kindAt(cps, i, rules);
    if (kind === null) continue;
    kinds[i] = kind;
    any = true;
  }
  return any ? { chars, cps, kinds } : null;
}

// ---------------------------------------------------------------------------------------------------------------
// Reporting (the fact checker)
// ---------------------------------------------------------------------------------------------------------------

export interface HiddenLine {
  /** 1-based line number. */
  line: number;
  /** 1-based column (in UTF-16 code units, as an editor counts) of the first hidden character on the line. */
  column: number;
  counts: Partial<Record<HiddenKind, number>>;
}

/** Every line of the text that holds a hidden character, in order (the fact checker's rules unless others are given). */
export function hiddenCharacters(text: string, rules: HiddenRules = FACT_CHECK_RULES): HiddenLine[] {
  const s = scan(text, rules);
  if (s === null) return [];
  const out: HiddenLine[] = [];
  let line = 1;
  let lineStart = 0;
  let offset = 0;
  let current: HiddenLine | null = null;
  for (let i = 0; i < s.cps.length; offset += (s.chars[i] as string).length, i++) {
    const c = s.cps[i] as number;
    if (isLineBreak(c)) {
      // "\r\n" is one break.
      if (!(c === 0x0d && s.cps[i + 1] === 0x0a)) {
        line++;
        lineStart = offset + 1;
      }
      continue;
    }
    const kind = s.kinds[i];
    if (kind === null || kind === undefined) continue;
    if (!current || current.line !== line) {
      current = { line, column: offset - lineStart + 1, counts: {} };
      out.push(current);
    }
    current.counts[kind] = (current.counts[kind] ?? 0) + 1;
  }
  return out;
}

const NAMES: Record<HiddenKind, [string, string]> = {
  tag: ["tag character", "tag characters"],
  "private-use": ["private-use character", "private-use characters"],
  bidi: ["bidi control", "bidi controls"],
  format: ["zero-width or other format character", "zero-width or other format characters"],
  "variation-selector": ["stray variation selector", "stray variation selectors"],
};
const ORDER: readonly HiddenKind[] = ["tag", "private-use", "bidi", "format", "variation-selector"];

/** "line 1: 43 tag characters; line 3: 1 bidi control and 2 zero-width or other format characters". */
export function describeHidden(lines: readonly HiddenLine[], maxLines = 5): string {
  const parts = lines.slice(0, maxLines).map((l) => {
    const kinds = ORDER.filter((k) => (l.counts[k] ?? 0) > 0).map((k) => {
      const n = l.counts[k] as number;
      return `${n} ${NAMES[k][n === 1 ? 0 : 1]}`;
    });
    const listed = kinds.length <= 1 ? (kinds[0] ?? "") : `${kinds.slice(0, -1).join(", ")} and ${kinds[kinds.length - 1] as string}`;
    return `line ${l.line}: ${listed}`;
  });
  const more = lines.length - maxLines;
  return more > 0 ? `${parts.join("; ")}; and ${more} more line${more === 1 ? "" : "s"}` : parts.join("; ");
}

// ---------------------------------------------------------------------------------------------------------------
// Flags, escapes and stripping (the profile scan, profile approve and onboarding)
// ---------------------------------------------------------------------------------------------------------------

/**
 * For each code point of the text (as `[...text]` splits it), whether it is a hidden character. Returns null when
 * there is none, which is the usual case and is found with one quick test.
 */
export function hiddenFlags(text: string, rules: HiddenRules): { chars: string[]; hidden: boolean[] } | null {
  const s = scan(text, rules);
  return s === null ? null : { chars: s.chars, hidden: s.kinds.map((k) => k !== null) };
}

/** True when the text holds at least one hidden character. */
export function hasHidden(text: string, rules: HiddenRules): boolean {
  return hiddenFlags(text, rules) !== null;
}

/** The text with its hidden characters removed (emoji sequences, accents and joiners a script needs are kept). */
export function stripHidden(text: string, rules: HiddenRules): string {
  const f = hiddenFlags(text, rules);
  if (f === null) return text;
  let out = "";
  f.chars.forEach((ch, i) => {
    if (!f.hidden[i]) out += ch;
  });
  return out;
}

/** The escape for one character: "\\u200b" in the Basic Multilingual Plane, "\\u{e0041}" outside it. */
function escapeChar(ch: string): string {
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
export function escapeHidden(text: string, rules: HiddenRules): string {
  const f = hiddenFlags(text, rules);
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
export function countHidden(text: string, rules: HiddenRules): number {
  return hiddenFlags(text, rules)?.hidden.filter(Boolean).length ?? 0;
}
