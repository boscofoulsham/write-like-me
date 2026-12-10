// Greeting and sign-off detection for the first and last lines of a message.
import { STOPWORDS, countWords } from "./text.ts";

const GREETING_WORDS = "good morning|good afternoon|good evening|morning|afternoon|evening|hi|hey|hello|hiya|heya|dear|yo|howdy";
const NOT_NAMES = new Set(["there", "all", "team", "everyone", "everybody", "folks", "guys", "both", "friends", "again", "you", "mate"]);
const NOT_NAMES_LOWER = new Set(["thanks", "thank", "sorry", "please", "hope", "great", "wanted", "saw", "good", "quick", "ok", "okay", "yes", "no"]);
const GREETING = new RegExp(
  `^(?<word>${GREETING_WORDS})(?:[ \\t]+(?<name>\\{[a-z_]+\\}|[\\p{L}][\\p{L}'\u2019-]*(?:[ \\t]+[\\p{L}][\\p{L}'\u2019-]*)?))?(?<punct>[ \\t]*[,!.:\\-]*)$`,
  "iu",
);

/** Returns the greeting with the person's name replaced by {first_name}, or undefined when the line is not a greeting. */
export function detectGreeting(line: string): string | undefined {
  const trimmed = line.trim();
  const m = GREETING.exec(trimmed);
  if (!m?.groups) return undefined;
  const word = m.groups["word"] ?? "";
  const name = m.groups["name"];
  const punct = (m.groups["punct"] ?? "").trim();
  if (name === undefined) return `${word}${punct}`;
  // An anonymised name ("Hi {name},") is still a name.
  if (/^\{[a-z_]+\}$/.test(name)) return `${word} {first_name}${punct}`;
  const parts = name.split(/\s+/);
  const first = parts[0] ?? "";
  if (NOT_NAMES.has(first.toLowerCase())) return trimmed;
  const capitalised = /^\p{Lu}/u.test(first);
  const lowerLine = trimmed === trimmed.toLowerCase();
  if (!capitalised && !(lowerLine && !parts.some((p) => STOPWORDS.has(p.toLowerCase()) || NOT_NAMES_LOWER.has(p.toLowerCase())))) return undefined;
  return `${word} {first_name}${punct}`;
}

const SIGN_OFF_PHRASES = new Set([
  "thanks", "thanks so much", "thank you", "thank you so much", "many thanks", "thanks again", "thank you again", "thx", "ta",
  "cheers", "best", "best wishes", "best regards", "kind regards", "warm regards", "regards", "all the best", "warmly",
  "speak soon", "talk soon", "sincerely", "yours", "yours sincerely", "yours faithfully", "love", "take care", "many thanks",
  "kindest regards", "warm wishes", "have a good one", "have a great day", "looking forward",
]);

function isPhrase(line: string): boolean {
  return SIGN_OFF_PHRASES.has(line.trim().replace(/[,.!:\-\s]+$/u, "").toLowerCase());
}

function isName(line: string): boolean {
  const t = line.trim().replace(/[.!,]+$/u, "");
  if (isPhrase(t)) return false;
  return /^\p{Lu}[\p{L}'\u2019-]{1,20}(?:[ \t]+\p{Lu}[\p{L}'\u2019-]{1,20})?$/u.test(t) && !STOPWORDS.has(t.toLowerCase());
}

function isShort(line: string): boolean {
  return countWords(line) <= 6 && line.length <= 50;
}

/** Number of trailing non-empty lines that make up a sign-off (0 when there is none), and the sign-off text. */
export function detectSignOff(text: string): { text: string; lines: number } | undefined {
  const lines = text.replace(/\r\n?/g, "\n").split("\n").map((l) => l.trim()).filter((l) => l !== "");
  const last = lines[lines.length - 1];
  if (last === undefined || !isShort(last)) return undefined;
  const isLastPhrase = isPhrase(last);
  if (!isLastPhrase && !isName(last)) return undefined;
  let k = 1;
  if (!isLastPhrase) {
    while (k < 3 && lines.length - k - 1 >= 0) {
      const prev = lines[lines.length - k - 1] ?? "";
      if (!isShort(prev) || !isPhrase(prev)) break;
      k++;
    }
  }
  // A sign-off is never the whole message.
  if (lines.length - k < 1) return undefined;
  const block = lines.slice(lines.length - k);
  return { text: block.join("\n"), lines: k };
}
