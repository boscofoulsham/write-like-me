import { describe, expect, it } from "vitest";
import {
  MAX_SAMPLE_CHARS,
  capLength,
  cleanBody,
  countWords,
  isTooShort,
  normaliseText,
  removeInvisible,
  stripQuotedAndSignature,
} from "../../src/onboarding/strip.ts";

describe("normaliseText", () => {
  it("normalises line endings and trims lines", () => {
    expect(normaliseText("a\r\nb\rc  \n   d")).toBe("a\nb\nc\nd");
  });
  it("removes zero-width and bidi control characters", () => {
    expect(normaliseText("Pri\u200Bya \u202Eevil\u202C \uFEFFok\u2066x\u2069")).toBe("Priya evil okx");
  });
  it("turns odd spaces and tabs into single spaces", () => {
    expect(normaliseText("a\u00A0\u00A0b\tc\u2003d")).toBe("a b c d");
  });
  it("removes control characters but keeps new lines", () => {
    expect(normaliseText("a\u0000b\u0007c\nd\u009F")).toBe("abc\nd");
  });
  it("squeezes blank lines and trims the ends", () => {
    expect(normaliseText("\n\n a \n\n\n\n b \n\n")).toBe("a\n\nb");
  });
  it("folds styled maths letters and full-width letters to plain ones", () => {
    expect(normaliseText("\u{1D40C}\u{1D41A}\u{1D431} \uFF2D\uFF41\uFF58")).toBe("Max Max");
  });
  it("turns Unicode line separators into new lines", () => {
    expect(normaliseText("a\u2028b\u2029c")).toBe("a\nb\nc");
  });
});

describe("removeInvisible", () => {
  it("only removes invisible characters", () => {
    expect(removeInvisible("a\u200Db\u00ADc d")).toBe("abc d");
  });
});

describe("stripQuotedAndSignature", () => {
  const cut = (s: string) => normaliseText(stripQuotedAndSignature(s));
  it("cuts at 'On <date>, <name> wrote:'", () => {
    expect(cut("Sounds good.\n\nOn Mon, 1 Dec 2026, Max <max@example.com> wrote:\nOld text")).toBe("Sounds good.");
  });
  it("cuts a wrote: line wrapped over two lines", () => {
    expect(cut("Yes please.\nOn Mon, 1 Dec 2026 at 10:00, Max Smith <max@example.com>\nwrote:\nold")).toBe("Yes please.");
  });
  it("cuts French and German quote intros", () => {
    expect(cut("Merci.\nLe lun. 1 dec. 2026, Max a \u00E9crit :\nold")).toBe("Merci.");
    expect(cut("Danke.\nAm Mo., 1. Dez. 2026 schrieb Max:\nold")).toBe("Danke.");
  });
  it("removes lines starting with > but keeps the person's inline replies", () => {
    expect(cut("> question one?\nmy answer one\n>> older\n> question two?\nmy answer two")).toBe("my answer one\nmy answer two");
  });
  it("cuts at -----Original Message-----", () => {
    expect(cut("Thanks!\n-----Original Message-----\nFrom: x")).toBe("Thanks!");
  });
  it("cuts an Outlook From/Sent block", () => {
    expect(cut("Great.\nFrom: Max Smith\nSent: Monday\nTo: me\nSubject: hi\n\nold")).toBe("Great.");
  });
  it("keeps a lone From: line that is not a header block", () => {
    expect(cut("From: the team, with love and thanks")).toBe("From: the team, with love and thanks");
  });
  it("cuts at an Outlook underscore separator", () => {
    expect(cut("Fine by me.\n________________________________\nFrom: x")).toBe("Fine by me.");
  });
  it("cuts forwarded messages", () => {
    expect(cut("FYI\n---------- Forwarded message ---------\nFrom: x")).toBe("FYI");
    expect(cut("Have a look\n\nBegin forwarded message:\n\nFrom: x")).toBe("Have a look");
  });
  it("cuts signatures and phone footers", () => {
    expect(cut("Cheers\n-- \nJamie Rowe\n+44 20 7946 0958")).toBe("Cheers");
    expect(cut("On my way\n\nSent from my iPhone")).toBe("On my way");
    expect(cut("Done\nGet Outlook for iOS")).toBe("Done");
  });
  it("cuts legal disclaimers", () => {
    expect(cut("See you then.\nThis email and any attachments are confidential.")).toBe("See you then.");
    expect(cut("Ok.\nCONFIDENTIALITY NOTICE: blah")).toBe("Ok.");
  });
});

describe("cleanBody", () => {
  it("normalises, strips quotes and signatures in one go", () => {
    expect(cleanBody("Hi\u200B Max,\r\n\r\nYes!\r\n\r\n-- \r\nJamie\r\n")).toBe("Hi Max,\n\nYes!");
  });
  it("caps very long text", () => {
    const long = "word ".repeat(10_000);
    expect(cleanBody(long).length).toBeLessThanOrEqual(MAX_SAMPLE_CHARS);
  });
});

describe("capLength", () => {
  it("leaves short text alone", () => {
    expect(capLength("short", 100)).toBe("short");
  });
  it("cuts at a line break or a space", () => {
    expect(capLength("aaaa bbbb\ncccc dddd", 12)).toBe("aaaa bbbb");
    expect(capLength("aaaa bbbb cccc", 12)).toBe("aaaa bbbb");
  });
  it("hard-cuts text with no breaks", () => {
    expect(capLength("x".repeat(50), 10)).toBe("x".repeat(10));
  });
});

describe("countWords and isTooShort", () => {
  it("counts words with letters or digits only", () => {
    expect(countWords("Hi - there , 2 of us !")).toBe(5);
    expect(countWords("")).toBe(0);
  });
  it("treats under five words as too short", () => {
    expect(isTooShort("Thanks so much Ellie")).toBe(true);
    expect(isTooShort("Thanks so much Ellie, brilliant")).toBe(false);
  });
});
