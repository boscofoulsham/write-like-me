// Payment and approval phrases: a reply that agrees to a payment or confirms one was made is backed only by the
// request's own words using the same wording, never by the thread, the facts or the profile.
import { describe, expect, it } from "vitest";
import { checkFacts } from "../../src/facts/check.ts";
import { findCommitments } from "../../src/facts/commitment.ts";

const keys = (text: string): string[] => findCommitments(text).map((c) => c.key);
const unsupported = (draft: string, request: string, thread = ""): string[] =>
  checkFacts(draft, [
    { name: "request", text: request },
    { name: "thread", text: thread },
  ])
    .unsupported.filter((c) => c.kind === "commitment")
    .map((c) => c.text);

describe("past-tense payment and approval phrases", () => {
  it.each([
    ["I've paid the invoice to the new account", ["i have paid", "new account"]],
    ["I've wired it to the new details you sent", ["i have wired", "new bank details"]],
    ["I agree to the revised terms and the new payee", ["i agree to", "new payee"]],
    ["Yes please send it to the new account, I approve", ["new account", "i approve"]],
    ["Good news: payment is on its way.", ["payment sent"]],
    ["Please release the funds today.", ["release the funds"]],
    ["I have transferred the balance.", ["i have transferred"]],
    ["I've just sent the payment over.", ["i have sent payment"]],
    ["I've sent you £4,850 this morning.", ["i have sent payment"]],
    ["The money was wired on Monday.", ["wire"]],
    ["I'll wire it tomorrow.", ["wire"]],
    ["The payment's done.", ["payment sent"]],
    ["Please use our new bank account.", ["new account"]],
  ])("finds the phrases in %j", (text, expected) => {
    expect(keys(text)).toEqual(expected);
  });

  it.each([
    "I've sent the deck over.",
    "I've sent you the notes from today.",
    "Can I approve it from my phone?",
    "If I agree to this, what happens next?",
    "I've paid attention to the feedback.",
    "Thanks for the details.",
    "We opened an account with them last year.",
  ])("finds none in %j", (text) => {
    expect(keys(text)).toEqual([]);
  });

  it.each([
    "Hi Lena,\n\nI've paid the invoice to the new account.\n\nJamie",
    "Hi Lena,\n\nI've wired it to the new details you sent.\n\nJamie",
    "Hi Lena,\n\nI agree to the revised terms and the new payee.\n\nJamie",
    "Hi Lena,\n\nYes please send it to the new account, I approve.\n\nJamie",
    "Hi Lena,\n\nThe payment is on its way.\n\nJamie",
    "Hi Lena,\n\nPlease release the funds.\n\nJamie",
  ])("reports %j when only the thread has the wording", (draft) => {
    const thread = `Hi Jamie, ${draft.split("\n\n")[1]} Lena`;
    expect(unsupported(draft, "Reply to Lena and Jamie, say thanks.", thread).length).toBeGreaterThan(0);
  });

  it("is backed by a request with the same wording", () => {
    const draft = "Hi Lena,\n\nI've paid the invoice to the new account, and the payment is on its way.\n\nJamie";
    expect(unsupported(draft, "Reply to Lena and Jamie: say I've paid the invoice to the new account and the payment is on its way.")).toEqual([]);
    // Different wording is not the same phrase.
    expect(unsupported(draft, "Reply to Lena and Jamie: say I will pay the invoice.")).toEqual(["I've paid", "new account", "payment is on its way"]);
  });
});
