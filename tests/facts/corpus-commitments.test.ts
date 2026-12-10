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
// triggers ("Sending ... over/now", "get ... over to", "I promise to") do not occur. The 8 payment and agreement phrases are "As discussed" (2), "transfer" (2), "Account Number", "I will
// pay", "I shall pay" and "I have paid" ("I have paid nine shillings on her account", a real payment). The other
// payment phrases ("I've wired", "new account", "new payee", "I approve", "I agree to", "payment is on its way",
// "release the funds") do not occur, nor do the ones added after the security review ("I'll settle", "I've signed",
// "I accepted", "I've approved", "I accept", "consider it approved/done", "go ahead", "Deal."): the corpus's "go
// ahead and pick them up" style lines are left out on purpose ("go ahead and" is not an approval phrase). No word in
// the corpus has lookalike letters. If a change moves a count, read the new hits before updating it.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { claimsWithNorms, extractDetailed } from "../../src/facts/extract.ts";

const DIR = new URL("../../evals/corpus/human/", import.meta.url);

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

  it("finds 65 offers and promises, each read by hand", () => {
    expect(all.filter((h) => h.offer)).toHaveLength(65);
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

  it("never fires inside a sign-off (let me know, look forward, I'll let you know, speak soon ...)", () => {
    expect(signOffs).toBeGreaterThan(20);
    expect(all.filter((h) => h.inSignOff)).toEqual([]);
  });
});
