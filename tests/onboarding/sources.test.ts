import { describe, expect, it } from "vitest";
import {
  GmailJsonError,
  findQuotes,
  hasSentLabel,
  guessChannel,
  readGmailJson,
  readGmailJsonReport,
  normaliseProfileUrl,
  readLinkedInExport,
  readLinkedInExportReport,
  readMbox,
  readMboxReport,
  readMemory,
  readMemoryReport,
  readPaste,
  readPasteReport,
  removeHtmlComments,
} from "../../src/onboarding/sources/index.ts";
import { ME, ME_NAME, fixture } from "./helpers.ts";

const byId = <T extends { id: string }>(list: T[], id: string) => list.find((s) => s.id === id);

describe("readGmailJson (fixture)", () => {
  const report = readGmailJsonReport(fixture("gmail-sent.json"), ME);
  const samples = report.samples;

  it("keeps only messages from the person, as email samples from gmail", () => {
    expect(samples.length).toBeGreaterThanOrEqual(10);
    for (const s of samples) {
      expect(s.source).toBe("gmail");
      expect(s.channel).toBe("email");
      expect(s.id).toMatch(/^gmail-[A-Za-z0-9_-]+$/);
    }
    expect(byId(samples, "gmail-g05")).toBeUndefined();
    expect(report.dropped).toContainEqual({ id: "gmail-g05", reason: "not-authored-by-person" });
  });
  it("strips quoted replies", () => {
    const g01 = byId(samples, "gmail-g01");
    expect(g01?.text).toContain("Thursday works really well");
    expect(g01?.text).not.toContain("are you free on Thursday");
    expect(g01?.text.endsWith("Jamie")).toBe(true);
    expect(g01?.date).toBe("2026-12-01");
  });
  it("strips forwarded messages, keeping the note above", () => {
    const g02 = byId(samples, "gmail-g02");
    expect(g02?.text).toBe("Tom, see below! Thought you'd like this one, they're hiring for a junior strategy role.");
  });
  it("strips signatures, iPhone footers, Outlook blocks, original messages and disclaimers", () => {
    expect(byId(samples, "gmail-g03")?.text).not.toContain("7946");
    expect(byId(samples, "gmail-g04")?.text).toBe("Yes!! Count me in for Friday, I'll bring the cake and the slides.");
    expect(byId(samples, "gmail-g10")?.text).not.toContain("Ostara Health team");
    expect(byId(samples, "gmail-g13")?.text).not.toContain("confidential");
    expect(byId(samples, "gmail-g16")?.text).not.toContain("Coffee on Wednesday?");
  });
  it("converts HTML bodies and drops the Gmail quote", () => {
    const g11 = byId(samples, "gmail-g11");
    expect(g11?.text).toContain('the "first 90 days"');
    expect(g11?.text).not.toContain("<");
    expect(g11?.text).not.toContain("Here is the deck");
  });
  it("removes zero-width characters", () => {
    expect(byId(samples, "gmail-g16")?.text.startsWith("Hi Priya,")).toBe(true);
  });
  it("drops samples under five words and skips invalid entries", () => {
    expect(report.dropped).toContainEqual({ id: "gmail-g12", reason: "too-short" });
    expect(byId(samples, "gmail-g14")).toBeUndefined();
    expect(report.dropped.find((d) => d.id === "gmail-g14")).toBeUndefined();
  });
  it("matches the person's address case-insensitively and in Name <addr> form", () => {
    const json = JSON.stringify([{ id: "1", from: '"Jamie" <JAMIE.Rowe@Example.com>', body: "one two three four five six" }]);
    expect(readGmailJson(json, ["Jamie Rowe <jamie.rowe@example.com>"])).toHaveLength(1);
  });
});

describe("readGmailJson (failure cases)", () => {
  it("throws a clear error for invalid JSON and for JSON that is not an array of messages", () => {
    // A broken export must not look like an empty one.
    expect(() => readGmailJson("{not json", ME)).toThrow(GmailJsonError);
    expect(() => readGmailJson("{not json", ME)).toThrow(/not valid JSON/);
    expect(() => readGmailJson("", ME)).toThrow(/not valid JSON/);
    expect(() => readGmailJson('"a string"', ME)).toThrow(/expected a JSON array/);
    expect(() => readGmailJson("null", ME)).toThrow(/expected a JSON array/);
    expect(() => readGmailJson('{"msgs": []}', ME)).toThrow(/expected a JSON array/);
    expect(() => readGmailJsonReport("42", ME)).toThrow(/expected a JSON array/);
  });
  it("never quotes the input in the error", () => {
    try {
      readGmailJson('{"body": "my secret plans', ME);
      expect.unreachable();
    } catch (e) {
      expect(String((e as Error).message)).not.toContain("secret");
    }
  });
  it("skips entries of the wrong shape inside an array", () => {
    expect(readGmailJson('[1, "x", null, {"id": 1}]', ME)).toEqual([]);
    expect(readGmailJson("[]", ME)).toEqual([]);
  });
  it("reports a message over 1 MB as too long", () => {
    const json = JSON.stringify([{ id: "big", from: ME[0], body: "word ".repeat(250_000) }]);
    expect(readGmailJsonReport(json, ME).dropped).toEqual([{ id: "gmail-big", reason: "too-long" }]);
  });
  it("accepts {messages: [...]} and numeric ids", () => {
    const json = JSON.stringify({ messages: [{ id: 7, from: ME[0], body: "a message with enough words in it" }] });
    expect(readGmailJson(json, ME)[0]?.id).toBe("gmail-7");
  });
  it("sanitises ids and keeps them unique", () => {
    const body = "a message with enough words in it";
    const json = JSON.stringify([
      { id: "../../etc/<x>", from: ME[0], body },
      { id: "../../etc/<x>", from: ME[0], body },
      { id: "", from: ME[0], body },
    ]);
    const ids = readGmailJson(json, ME).map((s) => s.id);
    expect(ids).toEqual(["gmail-etcx", "gmail-etcx-2", "gmail-3"]);
  });
  it("ignores an empty me list and odd me entries", () => {
    const json = JSON.stringify([{ id: "1", from: ME[0], body: "a message with enough words in it" }]);
    expect(readGmailJson(json, [])).toEqual([]);
    expect(readGmailJson(json, [42 as unknown as string, ME[0] as string])).toHaveLength(1);
  });
  it("leaves out an unparseable date", () => {
    const json = JSON.stringify([{ id: "1", from: ME[0], date: "not a date", body: "a message with enough words in it" }]);
    expect(readGmailJson(json, ME)[0]?.date).toBeUndefined();
  });
});

describe("readMbox (fixture)", () => {
  const report = readMboxReport(fixture("takeout-sent.mbox"), ME);
  const samples = report.samples;
  it("keeps the person's messages and skips others", () => {
    expect(samples.map((s) => s.id)).toEqual(["mbox-1", "mbox-2", "mbox-3", "mbox-5", "mbox-6"]);
    expect(report.dropped).toContainEqual({ id: "mbox-4", reason: "not-authored-by-person" });
    expect(samples.every((s) => s.source === "gmail" && s.channel === "email")).toBe(true);
  });
  it("decodes quoted-printable and prefers text/plain", () => {
    const s = byId(samples, "mbox-1")?.text ?? "";
    expect(s).toContain("Thanks for the intro to Larkspur Capital, it\u2019s really kind of you.");
    expect(s).toContain("\u00A3250");
    expect(s).not.toContain("HTML version");
    expect(byId(samples, "mbox-1")?.date).toBe("2026-12-01");
  });
  it("decodes base64 and matches an upper-case From address", () => {
    expect(byId(samples, "mbox-2")?.text).toContain("Just checking you got the invite for Thursday?");
  });
  it("converts an HTML-only message and drops styles and the quote", () => {
    const s = byId(samples, "mbox-3")?.text ?? "";
    expect(s).toContain("Lunch on Friday sounds perfect, I\u2019ll book somewhere near the station.");
    expect(s).not.toContain("color");
    expect(s).not.toContain("lunch on Friday?");
  });
  it("decodes latin1, unescapes >From and keeps body lines starting with From", () => {
    const s = byId(samples, "mbox-5")?.text ?? "";
    expect(s).toContain("caf\u00E9");
    expect(s).toContain("From the archive:");
    expect(s).toContain("From what I remember");
  });
  it("finds text inside nested multipart and skips attachments", () => {
    const s = byId(samples, "mbox-6")?.text ?? "";
    expect(s).toContain("one-pager");
    expect(s).not.toContain("PDF");
  });
  it("skips a multipart message with no boundary", () => {
    expect(byId(samples, "mbox-7")).toBeUndefined();
    expect(report.dropped).toContainEqual({ id: "mbox-7", reason: "too-short" });
  });
  it("returns nothing for empty or junk input", () => {
    expect(readMbox("", ME)).toEqual([]);
    expect(readMbox("random text\nwith no headers", ME)).toEqual([]);
  });
  it("skips messages over 1 MB", () => {
    const big = `From x@xxx Mon\nFrom: ${ME[0]}\n\n${"word ".repeat(220_000)}\n`;
    expect(readMbox(big, ME)).toEqual([]);
    expect(readMboxReport(big, ME).dropped).toEqual([{ id: "mbox-1", reason: "too-long" }]);
  });
});

describe("readMbox (X-Gmail-Labels)", () => {
  const body = "a message body with plenty of words in it";
  const msg = (labels?: string) =>
    `From 1@xxx Mon\nFrom: ${ME[0]}\n${labels === undefined ? "" : `X-Gmail-Labels: ${labels}\n`}Subject: hi\n\n${body}\n\n`;
  it("needs the Sent label when the header is present, so a spoofed From in the inbox is not the person's writing", () => {
    const report = readMboxReport(msg("Inbox,Important,Opened") + msg("Sent,Opened") + msg() + msg('"Sent"') + msg("Category Updates,Inbox"), ME);
    expect(report.samples.map((s) => s.id)).toEqual(["mbox-2", "mbox-3", "mbox-4"]);
    expect(report.dropped).toEqual([
      { id: "mbox-1", reason: "not-authored-by-person" },
      { id: "mbox-5", reason: "not-authored-by-person" },
    ]);
  });
  it("hasSentLabel matches the whole label, in any case", () => {
    expect(hasSentLabel(undefined)).toBe(true);
    expect(hasSentLabel("Opened, sent")).toBe(true);
    expect(hasSentLabel("Unsent drafts,Inbox")).toBe(false);
    expect(hasSentLabel("")).toBe(false);
  });
});

describe("readLinkedInExport (fixture)", () => {
  const files = { messagesCsv: fixture("linkedin/messages.csv"), sharesCsv: fixture("linkedin/Shares.csv") };
  const report = readLinkedInExportReport(files, ME_NAME);
  const samples = report.samples;
  it("keeps only rows FROM the person", () => {
    expect(report.dropped.filter((d) => d.reason === "not-authored-by-person").map((d) => d.id)).toEqual([
      "linkedin-m2",
      "linkedin-m5",
    ]);
    expect(samples.every((s) => s.source === "linkedin")).toBe(true);
  });
  it("marks a short first message of a conversation as a note and the rest as DMs", () => {
    expect(byId(samples, "linkedin-m3")?.channel).toBe("linkedin-note");
    expect(byId(samples, "linkedin-m1")?.channel).toBe("linkedin-dm");
    expect(byId(samples, "linkedin-m4")?.channel).toBe("linkedin-dm");
  });
  it("parses quoted CSV with doubled quotes and new lines", () => {
    expect(byId(samples, "linkedin-m1")?.text).toBe(
      "Thanks Daniel! Honestly that's the best advice I've had all week.\n\nI'll try the \"one page plan\" idea, and I'll let you know how it goes, promise.",
    );
    expect(byId(samples, "linkedin-m1")?.date).toBe("2026-12-05");
  });
  it("strips HTML and entities", () => {
    expect(byId(samples, "linkedin-m6")?.text).toBe("Hi Ellie, congrats on the new role at Bramble & Co! I'd love to hear how the first month went.\n\nJamie");
  });
  it("reads posts from Shares.csv and skips empty commentary", () => {
    const posts = samples.filter((s) => s.channel === "post");
    expect(posts.map((p) => p.id)).toEqual(["linkedin-p1", "linkedin-p3"]);
    expect(posts[0]?.text).toContain('- ask "why" twice');
  });
  it("drops messages under five words", () => {
    expect(report.dropped).toContainEqual({ id: "linkedin-m7", reason: "too-short" });
  });
  it("takes the profile URL in the most conversations as the person's, so the name does not decide", () => {
    expect(report.identity).toEqual({ url: "linkedin.com/in/example-jamie", how: "counted" });
    expect(readLinkedInExport(files, "  jamie   ROWE ")).toHaveLength(samples.length);
    expect(readLinkedInExport(files, "")).toHaveLength(samples.length);
  });
});

describe("readLinkedInExport (namesakes)", () => {
  // From the second review: someone else called Jamie Rowe messages the person. Fictional.
  const messagesCsv = fixture("linkedin-namesake/messages.csv");

  it("drops a message from another profile with the same display name", () => {
    const r = readLinkedInExportReport({ messagesCsv }, ME_NAME);
    expect(r.identity).toEqual({ url: "linkedin.com/in/example-jamie", how: "counted" });
    expect(r.samples.map((s) => s.id)).toEqual(["linkedin-m1"]);
    expect(r.dropped).toEqual([{ id: "linkedin-m2", reason: "not-authored-by-person" }]);
    expect(JSON.stringify(r.samples)).not.toContain("NDA");
  });

  it("uses --me-profile-url when given, in any spelling of the URL", () => {
    const r = readLinkedInExportReport({ messagesCsv }, ME_NAME, { meProfileUrl: "HTTPS://linkedin.com/in/Impostor-777/?trk=x" });
    expect(r.identity).toEqual({ url: "linkedin.com/in/impostor-777", how: "given" });
    expect(r.samples.map((s) => s.id)).toEqual(["linkedin-m2"]);
    expect(readLinkedInExport({ messagesCsv }, ME_NAME, { meProfileUrl: "https://www.linkedin.com/in/example-jamie/" }).map((s) => s.id)).toEqual(["linkedin-m1"]);
  });

  it("counts every URL in a recipient cell that lists several", () => {
    const csv = [
      "CONVERSATION ID,FROM,SENDER PROFILE URL,TO,RECIPIENT PROFILE URLS,DATE,CONTENT",
      'g1,Max Bell,https://www.linkedin.com/in/max,"Jamie Rowe, Ana Ruiz","https://www.linkedin.com/in/me,https://www.linkedin.com/in/ana",2026-12-01,welcome to the group chat everyone',
      "c2,Jamie Rowe,https://www.linkedin.com/in/me,Ana Ruiz,https://www.linkedin.com/in/ana,2026-12-02,thanks so much for the intro yesterday",
      "c3,Jamie Rowe,https://www.linkedin.com/in/other,Max Bell,https://www.linkedin.com/in/max,2026-12-03,a message from a namesake that is not mine",
    ].join("\n");
    const r = readLinkedInExportReport({ messagesCsv: csv }, ME_NAME);
    expect(r.identity.url).toBe("linkedin.com/in/me");
    expect(r.samples.map((s) => s.id)).toEqual(["linkedin-m2"]);
  });

  it("breaks a tie with the name, and keeps nothing when the name cannot break it", () => {
    const two = [
      "CONVERSATION ID,FROM,SENDER PROFILE URL,TO,RECIPIENT PROFILE URLS,DATE,CONTENT",
      "c1,Jamie Rowe,https://www.linkedin.com/in/me,Daniel Okafor,https://www.linkedin.com/in/daniel,2026-12-01,thanks so much for the advice today",
      "c1,Daniel Okafor,https://www.linkedin.com/in/daniel,Jamie Rowe,https://www.linkedin.com/in/me,2026-12-02,happy to help any time at all",
    ].join("\n");
    const tie = readLinkedInExportReport({ messagesCsv: two }, ME_NAME);
    expect(tie.identity).toEqual({ url: "linkedin.com/in/me", how: "counted" });
    expect(tie.samples.map((s) => s.id)).toEqual(["linkedin-m1"]);

    const namesakes = [
      "CONVERSATION ID,FROM,SENDER PROFILE URL,TO,RECIPIENT PROFILE URLS,DATE,CONTENT",
      "c1,Jamie Rowe,https://www.linkedin.com/in/a,Jamie Rowe,https://www.linkedin.com/in/b,2026-12-01,hello from one jamie to the other",
      "c1,Jamie Rowe,https://www.linkedin.com/in/b,Jamie Rowe,https://www.linkedin.com/in/a,2026-12-02,and hello back from the other jamie",
    ].join("\n");
    const ambiguous = readLinkedInExportReport({ messagesCsv: namesakes }, ME_NAME);
    expect(ambiguous.identity).toEqual({ how: "ambiguous" });
    expect(ambiguous.samples).toEqual([]);
    expect(ambiguous.dropped.map((d) => d.reason)).toEqual(["not-authored-by-person", "not-authored-by-person"]);
  });

  it("falls back to the name when the URL columns are there but empty", () => {
    const csv = "CONVERSATION ID,FROM,SENDER PROFILE URL,RECIPIENT PROFILE URLS,DATE,CONTENT\nc1,Jamie Rowe,,,2026-12-01,thanks so much for the advice today";
    const r = readLinkedInExportReport({ messagesCsv: csv }, ME_NAME);
    expect(r.identity).toEqual({ how: "none" });
    expect(r.samples.map((s) => s.id)).toEqual(["linkedin-m1"]);
  });

  it("matches the name case-insensitively in an export without profile URLs", () => {
    const csv = "CONVERSATION ID,FROM,DATE,CONTENT\nc1,Jamie Rowe,2026-12-01,thanks so much for the advice today\nc1,Max Bell,2026-12-02,any time at all, happy to help";
    expect(readLinkedInExport({ messagesCsv: csv }, "  jamie   ROWE ").map((s) => s.id)).toEqual(["linkedin-m1"]);
    expect(readLinkedInExport({ messagesCsv: csv }, "")).toEqual([]);
  });

  it("normalises profile URLs", () => {
    expect(normaliseProfileUrl(" https://www.LinkedIn.com/in/Jamie-R/?miniProfileUrn=x#top ")).toBe("linkedin.com/in/jamie-r");
    expect(normaliseProfileUrl("linkedin.com/in/jamie-r")).toBe("linkedin.com/in/jamie-r");
  });
});

describe("readLinkedInExport (edge cases)", () => {
  it("returns nothing for missing or empty files", () => {
    expect(readLinkedInExport({}, ME_NAME)).toEqual([]);
    expect(readLinkedInExport({ messagesCsv: "", sharesCsv: "" }, ME_NAME)).toEqual([]);
    expect(readLinkedInExport({ messagesCsv: "nothing,useful\n1,2" }, ME_NAME)).toEqual([]);
  });
  it("groups by TO when there is no conversation id", () => {
    const csv = "FROM,TO,DATE,CONTENT\nJamie Rowe,Max,2026-12-02 10:00:00 UTC,a second message to max here\nJamie Rowe,Max,2026-12-01 10:00:00 UTC,a first note to max here please";
    const out = readLinkedInExport({ messagesCsv: csv }, ME_NAME);
    expect(out.map((s) => s.channel)).toEqual(["linkedin-dm", "linkedin-note"]);
  });
  it("treats a long first message as a DM", () => {
    const csv = `CONVERSATION ID,FROM,DATE,CONTENT\nc1,Jamie Rowe,2026-12-01,${"word ".repeat(80)}`;
    expect(readLinkedInExport({ messagesCsv: csv }, ME_NAME)[0]?.channel).toBe("linkedin-dm");
  });
  it("uses file order when dates do not parse", () => {
    const csv = "CONVERSATION ID,FROM,DATE,CONTENT\nc1,Jamie Rowe,??,the first one in the file here\nc1,Jamie Rowe,??,the second one in the file here";
    expect(readLinkedInExport({ messagesCsv: csv }, ME_NAME).map((s) => s.channel)).toEqual(["linkedin-note", "linkedin-dm"]);
  });
});

describe("readMemory (fixture)", () => {
  const report = readMemoryReport(fixture("memory.md"), "commonplace");
  const samples = report.samples;
  const texts = samples.map((s) => s.text);
  it("extracts quoted passages of eight or more words from stated and approved observed lines", () => {
    expect(samples.every((s) => s.source === "memory")).toBe(true);
    expect(samples.map((s) => s.channel)).toEqual(["post", "cover-note", "dm", "application-answer", "email"]);
  });
  it("turns slashes into paragraph breaks when the line says so", () => {
    expect(texts[0]).toBe(
      "I just open sourced the little tool I use to keep notes between my agents. It's rough\n\nbut it works, and I'd love feedback from anyone building with it.",
    );
    expect(samples[0]?.date).toBe("2026-12-09");
  });
  it("skips short quotes, inferred lines, observed lines without approval words and HTML comments", () => {
    expect(texts.join("\n")).not.toContain("Can I send you my CV");
    expect(texts.join("\n")).not.toContain("inferred line");
    expect(texts.join("\n")).not.toContain("end of the same day");
    expect(texts.join("\n")).not.toContain("HTML comment");
  });
  it("uses the source name in ids", () => {
    expect(samples[0]?.id).toBe("commonplace-1");
    expect(readMemory('- [stated] post: "one two three four five six seven eight"', "my notes/../x")[0]?.id).toMatch(/^my-notes-x-1$/);
  });
  it("returns nothing for empty input", () => {
    expect(readMemory("", "m")).toEqual([]);
  });
});

describe("memory helpers", () => {
  it("removeHtmlComments removes comments, including unterminated ones", () => {
    expect(removeHtmlComments("a<!-- x\ny -->b<!-- open")).toBe("ab");
  });
  it("findQuotes finds double, curly and single quotes but not apostrophes", () => {
    const line = `said "one" and \u201Ctwo\u201D and 'it's three' and don't`;
    expect(findQuotes(line).map((q) => line.slice(q.start, q.end))).toEqual(["one", "two", "it's three"]);
  });
  it("findQuotes stops on unclosed quotes", () => {
    expect(findQuotes('a "never closed')).toEqual([]);
    expect(findQuotes("a 'never closed and 'again")).toEqual([]);
  });
  it("findQuotes pairs a curly opener with a straight closer, and keeps going after it", () => {
    const line = '\u201Cone" then \u201Ctwo" then "three"';
    expect(findQuotes(line).map((q) => line.slice(q.start, q.end))).toEqual(["one", "two", "three"]);
  });
  it("findQuotes is linear on a long line of openers with no closer (1 MB in under 3 s)", () => {
    // Searching the rest of the line for a closer from every curly opener would be quadratic (29.8 s on 256 KB).
    const MB = 1024 * 1024;
    for (const unit of ['\u201Ca" ', "\u201Ca ", '"a ', " 'a", " 'ab"]) {
      const line = unit.repeat(Math.ceil(MB / unit.length));
      const t0 = performance.now();
      findQuotes(line);
      expect(performance.now() - t0, JSON.stringify(unit)).toBeLessThan(3000);
    }
  });
  it("readMemory skips a line over 20,000 characters and reports it as too long", () => {
    const long = '- [stated] approved post: "' + "word ".repeat(5000) + '"';
    const md = `${long}\n- [stated] approved post: "one two three four five six seven eight"`;
    const t0 = performance.now();
    const report = readMemoryReport("- [stated] " + '\u201Ca" '.repeat(300_000) + "\n" + md, "m");
    expect(performance.now() - t0).toBeLessThan(3000);
    expect(report.dropped).toEqual([
      { id: "m-line-1", reason: "too-long" },
      { id: "m-line-2", reason: "too-long" },
    ]);
    expect(report.samples.map((s) => s.text)).toEqual(["one two three four five six seven eight"]);
  });
  it("guessChannel picks the nearest channel word before the quote", () => {
    const g = (prefix: string) => guessChannel(prefix + ': "x"', prefix.length + 2, 0);
    expect(g("approved LinkedIn post")).toBe("post");
    expect(g("LinkedIn note to a founder")).toBe("linkedin-note");
    expect(g("job platform note")).toBe("application-answer");
    expect(g("cover letter for the role")).toBe("cover-note");
    expect(g("email, then a WhatsApp")).toBe("dm");
    expect(g("approved LinkedIn DM")).toBe("linkedin-dm");
    expect(g("approved email")).toBe("email");
    expect(g("nothing to go on")).toBe("other");
  });
});

describe("readPaste (fixture)", () => {
  const report = readPasteReport(fixture("paste.txt"));
  it("splits on dash lines and reads the channel line", () => {
    expect(report.samples.map((s) => [s.id, s.channel])).toEqual([
      ["paste-1", "email"],
      ["paste-2", "dm"],
      ["paste-3", "other"],
    ]);
    expect(report.samples[0]?.text.startsWith("Hi Sam,")).toBe(true);
    expect(report.samples[0]?.text).not.toContain("channel:");
    expect(report.dropped).toEqual([{ id: "paste-4", reason: "too-short" }]);
  });
  it("defaults to other and copes with empty input", () => {
    expect(readPaste("just a single sample with no channel line")[0]?.channel).toBe("other");
    expect(readPaste("")).toEqual([]);
    expect(readPaste("---\n---\n")).toEqual([]);
  });
});
