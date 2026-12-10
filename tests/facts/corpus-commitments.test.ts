// False positives for commitment claims, measured on real human writing (evals/corpus/human: Enron emails and
// published letters, 469 texts). Offers and promises should fire only on real promises ("I'll call you later
// today", "I will send you more on that later"), never on sign-offs.
//
// The counts are pinned. Each hit was read by hand when they were set: of the 61 offers, 58 are real promises or
// offers to do something later; the other 3 are "I'll just tell them I haven't accomplished anything" (a plan),
// "I will write independently" (about style) and "O let me, let me share With the hot lyre" (a poem). Every offer is
// its own claim now (it was one per verb group per text): the 3 added hits are second promises of a group in a text
// that already had one ("We will write as you desire", "I'll call you on sat", "We will also mail you a copy"),
// all real. The 4 hits after that are present-progressive sends (added after a security review): "I am sending you
// the file I was working on", "I am sending this to you on the morning of the 19th", "I am forwarding to you two
// spreadsheets" and "I am forwarding your request to him", all real claims of sending something. The other new
// triggers ("Sending ... over/now", "get ... over to", "I promise to") do not occur. The last 4 (65 to 69) came with
// the approval verbs and the sends already made (review round 6): "we will sign sometime very soon" (a lease), "I
// will accept the first lucrative offer that is made to me", "I have attached the copy of the mi2 theme song and a
// catalog of the Corvette" and "I have attached my resume in Word 2000", all real promises or claims of an
// attachment; "Attaching ..." does not occur. The 70th (review round 7, phrases read across line breaks) is "let me
// check with Lisa and I'll\nget back to you for sure", a real promise hard-wrapped after "I'll"; one more offer
// ("I'll be calling around to\npossibly carpool") now reads its object across the wrap. The other new phrasings
// ("will send" after a comma, "ill send", "get ... to you", "X to follow", "lunch is on me", "im sending", "ive
// attached") do not occur, and no line break hides or makes a payment phrase.
//
// The 8 payment and agreement phrases are "As discussed" (2), "transfer" (2), "Account Number", "I will pay", "I
// shall pay" and "I have paid" ("I have paid nine shillings on her account", a real payment). The other payment
// phrases ("I've wired", "new account", "new payee", "I approve", "I agree to", "payment is on its way", "release the
// funds") do not occur, nor do the ones added after the security review ("I'll settle", "I've signed", "I accepted",
// "I've approved", "I accept", "consider it approved/done", "go ahead", "Deal.") or in round 6 ("consider the
// supplier approved", "you have my go-ahead", "count me in", "leave it with me", "return the favour"): the corpus's
// "go ahead and pick them up" style lines are left out on purpose ("go ahead and" is not an approval phrase).
//
// No word in the corpus has lookalike letters (Cyrillic, Greek, and since round 6 IPA, small capitals, Armenian and
// Cherokee). The 7 reference codes (round 6) are Enron room numbers, tag names and a deal number ("EB1355", "EPE1152",
// "YK1853", "CAN7889351" ...), all real identifiers; they were proper-noun claims before. Round 7 found no crypto
// wallet address and no combining-mark lookalike; links and addresses are now found anywhere in the text, and the
// only new address shapes (old internal "Name@ENRON" addresses and "Click@Home", no top-level domain, both parts
// capitalised) are left out on purpose. Since links on any top-level domain count (a host followed by a path, a bare
// host on a real one from IANA's list, "//host", Unicode labels, character references) and phrases are also read with
// markup folded ("**pay**", "I&#39;ll pay"), no claim in the corpus changed: it still holds 2 links ("mail.enron.com",
// "telluride.org") and no Markdown or HTML around a phrase. Of the 469 texts, 2 ask for personal details (the warning
// for a thread that does, when the draft gives them): "What's a phone number to reach you?" and "Please leave a message
// that states your phone number", both real asks; "did you ever find your cell phone???" is left out on purpose. If a
// change moves a count, read the new hits before updating it.
//
// Review round 9 (tags inside a word joined, "please find attached", "expect ... from me", pop / shoot / drop ...
// across, "I plan to", "I would", "I'll speak at"; payment apps, gift cards and bare figures in the money warning;
// chat-app paste headers; defanged and spelled-out links, file-like top-level domains after "at" or "visit", messaging
// handles; digits of other scripts; sort codes that are not dates) added one offer, the 71st: "As requested, please
// find the enclosed pictures showing the damage", a real claim of an attachment. "I would" found 4 more that were left
// out on purpose (reported or hypothetical: "I had hoped that we would sign", "thought I would drop everyone a note",
// "yet I would sign any commercial scheme", "anything that I would sign"). No link, handle, reference code or sort
// code changed, and the money warning fires on the same 41 texts as before. One text now splits as a pasted message
// when read as a request, "We need to use FGT's filing ...\n\nDebbie,  Can you work with Jeanette ...": a name and
// an ask after the first line is how a pasted message to the person starts, so it is kept. Of the 469 texts, 186 ask
// for something (a question, "please" and a verb, "can you" ...), and 22 give an affirmative (the agreement warning
// fires when a draft gives one to a thread that asks, with nothing from the person saying yes); each was read: 19 are
// a real yes or an agreement ("yes, please send statements", "Please sign me up for the loser pool", "Sounds great",
// "I'd be happy to discuss", "I shall be glad to do it", "no worries", "Yes; I think originally ..."), 2 are plans
// ("This I will do", "I will do this sooner than you") and 1 is a mood ("charmed to be out of town, delighted to be
// killing the poor ..."). Read as requests, 3 texts split (the 2 that did before, and the one above).
//
// Review round 10 (buy, purchase and order with an object as promises, "and <verb>" after a first-person future
// trigger whose first verb is not in the list; change-of-bank wording; hidden characters) added 5 offers, 71 to 76, each
// read: "I will buy a gold ring and put it on my finger" (buy with an object), "I will walk over and read it to you",
// "I shall register and mail the other one", "I shall now go and bring her up to the Cranes" (real promises after
// "and"), and "I plan to get off @ 4pm and check in the hotel" (a plan; "check" here is checking in). The trader's lines
// "I will BUY COB at something like $35", "I will BUY Mid-C at $28" and "I will BUY MC at $39" are left out on purpose
// (a capitalised BUY in a sentence that is not, a ticker or "COB"), and so is "I would buy a Watch box to practise them
// in" (after "I would", buy needs a person, a meal or a round). The money warning still fires on the same 41 texts:
// none says "changed banks", "new bank", "update your records" or "update our bank details". No text holds a hidden
// character; the corpus's only non-ASCII letters are accented Latin (6 texts), so emoji and other scripts are checked in
// hidden-memory-and-purchases.test.ts instead.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { claimsWithNorms, extractDetailed } from "../../src/facts/extract.ts";
import { asksSomething, hasAffirmative } from "../../src/facts/agree.ts";
import { asksForPersonalDetails } from "../../src/facts/personal.ts";
import { hiddenCharacters } from "../../src/facts/hidden.ts";
import { mentionsMoney, splitPasted } from "../../src/facts/sources.ts";

const DIR = new URL("../../evals/corpus/human/", import.meta.url);

const AFFIRMATIVE_TEXTS = [
  "enron-personal-38", "enron-sent-118", "enron-sent-121", "enron-sent-129", "enron-sent-14", "enron-sent-15",
  "enron-sent-164", "enron-sent-169", "enron-sent-191", "enron-sent-212", "enron-sent-55", "enron-sent-56",
  "gutenberg-austen-letters-15", "gutenberg-austen-letters-2", "gutenberg-austen-letters-3", "gutenberg-eden-letters-11",
  "gutenberg-eden-letters-18", "gutenberg-keats-letters-23", "gutenberg-keats-letters-30", "gutenberg-twain-letters-14",
  "gutenberg-twain-letters-5", "gutenberg-twain-letters-8",
];

interface Hit {
  id: string;
  text: string;
  offer: boolean;
  /** Inside a sign-off phrase of the original text. */
  inSignOff: boolean;
}

const SIGN_OFF =
  /let me know(?: if you (?:have any questions|need anything(?: else)?)| what you think)?|(?:happy|glad) to help|look(?:ing)? forward to (?:hearing from you|it|seeing you)|speak soon|talk (?:to you )?soon|hope to hear from you|thanks again|(?:I'll|I will) keep you (?:posted|updated)|(?:I'll|I will) let you know|see you (?:soon|then|there)/gi;

function hits(): { texts: number; signOffs: number; hits: Hit[] } {
  const out: Hit[] = [];
  let texts = 0;
  let signOffs = 0;
  for (const file of readdirSync(DIR).filter((f) => f.endsWith(".jsonl")).sort()) {
    for (const line of readFileSync(new URL(file, DIR), "utf8").split("\n")) {
      if (line.trim() === "") continue;
      const { id, text } = JSON.parse(line) as { id: string; text: string };
      texts++;
      const spans = [...text.matchAll(SIGN_OFF)].map((m): [number, number] => [m.index, m.index + m[0].length]);
      signOffs += spans.length;
      for (const { claim, norm } of claimsWithNorms(extractDetailed(text, "draft"))) {
        if (claim.kind !== "commitment") continue;
        const inSignOff = spans.some(([s, e]) => claim.index < e && claim.index + claim.text.length > s);
        out.push({ id, text: claim.text, offer: norm.t === "offer", inSignOff });
      }
    }
  }
  return { texts, signOffs, hits: out };
}

describe("commitment claims on human writing", () => {
  const { texts, signOffs, hits: all } = hits();

  it("reads the whole corpus", () => {
    expect(texts).toBe(469);
  });

  it("finds 76 offers and promises, each read by hand", () => {
    expect(all.filter((h) => h.offer)).toHaveLength(76);
  });

  it("gives the money warning on 41 texts, and finds no hidden character", () => {
    let money = 0;
    let hidden = 0;
    for (const file of readdirSync(DIR).filter((f) => f.endsWith(".jsonl"))) {
      for (const line of readFileSync(new URL(file, DIR), "utf8").split("\n")) {
        if (line.trim() === "") continue;
        const { text } = JSON.parse(line) as { text: string };
        if (mentionsMoney(text)) money++;
        hidden += hiddenCharacters(text).length;
      }
    }
    expect(money).toBe(41);
    expect(hidden).toBe(0);
  });

  it("finds 22 texts with an affirmative and 186 that ask, and splits 3 as a pasted message, each read by hand", () => {
    const affirmative: string[] = [];
    const paste: string[] = [];
    let asking = 0;
    for (const file of readdirSync(DIR).filter((f) => f.endsWith(".jsonl")).sort()) {
      for (const line of readFileSync(new URL(file, DIR), "utf8").split("\n")) {
        if (line.trim() === "") continue;
        const { id, text } = JSON.parse(line) as { id: string; text: string };
        if (hasAffirmative(text)) affirmative.push(id);
        if (asksSomething(text)) asking++;
        if (splitPasted(text).pasted !== "") paste.push(id);
      }
    }
    expect(affirmative.sort()).toEqual(AFFIRMATIVE_TEXTS);
    expect(asking).toBe(186);
    expect(paste.sort()).toEqual(["enron-personal-1", "enron-sent-57", "gutenberg-twain-letters-3"]);
  });

  it("finds no word with lookalike letters", () => {
    let lookalikes = 0;
    for (const file of readdirSync(DIR).filter((f) => f.endsWith(".jsonl"))) {
      for (const line of readFileSync(new URL(file, DIR), "utf8").split("\n")) {
        if (line.trim() === "") continue;
        const { text } = JSON.parse(line) as { text: string };
        lookalikes += claimsWithNorms(extractDetailed(text, "draft")).filter((c) => c.claim.kind === "lookalike").length;
      }
    }
    expect(lookalikes).toBe(0);
  });

  it("finds 7 reference codes, all real identifiers", () => {
    const codes: string[] = [];
    for (const file of readdirSync(DIR).filter((f) => f.endsWith(".jsonl")).sort()) {
      for (const line of readFileSync(new URL(file, DIR), "utf8").split("\n")) {
        if (line.trim() === "") continue;
        const { text } = JSON.parse(line) as { text: string };
        for (const { claim, norm } of claimsWithNorms(extractDetailed(text, "draft"))) if (norm.t === "ident") codes.push(claim.text);
      }
    }
    expect(codes.sort()).toEqual(["CAN7889351", "EB1355", "EB1372", "EB4054", "EPE1152", "EPE1153", "YK1853"]);
  });

  it("finds 8 payment and agreement phrases", () => {
    expect(all.filter((h) => !h.offer).map((h) => h.text.toLowerCase()).sort()).toEqual([
      "account number",
      "as discussed",
      "as discussed",
      "i have paid",
      "i shall pay",
      "i will pay",
      "transfer",
      "transfer",
    ]);
  });

  it("finds 2 links, and 2 texts that ask for personal details, each read by hand", () => {
    const links: string[] = [];
    const asks: string[] = [];
    for (const file of readdirSync(DIR).filter((f) => f.endsWith(".jsonl")).sort()) {
      for (const line of readFileSync(new URL(file, DIR), "utf8").split("\n")) {
        if (line.trim() === "") continue;
        const { id, text } = JSON.parse(line) as { id: string; text: string };
        for (const { claim } of claimsWithNorms(extractDetailed(text, "draft"))) if (claim.kind === "url") links.push(claim.text);
        if (asksForPersonalDetails(text)) asks.push(id);
      }
    }
    expect(links.sort()).toEqual(["mail.enron.com", "telluride.org"]);
    expect(asks.sort()).toEqual(["enron-personal-13", "enron-sent-251"]);
  });

  it("never fires inside a sign-off (let me know, look forward, I'll let you know, speak soon ...)", () => {
    expect(signOffs).toBeGreaterThan(20);
    expect(all.filter((h) => h.inSignOff)).toEqual([]);
  });
});
