// Proper nouns: runs of capitalised words that are not stopwords ("Max", "University of Oxford", "John F. Kennedy"),
// and the name after a greeting ("Hi Sam,"). A lone capitalised word at a sentence start counts only as a sign-off
// name on a line of its own or before a verb that shows it is a person ("Max suggested I ...").

import { ABBREVIATIONS, NAME_CONNECTORS, PERSON_VERBS_AFTER_NAME, STOPWORDS } from "../lexicon/words.ts";
import { WORD_RE, normaliseNameToken } from "../normalise.ts";
import { each, isFree, occupy, type State } from "./state.ts";

const RE = {
  greeting:
    /^[ \t]*(?:[Hh]i|[Hh]ey|[Hh]ello|[Dd]ear|[Hh]iya|[Hh]eya|[Hh]owdy|[Mm]orning|[Gg]ood[ \t]+(?:[Mm]orning|[Aa]fternoon|[Ee]vening)|[Aa]fternoon|[Ee]vening)(?:[ \t]+|[ \t]*,[ \t]*)(?<name>\p{Lu}[\p{L}\p{M}'-]*(?:[ \t]+\p{Lu}[\p{L}\p{M}'-]*){0,2})/dgmu,
};

// Sentence-start words that are almost always ordinary words even when another capitalised word follows.
const COMMON_STARTER = /^(?:\p{L}+ly|\p{L}+ing|\p{L}+ed)$/u;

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

export function extractGreetingNames(st: State): void {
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

export function extractProperNouns(st: State): void {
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
