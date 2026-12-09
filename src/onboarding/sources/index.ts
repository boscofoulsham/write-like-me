// Readers that turn exports into RawSamples. Every reader is a pure function over strings, treats its input as
// untrusted data, never executes or follows anything in it, and never throws on malformed input.
import { z } from "zod";
import { CHANNELS, type Channel } from "../../profile/schema.ts";
import type { DroppedSample, RawSample } from "../../types.ts";
import { csvRecords } from "../csv.ts";
import { decodeEntities, htmlToText, looksLikeHtml } from "../html.ts";
import { MAX_MESSAGE_CHARS, MAX_MESSAGES, messageText, parsePart, splitMbox, unescapeFromLines } from "../mbox.ts";
import { cleanBody, isTooShort } from "../strip.ts";
import { addressSet, extractAddress, parseDateLoose, safeIdPart, sameName } from "../util.ts";

/** Samples plus what was skipped and why, for the review screen. */
export interface ReadReport {
  samples: RawSample[];
  dropped: DroppedSample[];
}

function emptyReport(): ReadReport {
  return { samples: [], dropped: [] };
}

/** Clean a body and add it as a sample, or record it as too short. */
function addSample(report: ReadReport, sample: Omit<RawSample, "text">, raw: string): void {
  const text = cleanBody(raw);
  if (isTooShort(text)) {
    report.dropped.push({ id: sample.id, reason: "too-short" });
    return;
  }
  const out: RawSample = { id: sample.id, source: sample.source, channel: sample.channel, text };
  if (sample.date) out.date = sample.date;
  report.samples.push(out);
}

function bodyToText(body: string): string {
  return looksLikeHtml(body) ? htmlToText(body) : body;
}

// -------------------------------------------------------------------------------------------------------------
// Gmail JSON
// -------------------------------------------------------------------------------------------------------------

const GmailMessage = z.object({
  id: z.union([z.string(), z.number()]),
  from: z.string().max(2000),
  to: z.union([z.string(), z.array(z.string())]).optional(),
  date: z.string().max(200).optional(),
  subject: z.string().optional(),
  body: z.string(),
});

export function readGmailJsonReport(json: string, me: string[]): ReadReport {
  const report = emptyReport();
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return report;
  }
  if (data && typeof data === "object" && !Array.isArray(data) && Array.isArray((data as { messages?: unknown }).messages)) {
    data = (data as { messages: unknown[] }).messages;
  }
  if (!Array.isArray(data)) return report;
  const mine = addressSet(me);
  const seen = new Set<string>();
  data.slice(0, MAX_MESSAGES).forEach((entry, index) => {
    const parsed = GmailMessage.safeParse(entry);
    if (!parsed.success) return;
    const msg = parsed.data;
    let id = `gmail-${safeIdPart(msg.id) || String(index + 1)}`;
    if (seen.has(id)) id = `${id}-${index + 1}`;
    seen.add(id);
    if (msg.body.length > MAX_MESSAGE_CHARS) return;
    if (!mine.has(extractAddress(msg.from))) {
      report.dropped.push({ id, reason: "not-authored-by-person" });
      return;
    }
    addSample(report, { id, source: "gmail", channel: "email", date: parseDateLoose(msg.date) }, bodyToText(msg.body));
  });
  return report;
}

/** JSON array of {id, from, to, date, subject, body} as an agent saves it from a Gmail MCP. Keeps only messages from `me`. */
export function readGmailJson(json: string, me: string[]): RawSample[] {
  return readGmailJsonReport(json, me).samples;
}

// -------------------------------------------------------------------------------------------------------------
// mbox (Google Takeout)
// -------------------------------------------------------------------------------------------------------------

export function readMboxReport(mbox: string, me: string[]): ReadReport {
  const report = emptyReport();
  const mine = addressSet(me);
  splitMbox(mbox, MAX_MESSAGES).forEach((raw, index) => {
    const id = `mbox-${index + 1}`;
    if (raw.length > MAX_MESSAGE_CHARS) return;
    const part = parsePart(unescapeFromLines(raw));
    if (!mine.has(extractAddress(part.headers["from"] ?? ""))) {
      report.dropped.push({ id, reason: "not-authored-by-person" });
      return;
    }
    const text = messageText(part);
    if (text === undefined) {
      report.dropped.push({ id, reason: "too-short" });
      return;
    }
    addSample(report, { id, source: "gmail", channel: "email", date: parseDateLoose(part.headers["date"]) }, text);
  });
  return report;
}

/** An mbox file (Google Takeout "Sent" label). Keeps only messages from `me`. */
export function readMbox(mbox: string, me: string[]): RawSample[] {
  return readMboxReport(mbox, me).samples;
}

// -------------------------------------------------------------------------------------------------------------
// LinkedIn data export
// -------------------------------------------------------------------------------------------------------------

/** LinkedIn invitation notes are capped at 300 characters. */
const NOTE_MAX_CHARS = 300;

function linkedInText(content: string): string {
  return looksLikeHtml(content) ? htmlToText(content) : decodeEntities(content);
}

export function readLinkedInExportReport(files: { messagesCsv?: string; sharesCsv?: string }, meName: string): ReadReport {
  const report = emptyReport();
  if (typeof files.messagesCsv === "string" && files.messagesCsv !== "") {
    const rows = csvRecords(files.messagesCsv);
    const hasConversation = rows.some((r) => "conversation id" in r);
    const hasTo = rows.some((r) => "to" in r);
    // First message of each conversation: earliest by date when every date parses, else first in file order.
    const groups = new Map<string, { row: number; ms: number }[]>();
    rows.forEach((r, row) => {
      const key = hasConversation ? (r["conversation id"] ?? "") : hasTo ? (r["to"] ?? "").trim().toLowerCase() : "";
      if (key === "") return;
      const ms = Date.parse((r["date"] ?? "").replace(/ UTC$/, "Z").replace(" ", "T"));
      const list = groups.get(key) ?? [];
      list.push({ row, ms });
      groups.set(key, list);
    });
    const firstRows = new Set<number>();
    for (const list of groups.values()) {
      const allDated = list.every((x) => !Number.isNaN(x.ms));
      let first = list[0];
      if (allDated) for (const x of list) if (first && x.ms < first.ms) first = x;
      if (first) firstRows.add(first.row);
    }
    rows.forEach((r, row) => {
      const id = `linkedin-m${row + 1}`;
      const content = r["content"] ?? "";
      if (!sameName(r["from"] ?? "", meName)) {
        report.dropped.push({ id, reason: "not-authored-by-person" });
        return;
      }
      const text = linkedInText(content);
      const channel: Channel = firstRows.has(row) && text.trim().length < NOTE_MAX_CHARS ? "linkedin-note" : "linkedin-dm";
      addSample(report, { id, source: "linkedin", channel, date: parseDateLoose(r["date"]) }, text);
    });
  }
  if (typeof files.sharesCsv === "string" && files.sharesCsv !== "") {
    csvRecords(files.sharesCsv).forEach((r, row) => {
      const id = `linkedin-p${row + 1}`;
      const commentary = r["sharecommentary"] ?? "";
      if (commentary.trim() === "") return;
      addSample(report, { id, source: "linkedin", channel: "post", date: parseDateLoose(r["date"]) }, linkedInText(commentary));
    });
  }
  return report;
}

/** LinkedIn data export folder files: messages.csv (FROM == meName) and Shares.csv (posts). Pass file contents, not paths. */
export function readLinkedInExport(files: { messagesCsv?: string; sharesCsv?: string }, meName: string): RawSample[] {
  return readLinkedInExportReport(files, meName).samples;
}

// -------------------------------------------------------------------------------------------------------------
// Memory (mcp-commonplace style Markdown)
// -------------------------------------------------------------------------------------------------------------

const MIN_QUOTE_WORDS = 8;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Remove <!-- ... --> comments (they may span lines). Linear. */
export function removeHtmlComments(s: string): string {
  let out = "";
  let pos = 0;
  for (;;) {
    const start = s.indexOf("<!--", pos);
    if (start < 0) return out + s.slice(pos);
    out += s.slice(pos, start);
    const end = s.indexOf("-->", start + 4);
    if (end < 0) return out;
    pos = end + 3;
  }
}

interface Quote {
  start: number; // index of the first character inside the quote
  end: number; // index of the closing quote mark
}

const OPEN_BEFORE = /[\s(:[\u2014\u2013-]/;
const CLOSE_AFTER = /[\s.,;:!?)\]]/;

/** Double-quoted and single-quoted passages on one line. Apostrophes inside words are not quote marks. Linear. */
export function findQuotes(line: string): Quote[] {
  const quotes: Quote[] = [];
  const n = line.length;
  let singleDone = false;
  let i = 0;
  while (i < n) {
    const c = line[i];
    if (c === '"' || c === "\u201C") {
      let j = line.indexOf(c === '"' ? '"' : "\u201D", i + 1);
      if (j < 0 && c === "\u201C") j = line.indexOf('"', i + 1);
      if (j < 0) break;
      quotes.push({ start: i + 1, end: j });
      i = j + 1;
      continue;
    }
    if ((c === "'" || c === "\u2018") && !singleDone) {
      const before = i === 0 ? " " : (line[i - 1] ?? " ");
      const after = line[i + 1];
      if (OPEN_BEFORE.test(before) && after !== undefined && !/\s/.test(after)) {
        let k = i + 1;
        let close = -1;
        while (k < n) {
          const d = line[k];
          if ((d === "'" || d === "\u2019") && !/\s/.test(line[k - 1] ?? " ")) {
            const next = line[k + 1];
            if (next === undefined || CLOSE_AFTER.test(next)) {
              close = k;
              break;
            }
          }
          k++;
        }
        if (close < 0) {
          singleDone = true; // no closing mark anywhere after: stop looking for single quotes on this line
        } else {
          quotes.push({ start: i + 1, end: close });
          i = close + 1;
          continue;
        }
      }
    }
    i++;
  }
  return quotes;
}

// Specific channel words first; the bare word "note" only counts when nothing more specific is near the quote.
const CHANNEL_KEYWORDS: [RegExp, Channel][] = [
  [/job platform note|platform note/g, "application-answer"],
  [/cover (?:note|letter)/g, "cover-note"],
  [/application|form answer|answer to|why (?:do )?you want/g, "application-answer"],
  [/linkedin (?:connection )?note|connection (?:request|note)|invite note/g, "linkedin-note"],
  [/linkedin (?:dm|message|msg|inmail)/g, "linkedin-dm"],
  [/linkedin post|\bposts?\b/g, "post"],
  [/\bdms?\b|whatsapp|text message|\bsms\b|\bslack\b|\btexts?\b/g, "dm"],
  [/e-?mails?\b/g, "email"],
];
const GENERIC_KEYWORDS: [RegExp, Channel][] = [[/\bnotes?\b/g, "linkedin-note"]];

function nearest(windowText: string, keywords: [RegExp, Channel][]): Channel | null {
  let best: Channel | null = null;
  let bestEnd = -1;
  for (const [re, channel] of keywords) {
    re.lastIndex = 0;
    let lastEnd = -1;
    for (let m = re.exec(windowText); m !== null; m = re.exec(windowText)) {
      lastEnd = m.index + m[0].length;
      if (m[0].length === 0) re.lastIndex++;
    }
    if (lastEnd > bestEnd) {
      bestEnd = lastEnd;
      best = channel;
    }
  }
  return best;
}

/** The channel named closest before the quote ("approved LinkedIn post: '...'"), else "other". */
export function guessChannel(line: string, quoteStart: number, windowStart: number): Channel {
  const from = Math.max(windowStart, quoteStart - 120);
  const windowText = line.slice(from, Math.max(from, quoteStart)).toLowerCase();
  return nearest(windowText, CHANNEL_KEYWORDS) ?? nearest(windowText, GENERIC_KEYWORDS) ?? "other";
}

function memoryDate(line: string): string | undefined {
  const m = /\b(\d{1,2}) ([A-Za-z]{3})[a-z]{0,6} (\d{4})\b/.exec(line);
  if (!m) return undefined;
  const month = MONTHS.indexOf((m[2] ?? "").toLowerCase());
  if (month < 0) return undefined;
  const day = Number(m[1]);
  const year = Number(m[3]);
  if (day < 1 || day > 31 || year < 1971 || year > 2100) return undefined;
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function wordsIn(s: string): number {
  return s.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

const TAG = /^\s{0,8}(?:[-*+] {1,4})?\[(stated|observed|inferred)\]/i;

export function readMemoryReport(markdown: string, sourceName: string): ReadReport {
  const report = emptyReport();
  const prefix = safeIdPart(sourceName.replace(/[^A-Za-z0-9_-]+/g, "-")) || "memory";
  const text = removeHtmlComments(markdown.replace(/\r\n?/g, "\n"));
  let count = 0;
  for (const line of text.split("\n")) {
    const tag = TAG.exec(line.slice(0, 200));
    if (!tag) continue;
    const kind = (tag[1] ?? "").toLowerCase();
    if (kind === "inferred") continue;
    const lower = line.toLowerCase();
    if (kind === "observed" && !(lower.includes("approved") || lower.includes("draft text") || lower.includes("template"))) continue;
    const slashBreaks = lower.includes("slash") && (lower.includes("break") || lower.includes("new line") || lower.includes("newline"));
    const separator = slashBreaks && lower.includes("paragraph") ? "\n\n" : "\n";
    const date = memoryDate(line);
    let windowStart = 0;
    for (const q of findQuotes(line)) {
      let quoted = line.slice(q.start, q.end);
      const channel = guessChannel(line, q.start - 1, windowStart);
      windowStart = q.end + 1;
      if (wordsIn(quoted) < MIN_QUOTE_WORDS) continue;
      if (slashBreaks) quoted = quoted.split(" / ").join(separator);
      count++;
      addSample(report, { id: `${prefix}-${count}`, source: "memory", channel, date }, quoted);
    }
  }
  return report;
}

/** mcp-commonplace style memory Markdown: approved texts quoted in [stated] lines. */
export function readMemory(markdown: string, sourceName: string): RawSample[] {
  return readMemoryReport(markdown, sourceName).samples;
}

// -------------------------------------------------------------------------------------------------------------
// Pasted samples
// -------------------------------------------------------------------------------------------------------------

const SEPARATOR = /^\s{0,20}-{3,}\s{0,20}$/;
const CHANNEL_LINE = /^\s{0,20}channel\s{0,5}:\s{0,5}(\S{1,40})\s{0,20}$/i;

export function readPasteReport(text: string): ReadReport {
  const report = emptyReport();
  const blocks: string[][] = [[]];
  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    if (line.length < 100 && SEPARATOR.test(line)) {
      blocks.push([]);
      continue;
    }
    blocks[blocks.length - 1]?.push(line);
  }
  let count = 0;
  for (const block of blocks) {
    const firstIdx = block.findIndex((l) => l.trim() !== "");
    if (firstIdx < 0) continue;
    let channel: Channel = "other";
    const m = CHANNEL_LINE.exec((block[firstIdx] ?? "").slice(0, 200));
    if (m) {
      const named = (m[1] ?? "").toLowerCase();
      channel = (CHANNELS as readonly string[]).includes(named) ? (named as Channel) : "other";
      block.splice(firstIdx, 1);
    }
    count++;
    addSample(report, { id: `paste-${count}`, source: "paste", channel }, block.join("\n"));
  }
  return report;
}

/** Pasted samples separated by lines of three or more dashes; an optional first line "channel: <channel>". */
export function readPaste(text: string): RawSample[] {
  return readPasteReport(text).samples;
}
