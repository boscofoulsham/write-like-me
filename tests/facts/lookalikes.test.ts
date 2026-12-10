// Lookalike letters and compatibility forms (security review): Cyrillic or Greek letters inside Latin words and
// full-width digits must not hide a commitment, an amount or an account number, and a word with lookalike letters is a
// claim of its own that nothing backs.
import { describe, expect, it } from "vitest";
import { checkFacts } from "../../src/facts/check.ts";
import { foldLookalikes } from "../../src/facts/confusables.ts";
import { extractClaims } from "../../src/facts/extract.ts";
import { originalSlice, prepare } from "../../src/facts/normalise.ts";

const kinds = (draft: string): string[] => extractClaims(draft).map((c) => `${c.kind}: ${c.text}`);

describe("lookalike letters", () => {
  it("finds the commitments a Cyrillic letter hides, and reports each mixed word", () => {
    const draft = "As аgreed, I'll pаy the balance to the new аccount, sоrt code 20-45-77.";
    expect(kinds(draft)).toEqual([
      "commitment: As аgreed",
      "lookalike: аgreed",
      "commitment: I'll pаy",
      "lookalike: pаy",
      "commitment: new аccount",
      "lookalike: аccount",
      "commitment: sоrt code",
      "lookalike: sоrt",
      "number: 20-45-77",
    ]);
    const result = checkFacts(draft, [{ name: "request", text: "As agreed, I'll pay the new account, sort code 20-45-77." }]);
    // The request backs the folded phrases, never the lookalike words.
    expect(result.unsupported.map((c) => `${c.kind}: ${c.text}`)).toEqual([
      "lookalike: аgreed",
      "lookalike: pаy",
      "lookalike: аccount",
      "lookalike: sоrt",
    ]);
  });

  it("folds Greek lookalikes and a word made only of lookalike letters in a Latin text", () => {
    expect(kinds("I'll ρay it.")).toEqual(["commitment: I'll ρay", "lookalike: ρay"]);
    // "рау" is all Cyrillic, every letter a lookalike, in an English sentence.
    expect(kinds("Then I'll рау it today.")).toContain("commitment: I'll рау");
  });

  it("is not backed by a source with the same lookalike word", () => {
    const draft = "Use the nеw account.";
    const result = checkFacts(draft, [{ name: "request", text: draft }, { name: "facts", text: draft }]);
    expect(result.unsupported.map((c) => c.kind)).toContain("lookalike");
  });

  it("leaves Cyrillic and Greek text, and plain Latin text, alone", () => {
    expect(foldLookalikes("Привет, как дела?").words).toEqual([]);
    expect(foldLookalikes("Καλημέρα και ευχαριστώ").words).toEqual([]);
    expect(kinds("Thanks for the intro to Kofi, see you on Friday.").some((k) => k.startsWith("lookalike"))).toBe(false);
    // A Greek letter used as a symbol on its own is not a Latin word.
    expect(kinds("The β coefficient was fine.").some((k) => k.startsWith("lookalike"))).toBe(false);
  });

  it("keeps offsets: the reported text is the original word", () => {
    const p = prepare("say pаy now");
    expect(p.text).toBe("say pay now");
    const [s, e] = p.lookalikes[0]!;
    expect(originalSlice(p, s, e)).toBe("pаy");
  });
});

describe("compatibility forms (NFKC)", () => {
  it("reads full-width digits and signs as plain ones", () => {
    const draft = "I will pay £４,８５０ into account ４１５５８８１２";
    expect(kinds(draft)).toEqual([
      "commitment: I will pay",
      "money: £４,８５０",
      "number: ４１５５８８１２",
    ]);
    const result = checkFacts(draft, [{ name: "request", text: "Say I will pay £4,850 into account 41558812." }]);
    expect(result.unsupported).toEqual([]);
    expect(checkFacts(draft, [{ name: "thread", text: "Pay £4,850 into account 41558812." }]).threadOnly).toHaveLength(2);
  });

  it("reads full-width and styled letters as plain ones", () => {
    expect(kinds("Ａs agreed, done.")).toEqual(["commitment: Ａs agreed"]);
    // Mathematical bold "I'll pay" (surrogate pairs), reported with the original characters.
    const bold = "\u{1D408}'ll \u{1D429}\u{1D41A}\u{1D432} it.";
    expect(kinds(bold)).toEqual([`commitment: ${"\u{1D408}'ll \u{1D429}\u{1D41A}\u{1D432}"}`]);
  });

  it("keeps an ellipsis, a fraction and a superscript as written", () => {
    expect(prepare("wait… ½ day, 5 m²").text).toBe("wait… ½ day, 5 m²");
    expect(kinds("I'll send the deck… and the notes.").length).toBe(1);
  });

  it("drops bidi controls", () => {
    expect(kinds("As a‮greed, done.")).toEqual(["commitment: As a‮greed"]);
  });
});
