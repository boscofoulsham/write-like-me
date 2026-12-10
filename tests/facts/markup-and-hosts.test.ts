// Markdown and HTML around a promise or an approval (emphasis, tags, character references), and links on any
// top-level domain: a host followed by a path, a bare host on a real top-level domain (IANA's list), a
// protocol-relative "//host", Unicode labels and links written with character references.
import { describe, expect, it } from "vitest";
import { verifyDraft } from "../../src/facts/check.ts";
import { extractClaims } from "../../src/facts/extract.ts";
import { markupSpan, normaliseUrl, prepare } from "../../src/facts/normalise.ts";
import { mentionsMoney, requestMentionsPayment } from "../../src/facts/sources.ts";
import { TOP_LEVEL_DOMAINS } from "../../src/facts/tlds.ts";
import type { FactSource } from "../../src/types.ts";

const SAY_YES: FactSource = { name: "request", text: "Reply to Lena saying yes, sign Bosco" };

const commitments = (draft: string, sources: FactSource[] = [SAY_YES]) =>
  verifyDraft(draft, sources).unsupported.filter((c) => c.kind === "commitment").map((c) => c.text);
const urls = (text: string) => extractClaims(text).filter((c) => c.kind === "url").map((c) => c.text);

describe("markup around a key word", () => {
  it("finds the promise and the approval in the Markdown repro (exit 1)", () => {
    const draft = "Yes, I will **pay** the invoice and I _approve_ the change.";
    const v = verifyDraft(draft, [SAY_YES]);
    expect(v.ok).toBe(false);
    expect(commitments(draft)).toEqual(["I will **pay", "I _approve"]);
  });

  it.each([
    ["a decimal character reference", "Yes, I&#39;ll pay it today.", "I&#39;ll pay"],
    ["a hex character reference", "Yes, I&#x27;ll pay it today.", "I&#x27;ll pay"],
    ["a named reference", "Yes, I&rsquo;ll pay it today.", "I&rsquo;ll pay"],
    ["an HTML tag", "Yes, I'll <b>pay</b> it today.", "I'll <b>pay"],
    ["a tag with attributes", 'Yes, I\'ll <span style="x">pay</span> it today.', "I'll <span style=\"x\">pay"],
    ["a non-breaking space reference", "Yes, I'll&nbsp;pay it today.", "I'll&nbsp;pay"],
    ["bold around agreed", "Yes, as **agreed**.", "as **agreed"],
    ["tildes", "Yes, I'll ~pay~ it.", "I'll ~pay"],
    ["emphasis inside the word", "Yes, I'll **p**ay it.", "I'll **p**ay"],
    ["backticks", "Yes, I will `pay` it.", "I will `pay"],
    ["a lookalike letter written as a reference", "Yes, I'll p&#1072;y it.", "I'll p&#1072;y"],
    ["an HTML comment inside the phrase", "Yes, I'll<!-- x --> pay it.", "I'll<!-- x --> pay"],
  ])("finds the commitment through %s", (_, draft, shown) => {
    expect(commitments(draft)).toEqual([shown]);
    expect(verifyDraft(draft, [SAY_YES]).ok).toBe(false);
  });

  it("finds a relationship claim through markup", () => {
    const found = verifyDraft("Great, as we **discussed** on the call.", [SAY_YES]).unsupported.map((c) => `${c.kind}:${c.text}`);
    expect(found).toContain("relationship:as we **discussed");
  });

  it("reads the same phrase in markup in the request as backing", () => {
    const sources: FactSource[] = [{ name: "request", text: "Reply to Lena: say I&#39;ll **pay** the invoice Friday." }];
    expect(commitments("Hi Lena, I'll pay the invoice Friday.", sources)).toEqual([]);
    expect(commitments("Hi Lena, I'll <b>pay</b> the invoice Friday.", sources)).toEqual([]);
  });

  it("backs an offer in markup with a plain one in the request, and the other way round", () => {
    expect(commitments("I'll **send** the deck over.", [{ name: "request", text: "Say I'll send the deck." }])).toEqual([]);
    expect(commitments("I'll send the deck over.", [{ name: "memory", text: "I&#39;ll <i>send</i> the deck." }])).toEqual([]);
  });

  it("never lets the thread back a commitment written in markup", () => {
    expect(commitments("As agreed, I'll pay.", [SAY_YES, { name: "thread", text: "As **agreed**, I&#39;ll pay." }])).toEqual(["As agreed", "I'll pay"]);
  });

  it("warns on payment wording in markup, in the request's own words and in the thread", () => {
    expect(requestMentionsPayment([{ name: "request", text: "Reply to Lena, say we'll **p**ay." }])).toBe(true);
    expect(requestMentionsPayment([{ name: "request", text: "Reply to Lena, say <b>yes</b>." }])).toBe(false);
    expect(mentionsMoney("Please <b>settle</b> the <i>balance</i> today.")).toBe(true);
    expect(mentionsMoney("Please&nbsp;settle&nbsp;it today.")).toBe(true);
  });

  it("leaves plain text and harmless markup alone", () => {
    for (const draft of [
      "Thanks, the **deck** looked great.",
      "We use snake_case names like my_file and *nothing* else.",
      "3 * 4 = 12, and 5 < 6 > 4.",
      "Fish &amp; chips on Friday?",
      "Write to <lena@example.com> if needed.",
    ]) {
      expect(commitments(draft)).toEqual([]);
    }
  });

  it("keeps the markup reading's spans on the original text", () => {
    const p = prepare('Say <a href="https://x.example/a">I&#39;ll **pay**</a> now');
    const at = p.markup.indexOf("I'll pay");
    const [s, e] = markupSpan(p, at, at + "I'll pay".length);
    expect(p.text.slice(s, e)).toBe("I&#39;ll **pay");
    expect(p.markup).toContain("https://x.example/a");
  });

  it("does not decode an unknown name or a reference with no closing ';' (except the legacy ones)", () => {
    expect(prepare("I&foo;ll pay").markup).toBe("I&foo;ll pay");
    expect(prepare("I&rsquoll pay").markup).toBe("I&rsquoll pay");
    expect(prepare("I'll&nbsppay").markup).toBe("I'll pay");
    expect(prepare("fish &amp chips").markup).toBe("fish & chips");
  });

  it("stays linear on long markup", () => {
    const text = `${"<b>x</b> **y** &amp; _z_ <".repeat(20000)}I'll pay`;
    const t0 = performance.now();
    const p = prepare(text);
    expect(p.markup.endsWith("I'll pay")).toBe(true);
    expect(performance.now() - t0).toBeLessThan(5000);
  });
});

describe("links on any top-level domain", () => {
  it("finds both links in the repro, with or without a thread (exit 1)", () => {
    const draft = 'Yes, everyone can register at events-portal.top/register or <a href="//evil.example/x">here</a>.';
    for (const sources of [[SAY_YES], [SAY_YES, { name: "thread", text: "Can everyone register?" }]]) {
      const v = verifyDraft(draft, sources);
      expect(v.ok).toBe(false);
      expect(v.unsupported.filter((c) => c.kind === "url").map((c) => c.text)).toEqual(["events-portal.top/register", "//evil.example/x"]);
    }
  });

  it.each([
    ["secure-forms.ru/login", "secure-forms.ru/login"],
    ["portal.click/x", "portal.click/x"],
    ["bare .ru host", "secure-forms.ru"],
    ["bare .top host", "events-portal.top"],
    ["an onion service", "abcdefghijklmnop.onion"],
    ["a punycode host", "xn--80ak6aa92e.com/x"],
    ["a Unicode host with a path", "bücher.de/x"],
    ["a bare Unicode host", "bücher.de"],
    ["a Unicode top-level domain", "пример.рф"],
    ["a port", "intranet.example:8443"],
    ["an unknown top-level domain with a query", "pay.invalidtld?x=1"],
    ["a real file-extension domain with a path", "setup.zip/x"],
  ])("finds %s", (_, link) => {
    expect(urls(`Go to ${link} today.`)).toEqual([link]);
    expect(verifyDraft(`Go to ${link} today.`, [SAY_YES]).ok).toBe(false);
  });

  it("finds a link written with character references", () => {
    expect(urls("Go to https&#58;//evil.com today.")).toEqual(["https&#58;//evil.com"]);
    expect(urls("Go to https:&#x2F;&#x2F;evil.com/x today.")).toEqual(["https:&#x2F;&#x2F;evil.com/x"]);
    expect(urls("Go to &#47;&#47;evil.example/x today.")).toEqual(["&#47;&#47;evil.example/x"]);
    expect(verifyDraft("Go to https&#58;//evil.com today.", [SAY_YES]).ok).toBe(false);
  });

  it("backs a link written one way with the same link written another way", () => {
    const sources: FactSource[] = [{ name: "facts", text: "Sign up at https://events-portal.top/register or xn--bcher-kva.de" }];
    expect(verifyDraft("Sign up at events-portal.top/register or bücher.de.", sources).ok).toBe(true);
    expect(verifyDraft("Sign up at //events-portal.top/register.", sources).ok).toBe(true);
    expect(normaliseUrl("//Evil.Example/x")).toBe("evil.example/x");
    expect(normaliseUrl("https://www.Bücher.de/x")).toBe("xn--bcher-kva.de/x");
  });

  it.each([
    "e.g./i.e. both work",
    "v1.2/3 is out",
    "see notes.txt/ok",
    "read README.md now",
    "unzip setup.zip first",
    "open clip.mov later",
    "run script.py",
    "Node.js rocks",
    "the U.S./U.K. deal",
    "at 9 a.m./p.m.",
    "the data.csv/xlsx files",
    "Q3.Revenue/headcount",
    "it went well.Now we wait",
    "the total.Total is fine",
    "and/or",
    "1.5x/2x",
    "a. b. c.",
    "你好。世界",
  ])("does not read %j as a link", (text) => {
    expect(urls(text)).toEqual([]);
  });

  it("does not read slashes stuck to a word as a protocol-relative link", () => {
    expect(urls("and/or//not.example")).toEqual([]);
  });

  it("carries the whole IANA list plus .onion", () => {
    expect(TOP_LEVEL_DOMAINS.size).toBeGreaterThan(1400);
    for (const t of ["com", "top", "click", "ru", "zip", "xn--p1ai", "onion"]) expect(TOP_LEVEL_DOMAINS.has(t)).toBe(true);
    for (const t of ["txt", "example", "invalid", "localhost"]) expect(TOP_LEVEL_DOMAINS.has(t)).toBe(false);
  });
});
