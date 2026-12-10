// Tags and comments inside a word, defanged and spelled-out links, links on file-like top-level domains, contact
// handles on messaging apps, digits of other scripts and sort codes that look like dates.
import { describe, expect, it } from "vitest";
import { checkFacts, unsupportedMessage, verifyDraft } from "../../src/facts/check.ts";
import { extractClaims, extractDetailed } from "../../src/facts/extract.ts";
import { prepare } from "../../src/facts/normalise.ts";
import type { FactSource } from "../../src/types.ts";

const THANKS: FactSource[] = [{ name: "request", text: "Reply to Sam saying thanks." }];
const kinds = (text: string) => extractClaims(text).map((c) => `${c.kind}:${c.text}`);

describe("a tag or comment inside a word", () => {
  it("reads a promise split by a tag or a comment between letters (or a letter and an apostrophe)", () => {
    for (const draft of [
      "Hi Sam, I<b>'ll</b> send the deck.",
      "I'll s<i></i>end the deck.",
      "I'll s<!-- x -->end the deck.",
      "I<span class=\"x\">'</span>ll send the deck.",
    ]) {
      const v = verifyDraft(draft, THANKS);
      expect(v.ok, draft).toBe(false);
      expect(v.unsupported.map((c) => c.kind), draft).toEqual(["commitment"]);
    }
  });

  it("reads a payment phrase split by a tag too, and keeps the claim's original text", () => {
    const v = verifyDraft("Thanks Sam. As agr<b></b>eed, I'll p<i>a</i>y today.", THANKS);
    expect(v.unsupported.filter((c) => c.kind === "commitment").map((c) => c.text)).toEqual(["As agr<b></b>eed", "I'll p<i>a</i>y"]);
  });

  it("keeps the joined reading apart from the markup reading", () => {
    const p = prepare("I'll s<i></i>end it.<br>Thanks");
    expect(p.markup).toBe("I'll s end it. Thanks");
    expect(p.joined).toBe("I'll send it. Thanks");
    // No tag inside a word: the joined reading is the markup one.
    const q = prepare("Thanks <b>Sam</b>!");
    expect(q.joined).toBe(q.markup);
  });

  it("leaves tags between words, and a draft with no promise, alone", () => {
    expect(verifyDraft("Hi Sam, <i>thanks</i> for the deck.", THANKS).ok).toBe(true);
    expect(verifyDraft("Thanks <b>Sam</b>, see you soon.", THANKS).ok).toBe(true);
    // "<b>send</b>" alone, with no trigger before it, is no promise.
    expect(verifyDraft("Hi Sam, thanks for the <b>send</b>-off.", THANKS).ok).toBe(true);
  });
});

describe("defanged and spelled-out links", () => {
  it.each([
    ["Register at evil[.]com/reg", "url:evil[.]com/reg"],
    ["See evil(.)com/reg today", "url:evil(.)com/reg"],
    ["Go to evil dot com slash reg", "url:evil dot com slash reg"],
    ["Open hxxps://evil[.]com/x now", "url:hxxps://evil[.]com/x"],
    ["Write to ops[at]evil[.]com", "email:ops[at]evil[.]com"],
  ])("finds %s as a link no source backs", (draft, claim) => {
    expect(kinds(draft)).toContain(claim);
    const v = verifyDraft(draft, THANKS);
    expect(v.ok).toBe(false);
  });

  it("backs a defanged link with the same link written plainly, and confirms it with the person", () => {
    const sources: FactSource[] = [{ name: "facts", text: "The form is at evil.com/reg." }];
    expect(checkFacts("Register at evil[.]com/reg", sources).unsupported).toEqual([]);
    expect(checkFacts("Go to evil dot com slash reg", sources).unsupported).toEqual([]);
    const request = verifyDraft("Register at evil[.]com/reg", [{ name: "request", text: "Tell Sam to register at evil.com/reg" }]);
    expect(request.requestOnly.map((s) => s.claim.text)).toEqual(["evil[.]com/reg"]);
  });

  it("does not read ordinary words as a spelled-out link", () => {
    for (const draft of ["I'll be at the dot net meetup.", "We met at the polka dot party.", "Meet me (at) the office.", "Use [.] as the separator."]) {
      expect(extractClaims(draft).filter((c) => c.kind === "url" || c.kind === "email"), draft).toEqual([]);
    }
  });
});

describe("links on file-like top-level domains", () => {
  it.each(["Register at evilreg.zip", "Visit evilreg.mov for details", "Please go to evilreg.sh", "Sign up via evilreg.zip"])(
    "counts %s as a link when the words before say it is one",
    (draft) => {
      expect(extractClaims(draft).filter((c) => c.kind === "url")).toHaveLength(1);
    },
  );

  it("counts one followed by a slash as a link", () => {
    expect(kinds("See evilreg.zip/ for it")).toContain("url:evilreg.zip/");
  });

  it("leaves file names alone", () => {
    for (const draft of ["I attached setup.zip.", "The clip is demo.mov.", "We use deploy.sh for this.", "README.md has it."]) {
      expect(extractClaims(draft).filter((c) => c.kind === "url"), draft).toEqual([]);
    }
  });
});

describe("contact handles on messaging apps", () => {
  it.each([
    ["Message @evilreg on telegram", "@evilreg on telegram"],
    ["Ping me @evil.reg via Signal.", "@evil.reg via Signal"],
    ["Telegram: @evilreg", "Telegram: @evilreg"],
    ["Add me on skype:evilreg", "skype:evilreg"],
    ["Join t.me/evilreg", "t.me/evilreg"],
    ["Text wa.me/447700900123", "wa.me/447700900123"],
  ])("finds %s as a contact detail that needs a trusted source", (draft, text) => {
    const v = verifyDraft(draft, THANKS);
    expect(v.unsupported.map((c) => c.text)).toContain(text);
    expect(v.ok).toBe(false);
  });

  it("names a handle as a contact handle in the message", () => {
    const [claim] = checkFacts("Message @evilreg on telegram", THANKS).unsupported;
    expect(claim && unsupportedMessage(claim)).toBe('contact handle "@evilreg on telegram" is not in any source. Ask the person, or cut it.');
  });

  it("is backed by the same handle in a trusted source, and confirmed when only the thread has it", () => {
    expect(verifyDraft("Message @evilreg on telegram", [{ name: "facts", text: "Telegram: @EvilReg" }]).ok).toBe(true);
    const v = verifyDraft("Message @evilreg on telegram", [{ name: "thread", text: "ping me @evilreg on Telegram" }, ...THANKS]);
    expect(v.riskyThreadOnly.map((s) => s.claim.text)).toEqual(["@evilreg on telegram"]);
    expect(v.ok).toBe(false);
  });

  it("leaves mentions with no app, and app names with no handle, alone", () => {
    for (const draft of ["Thanks @lena for the call.", "I signed in to Signal: all good.", "@sam on the call agreed.", "See @sam on line 4.", "@sam on threads like this"]) {
      expect(extractClaims(draft).filter((c) => c.kind === "url"), draft).toEqual([]);
    }
  });
});

describe("digits of other scripts", () => {
  it("folds Arabic-Indic, Devanagari and other decimal digits to ASCII", () => {
    expect(prepare("٤٨٥٠ १२ ৫").text).toBe("4850 12 5");
    expect(prepare("۴۸").text).toBe("48");
  });

  it("checks an amount written in Arabic-Indic digits as the same amount", () => {
    expect(verifyDraft("The fee is ٤٨٥٠ pounds.", [{ name: "facts", text: "The fee is 4850 pounds." }]).ok).toBe(true);
    const v = verifyDraft("Please pay £٤,٨٥٠ today.", [{ name: "facts", text: "The fee is £5,000." }]);
    expect(v.unsupported.map((c) => `${c.kind}:${c.text}`)).toContain("money:£٤,٨٥٠");
  });

  it("finds a phone number in Arabic-Indic digits", () => {
    const ex = extractDetailed("Ring me on ٠٧٧٠٠ ٩٠٠١٢٣", "draft");
    expect(ex.items.map((d) => d.norm)).toContainEqual({ t: "phone", value: "07700900123" });
  });
});

describe("sort codes that look like dates", () => {
  it("reads 11-22-33 as a sort code, not a date", () => {
    expect(extractDetailed("Use 11-22-33 please", "draft").items.map((d) => d.norm)).toContainEqual({ t: "ident", value: "112233" });
    expect(kinds("Use 11-22-33 please")).toEqual(["number:11-22-33"]);
  });

  it("reads a pair of pairs after the words sort code as a sort code, even when it could be a date", () => {
    expect(extractDetailed("sort code: 10-12-26", "draft").items.map((d) => d.norm)).toContainEqual({ t: "ident", value: "101226" });
  });

  it("keeps a dd-mm-yy date and a slashed date as dates", () => {
    expect(extractDetailed("See you on 10-12-26", "draft").items.map((d) => d.norm)).toContainEqual({ t: "date", day: 10, month: 12, year: 2026 });
    expect(extractDetailed("See you on 11/22/2033", "draft").items.map((d) => d.norm)).toContainEqual({ t: "date", day: 22, month: 11, year: 2033 });
  });

  it("backs a sort code only with the same sort code", () => {
    expect(verifyDraft("Sort code 11-22-33.", [{ name: "facts", text: "sort code 11-22-33" }]).unsupported.map((c) => c.text)).toEqual(["Sort code"]);
    expect(verifyDraft("See you on 22/11/2033.", [{ name: "facts", text: "sort code 11-22-33" }]).unsupported.map((c) => c.text)).toEqual(["22/11/2033"]);
  });
});
