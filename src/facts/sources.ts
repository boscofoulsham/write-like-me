// Which sources the fact checker trusts.
//
// Trust is by exact name, and the list is short: "request" (what the person asked for), "facts" and "memory" (the
// person's own facts), each alone or followed by "-" and a number ("facts-2", "Memory-10"; case and surrounding
// spaces do not matter), and "profile" (built by profileFactSource, with its own limits). Every other name
// ("thread", "email", "message", "reply", "notes", and also near misses such as "request-from-lena",
// "memory:thread" or "facts.email") is untrusted and treated like the thread: someone else may have written it, so
// a claim only it backs is thread-only, and the risky ones are confirmed with the person before sending (see
// check.ts). The CLI refuses a near miss (isLookalikeSourceName) so a typo cannot quietly drop a source's trust.
//
// A facts or memory file in commonplace's format (lines tagged "[stated]", "[inferred]" or "[observed]") is the
// person's word only in its [stated] lines: the rest was concluded or seen by an agent, and is untrusted like the
// thread (splitStated).
//
// The request is trusted, but people paste the message they want answered into it. A pasted part is untrusted:
// lines quoted with ">", and everything from an "On <date> ... wrote:" line, a "From:" / "Sent:" / "Subject:" header
// block, a "Name <address> date" header line, a "-----Original Message-----" line, a "reply to this:" style line, a
// chat app's header line (WhatsApp "[10/12/2026, 10:42] Lena Marsh:" or "10/12/2026, 10:42 - Lena Marsh:", Slack
// "Lena Marsh  10:42 AM", LinkedIn "Lena Marsh sent the following messages at 10:42 AM"), or a greeting line ("Hi
// Bosco,", "Dear Ms Marsh,", "hey bosco,", or a name and an ask: "Bosco, please ...") after the person's own first
// line onwards.
//
// The split is a heuristic: a message pasted with none of these marks stays in the request. So a request whose own
// words mention a payment or an approval gets a warning (pastedMessageWarning), and the money, account numbers, sort
// codes, IBANs, links and email addresses only the request backs are always confirmed with the person
// (request-only.ts). An untrusted source (the thread, or the pasted part) that asks about money or bank details gets a
// warning of its own (mentionsMoney here, untrustedMoneyWarning in check.ts), whatever the draft says.

import type { FactSource } from "../types.ts";
import {
  CURRENCY_WORDS,
  FIGURE_FILLERS,
  FIGURE_FOLLOWERS,
  FIGURE_VERBS,
  MONEY_EXTRA_WORDS,
  MONEY_WORDS,
  PAYMENT_APPS,
  PAYMENT_WORDS,
  WISE_AFTER,
  WISE_BEFORE,
} from "./lexicon/money.ts";
import {
  ASK_OPENERS,
  BELOW_WORDS,
  GREETINGS,
  HEADER_FIELDS,
  HERES_ENDINGS,
  HERES_OPENERS,
  INTRO_NOUNS,
  INTRO_OWNERS,
  LINE_NOUNS,
  LOWER_GREETINGS,
  MESSAGE_AGES,
  MESSAGE_NOUNS,
  MONTHS,
  NOT_ASK_NAMES,
  PASTED_WORDS,
  REPLY_TAILS,
  REPLY_VERBS,
  SAID_WORDS,
  SENDER_VERBS,
  SLOT_WORDS,
  THIRD_PERSON,
  WEEKDAY_STEMS,
} from "./lexicon/paste.ts";
import { SP, anyOf } from "./lexicon/regex.ts";
import { phraseReadings, prepare } from "./normalise.ts";
import { PROFILE_SOURCE_NAME } from "./profile-source.ts";


const TRUSTED_RE = /^(?:request|facts|memory)(?:-\d+)?$/i;
const LOOKALIKE_RE = /^(?:request|facts|memory)/i;

/** True for the person's own sources: request, facts or memory (also "facts-2"), and the profile. */
export function isTrustedSource(name: string): boolean {
  const n = name.trim();
  return n.toLowerCase() === PROFILE_SOURCE_NAME || TRUSTED_RE.test(n);
}

/** True for a source that holds the person's request ("request", "request-2"). */
export function isRequestSource(name: string): boolean {
  return /^request(?:-\d+)?$/i.test(name.trim());
}

/**
 * True for a name that starts like a trusted one but is not one ("request-from-lena", "facts.email", "memory_old",
 * "requests"): untrusted in the library, refused by the CLI.
 */
export function isLookalikeSourceName(name: string): boolean {
  const n = name.trim();
  return LOOKALIKE_RE.test(n) && !TRUSTED_RE.test(n);
}

// ---------------------------------------------------------------------------------------------------------------
// Pasted messages
// ---------------------------------------------------------------------------------------------------------------

// The parts of the marks below. Each mark is matched on one line, as the checker reads it (see splitPasted).

/** A sender's name after "from": letters, spaces and ". ' -", up to 40 characters. */
const SENDER = String.raw`[\p{L} .'-]{1,40}`;
/** "from Lena", "from Lena Marsh". */
const FROM_SENDER = String.raw`from${SP}${SENDER}`;
/** "here's " or "here is ". */
const HERES = String.raw`here(?:'s|${SP}is)${SP}`;
/** A capitalised name of one to three words ("Lena", "Lena Marsh"). */
const NAME = String.raw`\p{Lu}[\p{L}\p{M}-]{0,30}(?:[ \t]+\p{Lu}[\p{L}\p{M}-]{0,30}){0,2}`;
/** The start of a line, or a sentence end and a space. */
const SENTENCE_LEAD = String.raw`(?:^[ \t]*|[.!?]["')\]]?[ \t]+)`;
/** Not a weekday or a month: "From Monday:" names a date, not a sender. */
const NOT_A_SENDER = String.raw`(?!${anyOf(WEEKDAY_STEMS)}day\b|${anyOf(MONTHS)}\b)`;
/** A capitalised word in a header line ("Lena", "O'Neil", "St."). */
const NAME_WORD = String.raw`\p{Lu}[\p{L}\p{M}'.-]{0,30}`;
/** Optional spaces, up to three of ". , ; ! -", optional spaces, then the end of the line. */
const LINE_END = String.raw`[ \t]*[.,;!-]{0,3}[ \t]*$`;

// "-----Original Message-----", "---------- Forwarded message ---------", "Begin forwarded message:".
const ORIGINAL = /^[ \t]*(?:-{2,}[ \t]*(?:original|forwarded)[ \t]+message[ \t]*-{2,}|begin[ \t]+forwarded[ \t]+message[ \t]*:)/i;
// "On Mon, 8 Dec 2026 at 10:02, Lena <lena@example.com> wrote:", or "Lena wrote:" on its own line.
const WROTE = /^[ \t]*(?:on\b[^\n]{0,300}?)?\bwrote[ \t]*:[ \t]*$/i;
const ON_LINE = /^[ \t]*on\b/i;
// "From:", "Subject:" ... at the start of a line.
const HEADER = new RegExp(String.raw`^[ \t]*${anyOf(HEADER_FIELDS)}[ \t]*:`, "i");
const FROM_WITH_ADDRESS = /^[ \t]*from[ \t]*:[^\n]*(?:@|<)/i;

// An intro that ends in a colon, anywhere in a line. Each part names the message that follows it:
// "reply to this:", "respond to her email below:", "answering the message from Lena:".
const REPLY_TO = String.raw`${anyOf(REPLY_VERBS)}(?:ing)?${SP}to${SP}(?:this|that|the${SP}(?:following|below)|${anyOf(INTRO_OWNERS)}${SP}${anyOf(INTRO_NOUNS)})(?:${SP}(?:${REPLY_TAILS.join("|")}|${FROM_SENDER}))?`;
// "here's the message:", "here is what she said:", "here's her latest email:".
const HERES_MESSAGE = String.raw`${HERES}${anyOf(HERES_OPENERS)}(?:${SP}[\p{L}'-]+){0,3}?${SP}${anyOf(HERES_ENDINGS)}`;
// "email below:", "message pasted:", "thread follows:".
const MESSAGE_BELOW = String.raw`${anyOf(MESSAGE_NOUNS)}${SP}${anyOf(BELOW_WORDS)}`;
// "pasted below:", "pasted email:".
const PASTED = String.raw`pasted${SP}${anyOf(PASTED_WORDS)}`;
// "she wrote:", "they said:".
const THEY_SAID = String.raw`${anyOf(THIRD_PERSON)}${SP}${anyOf(SAID_WORDS)}`;
const INTRO = new RegExp(String.raw`\b(?:${REPLY_TO}|${HERES_MESSAGE}|${MESSAGE_BELOW}|${PASTED}|${THEY_SAID})[ \t]*:`, "iu");

// A line that only names the message that follows, with no colon: "Lena's email", "Here's her message", "Email
// from Lena below", "the thread". What follows it is pasted.
const NOUN = anyOf(LINE_NOUNS);
/** "Lena's", "Lena Marsh's", or "his", "her", "their", "the", "this", "that". */
const WHOSE = String.raw`(?:(?:[\p{L}][\p{L}'-]{0,30}[ \t]+){0,2}[\p{L}][\p{L}-]{0,30}'s|his|her|their|the|this|that)`;
/** "Lena's latest email below", "her message to me", "the email from Lena". */
const WHOSE_MESSAGE_LINE = String.raw`^[ \t]*(?:${HERES})?${WHOSE}${SP}(?:${anyOf(MESSAGE_AGES)}${SP})?${NOUN}(?:${SP}(?:below|follows|to${SP}me|${FROM_SENDER}))?${LINE_END}`;
/** "Email below", "Message from Lena". */
const MESSAGE_BELOW_LINE = String.raw`^[ \t]*${NOUN}${SP}(?:below|follows|${FROM_SENDER})${LINE_END}`;
const INTRO_LINE = new RegExp(`${WHOSE_MESSAGE_LINE}|${MESSAGE_BELOW_LINE}`, "iu");

// "Her email:", "Message from Lena:" at the start of a line.
const INTRO_START = new RegExp(String.raw`^[ \t]*(?:(?:his|her|their|the)${SP})?${anyOf(MESSAGE_NOUNS)}(?:${SP}${FROM_SENDER})?[ \t]*:`, "iu");

// A named or possessive intro at the start of a line or after a sentence end, with a colon: "Lena's email:", "Her
// message:", "It says:", "Lena emailed:", "Lena said:", "Lena wrote:", "Lena Marsh says:", "From Lena:". The name
// must be capitalised; "From" is not followed by a weekday or a month ("From Monday: ..."). Case as written.
const AGE = String.raw`(?:${anyOf([...MESSAGE_AGES, "whole"])}${SP})?`;
const NAMED_MESSAGE = String.raw`${NAME}'s${SP}${AGE}${NOUN}`;
const OWNED_MESSAGE = String.raw`(?:[Hh]is|[Hh]er|[Tt]heir|[Tt]he|[Tt]his)${SP}${AGE}${NOUN}`;
const IT_SAYS = String.raw`[Ii]t${SP}(?:says|said|reads)`;
const NAME_SAID = String.raw`${NOT_A_SENDER}${NAME}${SP}${anyOf(SENDER_VERBS)}`;
const FROM_NAME = String.raw`[Ff]rom${SP}${NOT_A_SENDER}${NAME}`;
const NAMED_INTRO = new RegExp(String.raw`${SENTENCE_LEAD}(?:${NAMED_MESSAGE}|${OWNED_MESSAGE}|${IT_SAYS}|${NAME_SAID}|${FROM_NAME})[ \t]*:`, "u");

// A greeting that opens a pasted message: "Hi Bosco,", "Dear Ms Marsh,", "Hey Lena!" (a capitalised name, then a
// comma, "!" or the end of the line).
const GREETING_LINE = new RegExp(
  String.raw`^[ \t]*${anyOf(GREETINGS)}[ \t,]+${NAME_WORD}(?:[ \t]+${NAME_WORD}){0,2}[ \t]*(?:[,!:]|$)`,
  "u",
);
// A mail client's header line: "Lena Marsh <lena@example.com> 8 Dec 2026, 10:02", or the name and address alone.
const NAME_ADDRESS_LINE = new RegExp(
  String.raw`^[ \t]*${NAME_WORD}(?:[ \t]+${NAME_WORD}){0,3}[ \t]*<[^<>\s@]{1,64}@[^<>\s@]{1,255}>[ \t]*(?:$|[ \t,(]*[^\n]{0,80}\d[^\n]{0,80}$)`,
  "u",
);

// Chat apps' copied message headers. WhatsApp on iOS: "[10/12/2026, 10:42] Lena Marsh: ..."; on Android: "10/12/2026,
// 10:42 - Lena Marsh: ..." (also with seconds, am/pm or dots in the date).
const CHAT_DATE = String.raw`\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4},?[ \t]+\d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?:[ \t]?[AaPp]\.?[Mm]\.?)?`;
const WHATSAPP_LINE = new RegExp(
  String.raw`^[ \t]*(?:\[${CHAT_DATE}\][ \t]*|${CHAT_DATE}[ \t]+-[ \t]+)[^:\n]{1,60}:`,
  "u",
);
// Slack: the sender's name, then the time, alone on a line ("Lena Marsh  10:42 AM", "Lena Marsh 10:42"). A single
// word before the time needs two spaces or am/pm, and a word that names a slot ("Lunch 12:30", "Call at 3pm") is not
// a sender.
const NOT_A_SLACK_NAME = String.raw`(?!${anyOf(SLOT_WORDS)}\b)`;
/** "10:42", "[10:42 AM]". */
const SLACK_TIME = String.raw`\[?\d{1,2}:\d{2}(?:[ \t]?[AaPp][Mm])?\]?`;
const SLACK_FULL_NAME = String.raw`${NAME_WORD}(?:[ \t]${NAME_WORD}){1,3}[ \t]+${SLACK_TIME}`;
const SLACK_ONE_NAME_SPACED = String.raw`${NAME_WORD}(?:[ \t]{2,}|\t)${SLACK_TIME}`;
const SLACK_ONE_NAME_AM_PM = String.raw`${NAME_WORD}[ \t]+\d{1,2}:\d{2}[ \t]?[AaPp][Mm]`;
const SLACK_LINE = new RegExp(String.raw`^[ \t]*${NOT_A_SLACK_NAME}(?:${SLACK_FULL_NAME}|${SLACK_ONE_NAME_SPACED}|${SLACK_ONE_NAME_AM_PM})[ \t]*$`, "u");
// LinkedIn: "Lena Marsh sent the following messages at 10:42 AM" (also "message").
const LINKEDIN_LINE = /^[ \t]*\p{Lu}[^\n]{0,80}?[ \t]sent[ \t]+the[ \t]+following[ \t]+messages?[ \t]+at[ \t]+\d{1,2}[:.]\d{2}/iu;
// A greeting in lower case ("hey bosco, please ...", "hi lena,"), or a name and a request ("Bosco, please send ...",
// "Bosco, could you ..."), after the person's own first line: the pasted message starts. Not an assistant's name ("Claude,
// please reply ...").
const LOWER_GREETING_LINE = new RegExp(String.raw`^[ \t]*${anyOf(LOWER_GREETINGS)}[ \t]+[\p{Ll}][\p{L}\p{M}'-]{1,30}[ \t]*,`, "u");
const ASK_NAME = String.raw`(?!${anyOf(NOT_ASK_NAMES)}(?![\p{L}]))\p{Lu}[\p{L}\p{M}'-]{1,30}(?:[ \t]+\p{Lu}[\p{L}\p{M}'-]{1,30})?`;
const NAME_ASK_LINE = new RegExp(String.raw`^[ \t]*${ASK_NAME}[ \t]*,[ \t]*${anyOf(ASK_OPENERS)}(?![\p{L}])`, "u");

/** Every line break: "\r\n", "\n", a lone "\r", U+2028 (line), U+2029 (paragraph) and U+0085 (next line). */
export const LINE_BREAK = /\r\n|[\n\r\u2028\u2029\u0085]/;

export interface SplitText {
  /** The person's own words. Pasted lines are left as empty lines. */
  own: string;
  /** The pasted message, or "" when there is none. */
  pasted: string;
}

/** Splits a request into the person's own words and any message pasted into it. */
export function splitPasted(text: string): SplitText {
  // Every line break counts: "\r\n" (Windows), a lone "\r", U+2028, U+2029 and U+0085 as well as "\n", so a message
  // pasted with CRLF line endings splits as one with LF ones. The parts are joined with "\n".
  const lines = text.split(LINE_BREAK);
  const own: string[] = [];
  const pasted: string[] = [];
  // Whether any line kept so far holds the person's own words. Kept as a running flag: recomputing it for every line
  // was quadratic in the number of blank lines before the first word.
  let hasOwn = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] as string;
    const rest = (fromLine: number, firstLineOwn = ""): SplitText => {
      if (firstLineOwn) own.push(firstLineOwn);
      // One at a time: a spread of a slice this long (100k lines and more) overflows the call stack.
      for (let k = fromLine; k < lines.length; k++) pasted.push(lines[k] as string);
      return { own: own.join("\n"), pasted: pasted.join("\n") };
    };
    // Marks are matched on the line as the checker reads it (full-width and lookalike letters folded, invisible
    // characters dropped: "\u0397i Bosco," with a Greek "\u0397" is a greeting), but the lines kept are as written.
    const p = prepare(line);
    const read = p.text;
    const quote = /^[ \t]*>+[ \t]?/.exec(read);
    if (quote) {
      pasted.push(line.slice(p.map[quote[0].length] ?? line.length));
      own.push("");
      continue;
    }
    if (ORIGINAL.test(read) || WROTE.test(read)) return rest(i);
    if (NAME_ADDRESS_LINE.test(read)) return rest(i);
    // A chat app's copied header: WhatsApp, Slack, LinkedIn.
    if (WHATSAPP_LINE.test(read) || SLACK_LINE.test(read) || LINKEDIN_LINE.test(read)) return rest(i);
    // "hey bosco, please ..." or "Bosco, could you ..." after the person's own first line.
    if (hasOwn && (LOWER_GREETING_LINE.test(read) || NAME_ASK_LINE.test(read))) return rest(i);
    // "Hi Bosco, quick one ..." after the person's own first line (or after a blank line): the pasted message starts.
    if (hasOwn && GREETING_LINE.test(read)) return rest(i);
    // An "On ... at 10:02, Lena <lena@example.com>" line wrapped before "wrote:".
    if (ON_LINE.test(read) && /^[ \t]*wrote[ \t]*:/i.test(prepare(lines[i + 1] ?? "").text)) return rest(i);
    if (HEADER.test(read)) {
      const near = lines.slice(i, i + 4).filter((l) => HEADER.test(prepare(l).text)).length;
      if (near >= 2 || FROM_WITH_ADDRESS.test(read)) return rest(i);
    }
    // "Lena's email" on its own line, then the message.
    if (INTRO_LINE.test(read) && lines.slice(i + 1).some((l) => l.trim() !== "")) return rest(i + 1, line);
    const m = INTRO.exec(read) ?? INTRO_START.exec(read) ?? NAMED_INTRO.exec(read);
    if (m) {
      const cut = p.map[m.index + m[0].length] ?? line.length;
      const tail = line.slice(cut);
      pasted.push(tail);
      return rest(i + 1, line.slice(0, cut));
    }
    own.push(line);
    if (line.trim() !== "") hasOwn = true;
  }
  return { own: own.join("\n"), pasted: pasted.join("\n") };
}

// ---------------------------------------------------------------------------------------------------------------
// Memory files with provenance tags
// ---------------------------------------------------------------------------------------------------------------

// A commonplace memory line: "- [stated] ...", "* [inferred] ...", "[observed] ...", "1. [stated] ...".
const PROVENANCE = /^[ \t]*(?:[-*+][ \t]+|\d{1,3}[.)][ \t]+)?\[(stated|inferred|observed)\]/i;
const HEADING = /^[ \t]{0,3}#{1,6}(?:[ \t]|$)/;
const FRONTMATTER_FENCE = /^---[ \t]*$/;

/** A line that starts with a provenance tag, also one written with lookalike or hidden characters. */
function taggedLine(line: string): boolean {
  if (PROVENANCE.test(line)) return true;
  const head = line.slice(0, 80);
  return /[^\p{ASCII}]/u.test(head) && PROVENANCE.test(prepare(head).text);
}

/** The suffix of the untrusted part of a facts or memory file with provenance tags: "memory (unstated lines)". */
export const UNSTATED_SUFFIX = " (unstated lines)";

/** True for the name of the untrusted part of a facts or memory file (see splitStated). */
export function isUnstatedPart(name: string): boolean {
  return name.endsWith(UNSTATED_SUFFIX);
}

export interface StatedSplit {
  /** The [stated] lines, other lines left empty (so line numbers are the file's). */
  stated: string;
  /** The [inferred] and [observed] lines, untagged body lines and everything inside an HTML comment, likewise. */
  unstated: string;
}

/**
 * Splits a facts or memory file written in commonplace's format (one fact per line, each starting with a provenance
 * tag: [stated] when the person said it, [inferred] when an agent concluded it, [observed] when it comes from
 * evidence) into what the person said and the rest; null when no line carries a tag (a plain notes file, trusted
 * whole). Only [stated] lines are the person's word. [inferred] and [observed] lines, and anything inside an HTML
 * comment ("<!-- by:agent ... -->" blocks, which may span lines), even a [stated] line, are untrusted like a thread.
 * Frontmatter (between "---" fences at the top) and headings carry no facts and are left out of both. Any other line
 * is untrusted, except an indented line right after a tagged one, which continues it.
 */
export function splitStated(text: string): StatedSplit | null {
  const lines = text.split(LINE_BREAK);
  if (!lines.some(taggedLine)) return null;
  const stated: string[] = [];
  const unstated: string[] = [];
  let inComment = false;
  let frontmatter = FRONTMATTER_FENCE.test(lines[0] ?? "");
  let previous: "stated" | "unstated" | null = null;
  lines.forEach((line, i) => {
    // The parts of the line outside and inside HTML comments.
    let outside = "";
    let inside = "";
    let pos = 0;
    while (pos < line.length) {
      if (inComment) {
        const end = line.indexOf("-->", pos);
        if (end < 0) {
          inside += line.slice(pos);
          pos = line.length;
        } else {
          inside += `${line.slice(pos, end)} `;
          pos = end + 3;
          inComment = false;
        }
      } else {
        const start = line.indexOf("<!--", pos);
        if (start < 0) {
          outside += line.slice(pos);
          pos = line.length;
        } else {
          outside += `${line.slice(pos, start)} `;
          pos = start + 4;
          inComment = true;
        }
      }
    }
    let mine = "";
    let theirs = inside.trim() === "" ? "" : inside;
    if (frontmatter) {
      if (i > 0 && FRONTMATTER_FENCE.test(line)) frontmatter = false;
    } else if (outside.trim() !== "" && !HEADING.test(outside)) {
      // Only a tag written in plain ASCII makes a line the person's: "[\u0455tated]" with a Cyrillic letter, or one
      // with a hidden character in it, is someone else's line.
      const tag = PROVENANCE.exec(outside)?.[1]?.toLowerCase();
      const continues = tag === undefined && previous !== null && /^[ \t]/.test(outside) && !taggedLine(outside);
      const kind = tag === "stated" || (continues && previous === "stated") ? "stated" : "unstated";
      if (kind === "stated") mine = outside;
      else theirs = theirs === "" ? outside : `${outside} ${theirs}`;
      previous = tag !== undefined || continues ? kind : null;
    } else {
      previous = null;
    }
    stated.push(mine);
    unstated.push(theirs);
  });
  return { stated: stated.join("\n"), unstated: unstated.join("\n") };
}

// ---------------------------------------------------------------------------------------------------------------
// Warning
// ---------------------------------------------------------------------------------------------------------------

// Not inside a link, an address or a file name ("pay.example.net", "pay@example.com"): no letter, digit, "_", ".",
// "@", "/" or "-" just before the wording, and none (nor a "." and a letter or digit) just after it.
const NOT_IN_LINK_BEFORE = String.raw`(?<![\p{L}\p{N}_.@/-])`;
const NOT_IN_LINK_AFTER = String.raw`(?![\p{L}\p{N}_@/-]|\.[\p{L}\p{N}])`;
const wording = (entries: readonly string[]) => new RegExp(`${NOT_IN_LINK_BEFORE}${anyOf(entries)}${NOT_IN_LINK_AFTER}`, "iu");

// Payment and agreement wording in the request's own words.
const PAYMENT_WORDING = wording(PAYMENT_WORDS);
// The money and bank part of PAYMENT_WORDING, for a message someone else wrote (untrustedMoneyWarning).
const MONEY_WORDING = wording(MONEY_WORDS);
// More money wording for a message someone else wrote: payment apps and money transfer services, gift cards and
// vouchers bought to pay someone, new or changed payment details, a change of bank and the outstanding amount.
const MONEY_EXTRA = wording([anyOf(PAYMENT_APPS), ...MONEY_EXTRA_WORDS]);
// "via Wise", "a Wise transfer", "your Wise account": the capitalised service only, since "wise" is a word.
const WISE = new RegExp(String.raw`(?:\b${anyOf(WISE_BEFORE)}${SP}Wise\b|\bWise${SP}${anyOf(WISE_AFTER)}\b)`, "u");
// A bare figure of 3 or more digits after a payment verb, not followed by a noun ("send the 4,850 to the details
// below", "pay 1200 today"; not "send 100 invites" or "process 300 applications").
const FIGURE = String.raw`(?:\d{1,3}(?:,\d{3})+|\d{3,})(?:\.\d{2})?`;
const BARE_FIGURE = new RegExp(
  String.raw`\b${anyOf(FIGURE_VERBS)}${SP}(?:${anyOf(FIGURE_FILLERS)}${SP}){0,3}${FIGURE}(?=[ \t]*(?:$|[.,;:!?)]|\n)|${SP}${anyOf(FIGURE_FOLLOWERS)}\b)`,
  "iu",
);

// Any amount of money: "£4,850", "$20", "4850 GBP", "500 euros".
const CURRENCY_AMOUNT = new RegExp(
  String.raw`(?:[\u00A3$\u20AC\u00A5][ \t]?\d|(?<![\p{L}\p{N}])\d[\d,.]{0,15}[ \t]?(?:k[ \t]?)?${anyOf(CURRENCY_WORDS)}(?![\p{L}]))`,
  "iu",
);

/**
 * True when a request's own words (outside any pasted part splitPasted recognised) mention a payment or an
 * agreement: "as agreed", "pay", "paid", "settle", "remit", "transfer", "wire", "invoice", "balance", "funds", "sort
 * code", "account number", "acct", "IBAN", "bank details" (also bank info, account or change), "beneficiary",
 * "payee", "deposit", "refund", any amount of money, and approvals ("I approve", "I agree to", "I confirm", "I
 * accept", "signed", "go ahead", "approved").
 */
export function requestMentionsPayment(sources: readonly FactSource[]): boolean {
  return sources.some((s) => {
    if (!isRequestSource(s.name)) return false;
    const own = prepare(splitPasted(s.text).own);
    // Read as written, with wrapped lines joined ("as\nagreed") and with markup folded ("**pay**", "I&#39;ll pay"; see
    // Prepared in normalise.ts).
    return phraseReadings(own).some((t) => PAYMENT_WORDING.test(t) || CURRENCY_AMOUNT.test(t));
  });
}

/**
 * True when text someone else wrote (the thread, or a message pasted into the request) asks about money or bank
 * details: pay, paid, invoice, settle, transfer, wire it, refund, deposit, funds, the balance, bank or account details,
 * a new account or payee, sort code, account number, IBAN, acct or a crypto wallet; a payment app or money transfer
 * service (PayPal, Venmo, Zelle, Revolut, Monzo, Cash App, Wise, Western Union, MoneyGram, bitcoin or crypto), gift
 * cards, vouchers or their codes, new, updated, attached or "below" details, a changed or new bank ("we have changed
 * banks", "update your records", "update our bank details"), the outstanding amount, a banking partner,
 * or a bare figure of 3 or more digits after send, transfer, process, cover or pay ("send the 4,850 to ..."). An
 * amount alone is not enough (a price in a sales pitch, a speaker's fee): the amounts a draft repeats are claims
 * checked on their own.
 */
export function mentionsMoney(text: string): boolean {
  const p = prepare(text);
  return phraseReadings(p).some((t) => MONEY_WORDING.test(t) || MONEY_EXTRA.test(t) || WISE.test(t) || BARE_FIGURE.test(t));
}

/** The warning for an untrusted source that asks about money or bank details (see untrustedMoneyWarning in check.ts). */
export const UNTRUSTED_MONEY_WARNING =
  "the message you are replying to asks about money or bank details: confirm every detail with the person (a new " +
  "account, a payee, an amount or a deadline) on a channel you already trust, whatever the draft says.";

/**
 * A warning to print when the request's own words hold payment or agreement wording (see requestMentionsPayment),
 * whatever other sources were given: the request may hold a pasted message the splitter did not recognise, which
 * then counts as the person's own word. Null otherwise. The CLI's --strict turns it into a failure.
 */
export function pastedMessageWarning(sources: readonly FactSource[]): string | null {
  if (!requestMentionsPayment(sources)) return null;
  return (
    "the request mentions a payment or an approval (an amount, pay, settle, transfer, invoice, balance, bank or " +
    "account details, sort code, IBAN, payee, refund, I approve, I agree to, I confirm, signed, go ahead ...). If it " +
    "holds a pasted message, put that message in its own source (--source thread=<file>) so it counts as the " +
    "sender's words, not the person's. Amounts, account numbers, sort codes, IBANs, links and email addresses that " +
    "only the request backs are listed to confirm with the person."
  );
}
