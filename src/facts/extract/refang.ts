// Defanged and spelled-out links ("evil[.]com/reg", "hxxps://", "ops[at]evil[.]com", "evil dot com slash reg"): a
// copy of the text with the dots, slashes, "@" and schemes put back, each character mapped to where it came from, so
// extractLinks can read the links in it.

import { SITE_TLDS, SPOKEN_TLDS } from "../lexicon/links.ts";
import { STOPWORDS } from "../lexicon/words.ts";

// Defanged dots, "@" and schemes: "[.]", "(.)", "{.}", "[dot]", "(dot)", "[at]", "(at)", "hxxp", "[:]", "[/]".
const DEFANG = /\[\.\]|\(\.\)|\{\.\}|\[dot\]|\(dot\)|\{dot\}|\[at\]|\(at\)|\{at\}|\[:\]|\[\/\]|\bhxxp(?=s?(?:\[:\]|:)\/\/)/giu;

// A spelled-out dot between a label and a top-level domain ("evil dot com"); a spelled-out slash after a link
// ("evil dot com slash reg"). The label must not be a common word ("the dot net framework").
const SPOKEN_DOT = /(?<=[\p{L}\p{N}-])[ \t]+(?:dot|DOT)[ \t]+(?=[a-z]{2,24}(?![\p{L}\p{N}]))/gu;

const SPOKEN_SLASH = /[ \t]+(?:slash|SLASH)[ \t]+(?=[\p{L}\p{N}])/gu;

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
export function refang(text: string): Refanged | null {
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
