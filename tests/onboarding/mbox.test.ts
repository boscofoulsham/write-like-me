import { describe, expect, it } from "vitest";
import {
  decodeBase64,
  decodeBytes,
  decodeQuotedPrintable,
  messageText,
  parseContentType,
  parsePart,
  splitMbox,
  splitMultipart,
  unescapeFromLines,
} from "../../src/onboarding/mbox.ts";

const msg = (from: string, body: string) => `From x@xxx Mon Dec 01 09:00:00 +0000 2026\nFrom: ${from}\nSubject: s\n\n${body}\n`;

describe("splitMbox", () => {
  it("splits on From lines after a blank line that are followed by headers", () => {
    const mbox = msg("a@example.com", "one") + "\n" + msg("b@example.com", "two");
    const parts = splitMbox(mbox);
    expect(parts).toHaveLength(2);
    expect(parts[0]).toContain("From: a@example.com");
    expect(parts[1]).toContain("two");
  });
  it("does not split on a From line in the body", () => {
    const mbox = msg("a@example.com", "line\n\nFrom what I remember, it was fine.\nmore");
    expect(splitMbox(mbox)).toHaveLength(1);
  });
  it("needs a blank line before the separator", () => {
    const mbox = msg("a@example.com", "line\nFrom x@xxx Mon\nFrom: b@example.com");
    expect(splitMbox(mbox)).toHaveLength(1);
  });
  it("stops after the cap", () => {
    const mbox = Array.from({ length: 10 }, (_, i) => msg(`a${i}@example.com`, "x")).join("\n");
    expect(splitMbox(mbox, 3)).toHaveLength(3);
  });
  it("treats a single .eml as one message and junk as none", () => {
    expect(splitMbox("From: a@example.com\nSubject: s\n\nbody")).toHaveLength(1);
    expect(splitMbox("just some text")).toHaveLength(0);
    expect(splitMbox("")).toHaveLength(0);
  });
  it("handles CRLF", () => {
    expect(splitMbox(msg("a@example.com", "one").replace(/\n/g, "\r\n"))).toHaveLength(1);
  });
});

describe("parsePart", () => {
  it("unfolds headers and lower-cases names, first occurrence wins", () => {
    const p = parsePart("Subject: a long\n  folded subject\nFrom: a@example.com\nfrom: b@example.com\n\nbody\n\nmore");
    expect(p.headers["subject"]).toBe("a long folded subject");
    expect(p.headers["from"]).toBe("a@example.com");
    expect(p.body).toBe("body\n\nmore");
  });
  it("copes with no body, no headers and junk header lines", () => {
    expect(parsePart("From: a@example.com").body).toBe("");
    expect(parsePart("\nbody only").body).toBe("body only");
    expect(parsePart("no colon here\n: empty name\n\nb").headers).toEqual({});
  });
});

describe("parseContentType", () => {
  it("parses type and quoted parameters", () => {
    const ct = parseContentType('multipart/alternative; boundary="a;b=c"; charset=UTF-8');
    expect(ct.type).toBe("multipart/alternative");
    expect(ct.params["boundary"]).toBe("a;b=c");
    expect(ct.params["charset"]).toBe("UTF-8");
  });
  it("defaults to text/plain", () => {
    expect(parseContentType(undefined).type).toBe("text/plain");
    expect(parseContentType("").type).toBe("text/plain");
  });
});

describe("decoding", () => {
  it("decodes quoted-printable with soft breaks and UTF-8 bytes", () => {
    expect(decodeBytes(decodeQuotedPrintable("caf=C3=A9 =\nis =E2=80=99open=3D"), "utf-8")).toBe("caf\u00E9 is \u2019open=");
  });
  it("keeps malformed escapes literally", () => {
    expect(decodeBytes(decodeQuotedPrintable("a=ZZb=4"), "utf-8")).toBe("a=ZZb=4");
  });
  it("encodes stray non-ASCII as UTF-8", () => {
    expect(decodeBytes(decodeQuotedPrintable("\u00E9\u{1F600}"), "utf-8")).toBe("\u00E9\u{1F600}");
  });
  it("decodes base64, ignoring junk characters", () => {
    expect(decodeBytes(decodeBase64("aGVs\nbG8=!!"), "utf-8")).toBe("hello");
  });
  it("decodes latin1 and falls back to UTF-8 for unknown charsets", () => {
    expect(decodeBytes(Uint8Array.from([0x63, 0x61, 0x66, 0xe9]), "ISO-8859-1")).toBe("caf\u00E9");
    expect(decodeBytes(Uint8Array.from([0x68, 0x69]), "x-made-up")).toBe("hi");
  });
});

describe("splitMultipart", () => {
  it("splits on the boundary and stops at the close", () => {
    const parts = splitMultipart("preamble\n--b\nA: 1\n\none\n--b\n\ntwo\n--b--\nepilogue", "b");
    expect(parts).toEqual(["A: 1\n\none", "\ntwo"]);
  });
  it("keeps an unterminated last part", () => {
    expect(splitMultipart("--b\n\nonly", "b")).toEqual(["\nonly"]);
  });
});

describe("messageText", () => {
  it("prefers text/plain over text/html", () => {
    const raw = 'Content-Type: multipart/alternative; boundary="b"\n\n--b\nContent-Type: text/html\n\n<p>html</p>\n--b\nContent-Type: text/plain\n\nplain\n--b--';
    expect(messageText(parsePart(raw))).toBe("plain");
  });
  it("falls back to HTML converted to text", () => {
    const raw = "Content-Type: text/html; charset=utf-8\n\n<p>Hi &amp; bye</p>";
    expect(messageText(parsePart(raw))?.trim()).toBe("Hi & bye");
  });
  it("skips attachments", () => {
    const raw =
      'Content-Type: multipart/mixed; boundary="m"\n\n--m\nContent-Type: text/plain\nContent-Disposition: attachment\n\nnot me\n--m\nContent-Type: text/plain\n\nme\n--m--';
    expect(messageText(parsePart(raw))).toBe("me");
  });
  it("returns undefined for multipart without a boundary or without text", () => {
    expect(messageText(parsePart("Content-Type: multipart/mixed\n\nx"))).toBeUndefined();
    expect(messageText(parsePart("Content-Type: image/png\n\nx"))).toBeUndefined();
  });
  it("defaults a part with no Content-Type to text/plain", () => {
    expect(messageText(parsePart("Subject: s\n\nhello"))).toBe("hello");
  });
});

describe("unescapeFromLines", () => {
  it("removes one > from escaped From lines only", () => {
    expect(unescapeFromLines(">From here\n>>From there\n> quoted\nplain")).toBe("From here\n>From there\n> quoted\nplain");
  });
});
