// mbox and MIME parsing for Google Takeout exports. Pure functions over strings, linear scans, hard caps on size,
// depth and part counts. Malformed input yields fewer messages, never an exception.
import { htmlToText } from "./html.ts";

export const MAX_MESSAGE_CHARS = 1_000_000;
export const MAX_MESSAGES = 5_000;
const MAX_DEPTH = 8;
const MAX_PARTS = 200;

const HEADER_LINE = /^[A-Za-z0-9-]{1,76}:/;

/**
 * Split an mbox into raw messages (without the "From " separator line). A separator is a line starting with "From "
 * at the start of the file or after a blank line, followed by a header line. Stops after `maxMessages`.
 * A single message with no separator (an .eml) is returned as one message.
 */
export function splitMbox(mbox: string, maxMessages = MAX_MESSAGES): string[] {
  const text = mbox.replace(/\r\n?/g, "\n");
  const n = text.length;
  const seps: { start: number; bodyStart: number }[] = [];
  let pos = 0;
  let prevBlank = true;
  while (pos < n) {
    const nl = text.indexOf("\n", pos);
    const lineEnd = nl < 0 ? n : nl;
    if (prevBlank && text.startsWith("From ", pos)) {
      const nextStart = lineEnd + 1;
      const nextEnd = text.indexOf("\n", nextStart);
      const next = text.slice(nextStart, Math.min(nextEnd < 0 ? n : nextEnd, nextStart + 200));
      if (HEADER_LINE.test(next)) {
        if (seps.length >= maxMessages) break;
        seps.push({ start: pos, bodyStart: nextStart });
      }
    }
    prevBlank = lineEnd === pos;
    if (nl < 0) break;
    pos = nl + 1;
  }
  if (seps.length === 0) {
    return HEADER_LINE.test(text.slice(0, 200)) ? [text] : [];
  }
  const out: string[] = [];
  for (let k = 0; k < seps.length; k++) {
    const cur = seps[k];
    if (!cur) continue;
    const end = seps[k + 1]?.start ?? n;
    out.push(text.slice(cur.bodyStart, end));
  }
  return out;
}

export interface ParsedPart {
  headers: Record<string, string>;
  body: string;
}

/** Split a message or MIME part into unfolded headers (lower-case names, first occurrence wins) and body. */
export function parsePart(raw: string): ParsedPart {
  const text = raw.replace(/\r\n?/g, "\n");
  let split = text.indexOf("\n\n");
  if (text.startsWith("\n")) split = 0;
  const head = split < 0 ? text : text.slice(0, split);
  const body = split < 0 ? "" : text.slice(split + (split === 0 ? 1 : 2));
  const headers: Record<string, string> = Object.create(null) as Record<string, string>;
  let current = "";
  let value = "";
  const commit = () => {
    if (current && !(current in headers)) headers[current] = value.trim();
  };
  for (const line of head.split("\n")) {
    if ((line.startsWith(" ") || line.startsWith("\t")) && current) {
      value += " " + line.trim();
      continue;
    }
    commit();
    const colon = line.indexOf(":");
    if (colon <= 0 || colon > 76) {
      current = "";
      value = "";
      continue;
    }
    current = line.slice(0, colon).trim().toLowerCase();
    value = line.slice(colon + 1);
  }
  commit();
  return { headers, body };
}

export interface ContentType {
  type: string;
  params: Record<string, string>;
}

/** Parse "text/plain; charset=\"utf-8\"; boundary=..." with a small quote-aware scanner. */
export function parseContentType(value: string | undefined): ContentType {
  const v = (value ?? "").slice(0, 4000);
  const params: Record<string, string> = Object.create(null) as Record<string, string>;
  const pieces: string[] = [];
  let cur = "";
  let inQuote = false;
  for (const ch of v) {
    if (ch === '"') inQuote = !inQuote;
    if (ch === ";" && !inQuote) {
      pieces.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  pieces.push(cur);
  const type = (pieces[0] ?? "").trim().toLowerCase() || "text/plain";
  for (const p of pieces.slice(1)) {
    const eq = p.indexOf("=");
    if (eq <= 0) continue;
    const key = p.slice(0, eq).trim().toLowerCase();
    let val = p.slice(eq + 1).trim();
    if (val.startsWith('"') && val.endsWith('"') && val.length >= 2) val = val.slice(1, -1);
    if (key && !(key in params)) params[key] = val;
  }
  return { type, params };
}

/** Quoted-printable to bytes. Soft line breaks are removed; malformed escapes are kept literally. */
export function decodeQuotedPrintable(s: string): Uint8Array {
  const bytes: number[] = [];
  const n = s.length;
  const isHex = (c: number) => (c >= 48 && c <= 57) || (c >= 65 && c <= 70) || (c >= 97 && c <= 102);
  let i = 0;
  while (i < n) {
    const c = s.charCodeAt(i);
    if (c === 61) {
      if (s[i + 1] === "\n") {
        i += 2;
        continue;
      }
      if (s[i + 1] === "\r" && s[i + 2] === "\n") {
        i += 3;
        continue;
      }
      const h1 = s.charCodeAt(i + 1);
      const h2 = s.charCodeAt(i + 2);
      if (isHex(h1) && isHex(h2)) {
        bytes.push(Number.parseInt(s.slice(i + 1, i + 3), 16));
        i += 3;
        continue;
      }
      bytes.push(61);
      i++;
      continue;
    }
    if (c < 128) {
      bytes.push(c);
      i++;
      continue;
    }
    const cp = s.codePointAt(i) ?? 0xfffd;
    const len = cp > 0xffff ? 2 : 1;
    for (const b of Buffer.from(s.slice(i, i + len), "utf8")) bytes.push(b);
    i += len;
  }
  return Uint8Array.from(bytes);
}

export function decodeBase64(s: string): Uint8Array {
  return new Uint8Array(Buffer.from(s.replace(/[^A-Za-z0-9+/=]/g, ""), "base64"));
}

/** Decode bytes in the given charset; unknown charsets fall back to UTF-8. Never throws. */
export function decodeBytes(bytes: Uint8Array, charset: string | undefined): string {
  const label = (charset ?? "utf-8").trim().toLowerCase().slice(0, 40) || "utf-8";
  const latin = ["latin1", "latin-1", "iso-8859-1", "iso8859-1", "iso_8859-1", "windows-1252", "cp1252", "us-ascii", "ascii"];
  const use = latin.includes(label) ? "windows-1252" : label;
  try {
    return new TextDecoder(use, { fatal: false }).decode(bytes);
  } catch {
    return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  }
}

function decodeBody(body: string, headers: Record<string, string>, charset: string | undefined): string {
  const cte = (headers["content-transfer-encoding"] ?? "").trim().toLowerCase();
  if (cte === "base64") return decodeBytes(decodeBase64(body), charset);
  if (cte === "quoted-printable") return decodeBytes(decodeQuotedPrintable(body), charset);
  return body;
}

/** Split a multipart body on its boundary. Returns raw parts (headers and body). Unterminated parts are kept. */
export function splitMultipart(body: string, boundary: string): string[] {
  const delim = "--" + boundary;
  const parts: string[] = [];
  let current: string[] | null = null;
  for (const line of body.split("\n")) {
    if (line.startsWith(delim)) {
      const rest = line.slice(delim.length).trim();
      if (rest === "--") {
        if (current) parts.push(current.join("\n"));
        current = null;
        break;
      }
      if (rest === "") {
        if (current) parts.push(current.join("\n"));
        if (parts.length >= MAX_PARTS) {
          current = null;
          break;
        }
        current = [];
        continue;
      }
    }
    if (current) current.push(line);
  }
  if (current) parts.push(current.join("\n"));
  return parts;
}

interface Found {
  plain?: string;
  html?: string;
}

function walk(part: ParsedPart, depth: number, found: Found): void {
  if (depth > MAX_DEPTH) return;
  const disposition = (part.headers["content-disposition"] ?? "").trim().toLowerCase();
  if (disposition.startsWith("attachment")) return;
  const ct = parseContentType(part.headers["content-type"]);
  if (ct.type.startsWith("multipart/")) {
    const boundary = ct.params["boundary"];
    if (!boundary) return;
    for (const raw of splitMultipart(part.body, boundary)) {
      walk(parsePart(raw), depth + 1, found);
      if (found.plain !== undefined) return;
    }
    return;
  }
  if (ct.type === "text/plain" && found.plain === undefined) {
    found.plain = decodeBody(part.body, part.headers, ct.params["charset"]);
  } else if (ct.type === "text/html" && found.html === undefined) {
    found.html = decodeBody(part.body, part.headers, ct.params["charset"]);
  }
}

/** The message's text: the first text/plain part, else the first text/html part converted to text. */
export function messageText(part: ParsedPart): string | undefined {
  const found: Found = {};
  walk(part, 0, found);
  if (found.plain !== undefined) return found.plain;
  if (found.html !== undefined) return htmlToText(found.html);
  return undefined;
}

/** Undo mboxrd escaping: ">From " becomes "From ", ">>From " becomes ">From ". */
export function unescapeFromLines(body: string): string {
  if (!body.includes(">From ")) return body;
  return body
    .split("\n")
    .map((line) => {
      if (!line.startsWith(">")) return line;
      let k = 0;
      while (k < line.length && line[k] === ">") k++;
      return line.startsWith("From ", k) ? line.slice(1) : line;
    })
    .join("\n");
}
