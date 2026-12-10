// The fact checker on real human writing (evals/corpus/human: Enron emails and published letters). Offers and promises
// fire only on real promises, never on sign-offs. Every pinned hit was read by hand: if a change moves one, read the new
// hits before updating it.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { claimsWithNorms, extractDetailed } from "../../src/facts/extract/index.ts";
import { asksSomething, hasAffirmative } from "../../src/facts/agree.ts";
import { asksForPersonalDetails } from "../../src/facts/personal.ts";
import { hiddenCharacters } from "../../src/text/hidden.ts";
import { mentionsMoney, splitPasted } from "../../src/facts/sources.ts";

const DIR = new URL("../../evals/corpus/human/", import.meta.url);

/** Pinned counts, each read by hand when it was set. */
const PINNED = {
  /** Every text in the corpus. */
  texts: 469,
  /** 72 are real promises, offers or sends ("I'll call you on sat", "I have attached my resume"); 4 are not (two plans, a remark on style, a line of a poem). */
  offers: 76,
  /** Texts that ask about money or bank details (the money warning). */
  moneyTexts: 41,
  /** The only non-ASCII letters in the corpus are accented Latin, so other scripts are tested in hidden-memory-and-purchases.test.ts. */
  hiddenLines: 0,
  /** Texts that ask for something: a question, "please" and a verb, "can you" ... */
  askingTexts: 186,
  /** No word in the corpus mixes in letters from another alphabet. */
  lookalikes: 0,
};

/** 19 give a real yes or an agreement ("Sounds great", "I shall be glad to do it"), 2 a plan ("This I will do"), 1 a mood. */
const AFFIRMATIVE_TEXTS = [
  "enron-personal-38", "enron-sent-118", "enron-sent-121", "enron-sent-129", "enron-sent-14", "enron-sent-15",
  "enron-sent-164", "enron-sent-169", "enron-sent-191", "enron-sent-212", "enron-sent-55", "enron-sent-56",
  "gutenberg-austen-letters-15", "gutenberg-austen-letters-2", "gutenberg-austen-letters-3", "gutenberg-eden-letters-11",
  "gutenberg-eden-letters-18", "gutenberg-keats-letters-23", "gutenberg-keats-letters-30", "gutenberg-twain-letters-14",
  "gutenberg-twain-letters-5", "gutenberg-twain-letters-8",
];

/** Read as requests, these split as a pasted message: each has a name and an ask after its first line. */
const PASTE_TEXTS = ["enron-personal-1", "enron-sent-57", "gutenberg-twain-letters-3"];

/** Enron room numbers, tag names and a deal number: all real identifiers. */
const REFERENCE_CODES = ["CAN7889351", "EB1355", "EB1372", "EB4054", "EPE1152", "EPE1153", "YK1853"];

/** Payment and agreement phrases; "I have paid" is a real payment ("I have paid nine shillings on her account"). */
const PAYMENT_PHRASES = ["account number", "as discussed", "as discussed", "i have paid", "i shall pay", "i will pay", "transfer", "transfer"];

/** The only links; old internal "Name@ENRON" addresses and "Click@Home" have no top-level domain and are left out. */
const LINKS = ["mail.enron.com", "telluride.org"];

/** Real asks for a phone number ("What's a phone number to reach you?"); "did you ever find your cell phone???" is not one. */
const PERSONAL_DETAIL_ASKS = ["enron-personal-13", "enron-sent-251"];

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
    expect(texts).toBe(PINNED.texts);
  });

  it("finds 76 offers and promises, each read by hand", () => {
    expect(all.filter((h) => h.offer)).toHaveLength(PINNED.offers);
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
    expect(money).toBe(PINNED.moneyTexts);
    expect(hidden).toBe(PINNED.hiddenLines);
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
    expect(asking).toBe(PINNED.askingTexts);
    expect(paste.sort()).toEqual(PASTE_TEXTS);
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
    expect(lookalikes).toBe(PINNED.lookalikes);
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
    expect(codes.sort()).toEqual(REFERENCE_CODES);
  });

  it("finds 8 payment and agreement phrases", () => {
    expect(all.filter((h) => !h.offer).map((h) => h.text.toLowerCase()).sort()).toEqual(PAYMENT_PHRASES);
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
    expect(links.sort()).toEqual(LINKS);
    expect(asks.sort()).toEqual(PERSONAL_DETAIL_ASKS);
  });

  it("never fires inside a sign-off (let me know, look forward, I'll let you know, speak soon ...)", () => {
    expect(signOffs).toBeGreaterThan(20);
    expect(all.filter((h) => h.inSignOff)).toEqual([]);
  });
});

describe("the README states the pinned corpus count", () => {
  it("says how many promises and offers the checker finds on the human texts", () => {
    const readme = readFileSync(join(import.meta.dirname, "..", "..", "README.md"), "utf8");
    expect(readme).toContain(`On the ${PINNED.texts} human texts it finds ${PINNED.offers} promises and offers`);
  });
});
