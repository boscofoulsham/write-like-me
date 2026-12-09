// Hostile inputs: nothing may throw, hang, or take more than a second.
import { describe, expect, it } from "vitest";
import { anonymise, collectProperNouns } from "../../src/onboarding/anonymise.ts";
import { buildProfileDraftWith } from "../../src/onboarding/build.ts";
import { parseCsv } from "../../src/onboarding/csv.ts";
import { htmlToText } from "../../src/onboarding/html.ts";
import { messageText, parsePart } from "../../src/onboarding/mbox.ts";
import { classify } from "../../src/onboarding/sensitive.ts";
import { readGmailJson, readLinkedInExport, readMbox, readMemory, readPaste } from "../../src/onboarding/sources/index.ts";
import { cleanBody } from "../../src/onboarding/strip.ts";
import { ME, fakeStats, timed } from "./helpers.ts";

const K = 200_000;

const HOSTILE: Record<string, string> = {
  "huge single line": "word ".repeat(K / 5),
  "huge word": "a".repeat(K),
  "200 KB of nested quotes": Array.from({ length: 4000 }, (_, i) => ">".repeat(1 + (i % 60)) + " quoted text").join("\n"),
  "one 200 KB quote line": ">".repeat(K),
  "dotted run": "a.".repeat(K / 2),
  "digits with spaces": "1 ".repeat(K / 2),
  "digits with dashes": "1-".repeat(K / 2),
  "capitals with dashes": "A-".repeat(K / 2),
  "capitalised words": "Max Smith Jones ".repeat(K / 16),
  "at signs": "a@".repeat(K / 2),
  "phone openers": "+1 (".repeat(K / 4),
  "currency runs": "\u00A31".repeat(K / 2),
  "key prefixes": "sk-".repeat(K / 3) + "eyJ".repeat(K / 3),
  "greeting lines": "Hi Max\n".repeat(K / 7),
  "wrote lines": "On x wrote\n".repeat(K / 11),
  "company runs": "Acme Acme Acme ".repeat(K / 15),
  "street runs": "12 Aa Bb Cc ".repeat(K / 12),
  "postcode runs": "AB1 ".repeat(K / 4),
  "open tags": "<".repeat(K),
  "tag soup": "<a ".repeat(K / 3),
  "entity soup": "&#".repeat(K / 2),
  "double quotes": '"'.repeat(K),
  "single quotes": "'a".repeat(K / 2),
  "zero-width flood": "\u200B".repeat(K),
  "control flood": "\u0000\u0001".repeat(K / 2),
};

describe("hostile text through every function", () => {
  for (const [name, input] of Object.entries(HOSTILE)) {
    it(name, () => {
      const ms = timed(() => {
        anonymise(input, { knownNames: ["Max Smith", "company:Acme"], selfNames: ["Jamie"] });
        collectProperNouns([input]);
        classify(input);
        cleanBody(input);
        htmlToText(input);
        parseCsv(input);
        readMemory("- [stated] approved post: " + input, "m");
        readPaste(input);
        readMbox(input, ME);
      });
      expect(ms).toBeLessThan(1000);
    });
  }
});

describe("malformed MIME", () => {
  it("survives deep nesting, endless parts and broken encodings", () => {
    let nested = "Content-Type: text/plain\n\ninnermost text";
    for (let i = 0; i < 50; i++) nested = `Content-Type: multipart/mixed; boundary="b${i}"\n\n--b${i}\n${nested}\n--b${i}--`;
    const manyParts = 'Content-Type: multipart/mixed; boundary="x"\n\n' + "--x\n\nshort\n".repeat(20_000);
    const broken = [
      nested,
      manyParts,
      'Content-Type: multipart/alternative; boundary="never-used"\n\nno parts at all',
      "Content-Type: text/plain\nContent-Transfer-Encoding: base64\n\n!!!not base64%%%",
      "Content-Type: text/plain\nContent-Transfer-Encoding: quoted-printable\n\n=\n=Z=\n=" + "=".repeat(K),
      "Content-Type: text/plain; charset=\"\u0000bogus\"\nContent-Transfer-Encoding: base64\n\naGk=",
      "Content-Type: ;;;;;\n\nx",
      "Content-Type: multipart/mixed; boundary=\"\"\n\n--\n\nx",
      "Subject: " + "folded\n ".repeat(K / 8) + "\n\nbody",
    ];
    for (const raw of broken) {
      const ms = timed(() => {
        expect(() => messageText(parsePart(raw))).not.toThrow();
      });
      expect(ms).toBeLessThan(1000);
    }
    expect(messageText(parsePart(nested))).toBeUndefined(); // deeper than the nesting cap
  });

  it("reads an mbox of broken messages without throwing", () => {
    const mbox = [
      `From x Mon\nFrom: ${ME[0]}\nContent-Type: multipart/mixed; boundary="q"\n\n--q\nContent-Type: text/plain\n\nunterminated part with enough words in it`,
      `From x Mon\nFrom: ${ME[0]}\nContent-Transfer-Encoding: base64\n\n@@@@`,
      `From x Mon\nFrom: <<<>>>\n\nbody`,
      `From x Mon\nFrom:\n\n`,
    ].join("\n\n");
    let out: ReturnType<typeof readMbox> = [];
    expect(() => (out = readMbox(mbox, ME))).not.toThrow();
    expect(out.map((s) => s.text)).toEqual(["unterminated part with enough words in it"]);
  });

  it("stops after 5,000 messages", () => {
    const one = `From x Mon\nFrom: ${ME[0]}\n\nmessage body with enough words in it\n\n`;
    const ms = timed(() => {
      expect(readMbox(one.repeat(6000), ME)).toHaveLength(5000);
    });
    expect(ms).toBeLessThan(1000);
  });
});

describe("malformed CSV and JSON", () => {
  it("handles an unterminated quote in messages.csv", () => {
    const csv = 'FROM,CONTENT\nJamie Rowe,"this quote never ends, and it goes on' + " and on".repeat(K / 7);
    let out: ReturnType<typeof readLinkedInExport> = [];
    const ms = timed(() => {
      out = readLinkedInExport({ messagesCsv: csv }, "Jamie Rowe");
    });
    expect(ms).toBeLessThan(1000);
    expect(out).toHaveLength(1);
  });

  it("handles a CSV of only quotes and commas", () => {
    expect(() => readLinkedInExport({ messagesCsv: '",'.repeat(K / 2), sharesCsv: ',"'.repeat(K / 2) }, "x")).not.toThrow();
  });

  it("handles huge and hostile Gmail JSON", () => {
    const entries = Array.from({ length: 6000 }, (_, i) => ({ id: `m${i}`, from: ME[0], body: "a message body with enough words" }));
    const ms = timed(() => {
      expect(readGmailJson(JSON.stringify(entries), ME)).toHaveLength(5000);
      expect(readGmailJson(JSON.stringify([{ id: "x", from: ME[0], body: "word ".repeat(300_000) }]), ME)).toEqual([]);
      expect(readGmailJson('[{"__proto__": {"polluted": true}, "id": "p", "from": "a", "body": "b"}]', ME)).toEqual([]);
      expect(() => readGmailJson("[".repeat(10_000), ME)).toThrow(/not valid JSON/);
    });
    expect(ms).toBeLessThan(1000);
    expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();
  });
});

describe("build with hostile samples", () => {
  it("builds quickly and safely from many large hostile samples", () => {
    const samples = Object.entries(HOSTILE).map(([id, text]) => ({ id, source: "paste" as const, channel: "email" as const, text }));
    const ms = timed(() => {
      const r = buildProfileDraftWith({ name: "Jamie", samples, today: "2026-12-09" }, { styleStats: (s) => fakeStats(s) });
      expect(r.profile.samples.length).toBeLessThanOrEqual(12);
    });
    expect(ms).toBeLessThan(1000);
  });
});
