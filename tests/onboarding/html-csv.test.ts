import { describe, expect, it } from "vitest";
import { csvRecords, parseCsv } from "../../src/onboarding/csv.ts";
import { decodeEntities, htmlToText, looksLikeHtml } from "../../src/onboarding/html.ts";

describe("decodeEntities", () => {
  it("decodes named, decimal and hex entities once", () => {
    expect(decodeEntities("Bramble &amp; Co &#39;x&#39; &#x2019; &pound;5 &amp;lt;")).toBe("Bramble & Co 'x' \u2019 \u00A35 &lt;");
  });
  it("drops invalid code points and leaves unknown names", () => {
    expect(decodeEntities("a&#0;b&#xD800;c&#9999999;d &bogus; e")).toBe("abcd &bogus; e");
  });
  it("returns text without & untouched", () => {
    expect(decodeEntities("plain")).toBe("plain");
  });
});

describe("looksLikeHtml", () => {
  it("spots tags", () => {
    expect(looksLikeHtml("<div>hi</div>")).toBe(true);
    expect(looksLikeHtml("hi<br>there")).toBe(true);
    expect(looksLikeHtml("a < b and <https://example.com>")).toBe(false);
  });
});

describe("htmlToText", () => {
  it("turns block tags into new lines and decodes entities", () => {
    expect(htmlToText("<p>Hi Max,</p><p>Yes &amp; no.<br>Bye</p>")).toBe("\nHi Max,\n\nYes & no.\nBye\n");
  });
  it("drops scripts, styles, comments and the head", () => {
    expect(htmlToText("<head><title>t</title></head><style>p{}</style><script>alert(1)</script><!-- c -->ok")).toBe("ok");
  });
  it("stops at a Gmail quote or a blockquote", () => {
    expect(htmlToText('mine<div class="gmail_quote">theirs</div>')).toBe("mine");
    expect(htmlToText("mine<blockquote>theirs</blockquote>after")).toBe("mine");
    expect(htmlToText('mine<div id="divRplyFwdMsg">theirs</div>')).toBe("mine");
  });
  it("copes with unterminated tags and comments", () => {
    expect(htmlToText("ok <div class='x")).toBe("ok ");
    expect(htmlToText("ok <!-- never closed")).toBe("ok ");
    expect(htmlToText("ok <script>never closed")).toBe("ok ");
  });
  it("matches closing tags case-insensitively", () => {
    expect(htmlToText("<SCRIPT>x</SCRIPT>ok")).toBe("ok");
  });
});

describe("parseCsv", () => {
  it("parses quoted fields, doubled quotes and embedded new lines", () => {
    expect(parseCsv('a,b\n"x, y","say ""hi""\nthere"\n')).toEqual([
      ["a", "b"],
      ["x, y", 'say "hi"\nthere'],
    ]);
  });
  it("handles CRLF, CR and a BOM", () => {
    expect(parseCsv("\uFEFFa,b\r\n1,2\r3,4")).toEqual([
      ["a", "b"],
      ["1", "2"],
      ["3", "4"],
    ]);
  });
  it("keeps empty fields", () => {
    expect(parseCsv("a,,c\n,,\n")).toEqual([
      ["a", "", "c"],
      ["", "", ""],
    ]);
  });
  it("takes the rest of the input when a quote is never closed", () => {
    expect(parseCsv('a,"never closed\nb,c')).toEqual([["a", "never closed\nb,c"]]);
  });
  it("keeps a stray quote inside an unquoted field", () => {
    expect(parseCsv('5" screen,ok')).toEqual([['5" screen', "ok"]]);
  });
  it("returns nothing for empty input", () => {
    expect(parseCsv("")).toEqual([]);
  });
});

describe("csvRecords", () => {
  it("keys rows by lower-case trimmed header names", () => {
    expect(csvRecords(" FROM ,Content\nJamie,hello\nMax")).toEqual([
      { from: "Jamie", content: "hello" },
      { from: "Max", content: "" },
    ]);
  });
  it("is safe with headers like __proto__", () => {
    const rows = csvRecords("__proto__,from\nx,y");
    expect(rows[0]?.["from"]).toBe("y");
    expect(Object.getPrototypeOf(rows[0])).toBeNull();
  });
  it("returns nothing without a header", () => {
    expect(csvRecords("")).toEqual([]);
  });
});
