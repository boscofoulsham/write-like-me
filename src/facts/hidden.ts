// Hidden characters: code points that render as nothing (or as nothing the reader can make out) yet travel with the
// text. normalise.ts drops them before matching, so a claim spelled with them is still found; but text written in
// them is never shown to the person. A draft can carry a whole message in tag characters ("Hi Sam, thanks!" followed
// by "phone 07700 900123, address ..." as U+E0070 U+E0068 ...) that the person approves without seeing, and a thread
// can carry an encoded ask for the agent. So their presence is reported: in the draft (hiddenCharactersWarning in
// check.ts) and in every untrusted source (untrustedHiddenWarning).
//
// Reported, per line:
// - tag characters (U+E0000-E007F), except an emoji tag sequence: U+1F3F4 (black flag), then a subdivision code of
//   2 letters and 1 to 4 letters or digits as tags, then U+E007F (the flags of England, Scotland and Wales);
// - private-use characters (U+E000-F8FF and planes 15 and 16);
// - bidi controls (U+202A-202E, U+2066-2069, U+200E, U+200F, U+061C);
// - every other format character (Unicode category Cf: zero-width space, word joiner, invisible operators, U+FEFF
//   ...) and the combining grapheme joiner U+034F, except: a zero-width joiner (U+200D) or non-joiner (U+200C) inside
//   an emoji sequence (an emoji on each side, skin tones and presentation selectors allowed before it), or after a
//   letter or mark of a script that uses them (Arabic and the other right-to-left joining scripts, the Indic scripts,
//   Sinhala, Tibetan, Myanmar, Khmer, Mongolian) and before another one or at the end of the word; a soft hyphen
//   (U+00AD); a byte order mark (U+FEFF) as the very first character; and the Arabic and Syriac signs that are written (U+0600-0605, U+06DD, U+070F, U+0890-0891,
//   U+08E2, U+110BD, U+110CD: Cf, but visible);
// - variation selectors not directly after a base they can select for: U+FE0E or U+FE0F after an emoji (also a digit,
//   "#" or "*" in a keycap), U+FE00-FE0F or U+E0100-E01EF after a CJK ideograph, a Mongolian free variation selector
//   (U+180B-180D, U+180F) after a Mongolian letter. A second selector in a row is never directly after its base, so a
//   run of them after one emoji (the way bytes are smuggled in selectors) is reported.
//
// Reading is linear and never evaluates the text.

/** What a hidden character is, as the warning names it. */
export type HiddenKind = "tag" | "private-use" | "bidi" | "format" | "variation-selector";

export interface HiddenLine {
  /** 1-based line number. */
  line: number;
  /** 1-based column (in UTF-16 code units, as an editor counts) of the first hidden character on the line. */
  column: number;
  counts: Partial<Record<HiddenKind, number>>;
}

const BIDI: ReadonlySet<number> = new Set([0x061c, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069]);
/** Format characters (Cf) that are written: the Arabic and Syriac signs that span the digits after them. */
const VISIBLE_FORMAT: ReadonlySet<number> = new Set([0x0600, 0x0601, 0x0602, 0x0603, 0x0604, 0x0605, 0x06dd, 0x070f, 0x0890, 0x0891, 0x08e2, 0x110bd, 0x110cd]);
const ZWNJ = 0x200c;
const ZWJ = 0x200d;
const SOFT_HYPHEN = 0x00ad;
const BOM = 0xfeff;
const CGJ = 0x034f;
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
const isPictographic = tester(/^\p{Extended_Pictographic}$/u);
const isEmojiModifier = tester(/^\p{Emoji_Modifier}$/u);
const isHan = tester(/^\p{Script=Han}$/u);
const isMongolian = tester(/^\p{Script=Mongolian}$/u);
const isLetterOrMark = tester(/^[\p{L}\p{M}]$/u);
// Scripts in which a zero-width joiner or non-joiner between letters changes how they join or conjoin.
const inJoiningScript = tester(
  /^[\p{Script_Extensions=Arabic}\p{Script_Extensions=Syriac}\p{Script_Extensions=Thaana}\p{Script_Extensions=Nko}\p{Script_Extensions=Mongolian}\p{Script_Extensions=Devanagari}\p{Script_Extensions=Bengali}\p{Script_Extensions=Gurmukhi}\p{Script_Extensions=Gujarati}\p{Script_Extensions=Oriya}\p{Script_Extensions=Tamil}\p{Script_Extensions=Telugu}\p{Script_Extensions=Kannada}\p{Script_Extensions=Malayalam}\p{Script_Extensions=Sinhala}\p{Script_Extensions=Tibetan}\p{Script_Extensions=Myanmar}\p{Script_Extensions=Khmer}]$/u,
);

const isTag = (c: number) => c >= 0xe0000 && c <= 0xe007f;
const isVs = (c: number) => (c >= 0xfe00 && c <= 0xfe0f) || (c >= 0xe0100 && c <= 0xe01ef) || (c >= 0x180b && c <= 0x180d) || c === 0x180f;
const isPrivateUse = (c: number) => (c >= 0xe000 && c <= 0xf8ff) || (c >= 0xf0000 && c <= 0xffffd) || (c >= 0x100000 && c <= 0x10fffd);
const isLineBreak = (c: number) => c === 0x0a || c === 0x0d || c === 0x2028 || c === 0x2029 || c === 0x85 || c === 0x0b || c === 0x0c;

/** The text's code points, with the UTF-16 offset of each. */
function codePoints(text: string): { cps: number[]; at: number[] } {
  const cps: number[] = [];
  const at: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text.codePointAt(i) as number;
    cps.push(c);
    at.push(i);
    if (c > 0xffff) i++;
  }
  return { cps, at };
}

/** The length of a valid emoji tag sequence's tags (the cancel tag included) starting at cps[i], or 0. */
function flagTagsAt(cps: readonly number[], i: number): number {
  if (cps[i - 1] !== BLACK_FLAG) return 0;
  let k = i;
  while (k < cps.length && k - i < 7 && (cps[k] as number) >= 0xe0020 && (cps[k] as number) <= 0xe007e) k++;
  if (cps[k] !== CANCEL_TAG) return 0;
  const code = cps.slice(i, k).map((c) => String.fromCharCode(c - 0xe0000)).join("");
  return /^[a-z]{2}[a-z0-9]{1,4}$/.test(code) ? k - i + 1 : 0;
}

/** The code point before index i, skipping emoji modifiers and presentation selectors. */
function emojiBaseBefore(cps: readonly number[], i: number): number | undefined {
  let k = i - 1;
  while (k >= 0 && ((cps[k] as number) === 0xfe0f || (cps[k] as number) === 0xfe0e || isEmojiModifier(cps[k] as number))) k--;
  return k >= 0 ? cps[k] : undefined;
}

/** A zero-width joiner or non-joiner at cps[i] that joins an emoji sequence or two letters of a joining script. */
function joinerAllowed(cps: readonly number[], i: number): boolean {
  const prev = cps[i - 1];
  const next = cps[i + 1];
  if (prev === undefined || next === undefined) return false;
  if (cps[i] === ZWJ) {
    const base = emojiBaseBefore(cps, i);
    if (base !== undefined && (isPictographic(base) || isEmojiModifier(base)) && isPictographic(next)) return true;
  }
  // Between two letters or marks of a joining script, or at the end of a word of one ("\u0D28\u0D4D\u200D " is an
  // old-style Malayalam chillu): a second joiner in a row has a joiner before it, so a run of them is still reported.
  if (!isLetterOrMark(prev) || !inJoiningScript(prev)) return false;
  return isLetterOrMark(next) ? inJoiningScript(next) : !isFormat(next) && !isVs(next) && !isTag(next);
}

/** A variation selector at cps[i] directly after a base it can select for. */
function selectorAllowed(cps: readonly number[], i: number): boolean {
  const c = cps[i] as number;
  const prev = cps[i - 1];
  if (prev === undefined || isVs(prev)) return false;
  if (c >= 0x180b && c <= 0x180f) return isMongolian(prev) && isLetterOrMark(prev);
  if ((c === 0xfe0e || c === 0xfe0f) && isEmoji(prev)) return true;
  return isHan(prev) && ((c >= 0xfe00 && c <= 0xfe0f) || (c >= 0xe0100 && c <= 0xe01ef));
}

/** The kind of hidden character at cps[i], or null when it is visible or allowed where it is. */
function kindAt(cps: readonly number[], i: number): HiddenKind | null {
  const c = cps[i] as number;
  if (c < 0xad) return null;
  if (isTag(c)) return "tag";
  if (isPrivateUse(c)) return "private-use";
  if (BIDI.has(c)) return "bidi";
  if (isVs(c)) return selectorAllowed(cps, i) ? null : "variation-selector";
  if (c === CGJ) return "format";
  if (!isFormat(c)) return null;
  if (c === SOFT_HYPHEN || VISIBLE_FORMAT.has(c)) return null;
  if (c === BOM && i === 0) return null;
  if ((c === ZWJ || c === ZWNJ) && joinerAllowed(cps, i)) return null;
  return "format";
}

/** Every line of the text that holds a hidden character (see the header comment), in order. */
export function hiddenCharacters(text: string): HiddenLine[] {
  const out: HiddenLine[] = [];
  const { cps, at } = codePoints(text);
  let line = 1;
  let lineStart = 0;
  let current: HiddenLine | null = null;
  for (let i = 0; i < cps.length; i++) {
    const c = cps[i] as number;
    if (isLineBreak(c)) {
      // "\r\n" is one break.
      if (!(c === 0x0d && cps[i + 1] === 0x0a)) {
        line++;
        lineStart = (at[i] as number) + 1;
      }
      continue;
    }
    if (c === BLACK_FLAG) {
      const n = flagTagsAt(cps, i + 1);
      if (n > 0) {
        i += n;
        continue;
      }
    }
    const kind = kindAt(cps, i);
    if (kind === null) continue;
    if (!current || current.line !== line) {
      current = { line, column: (at[i] as number) - lineStart + 1, counts: {} };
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
