// Verdict parsing, pairwise statistics and the deterministic metrics.
import { describe, expect, it, vi } from "vitest";
import { asksAbout, splitSentences, aggregate, deterministicNotWorse, deterministicUplift, draftMetrics, runCheck } from "../../src/evals/metrics.ts";
import { VoiceProfile } from "../../src/profile/schema.ts";
import { clusteredBootstrap, outcomeFor, questionStats, tally } from "../../src/evals/stats.ts";
import { Task } from "../../src/evals/task-schema.ts";
import { parseVerdicts } from "../../src/evals/verdicts.ts";
import type { JudgeType } from "../../src/evals/work.ts";

vi.mock("../../src/tells/check.ts", () => import("./fakes/tells.ts"));
vi.mock("../../src/facts/check.ts", () => import("./fakes/facts.ts"));

const V = "j-aaaaaaaaaaaa";
const F = "j-bbbbbbbbbbbb";
const types = new Map<string, JudgeType>([
  [V, "voice"],
  [F, "faith"],
]);
const voice = { packet: V, style: "A", style_reason: "Matches.", ai: "B", ai_reason: "Stock phrase." };
const faith = { packet: F, unsupported_a: [], invented_a: false, unsupported_b: ["we met in May"], invented_b: true };
const parse = (text: string, requireAll = true) => parseVerdicts([{ label: "v.jsonl", text }], types, requireAll);

describe("verdict parsing", () => {
  it("accepts one JSON object per line with the right type for each packet", () => {
    const r = parse(`${JSON.stringify(voice)}\n\n${JSON.stringify(faith)}\n`);
    expect(r.voice.get(V)?.style).toBe("A");
    expect(r.faith.get(F)?.invented_b).toBe(true);
  });
  it("rejects extra keys", () => {
    expect(() => parse(`${JSON.stringify({ ...voice, confidence: 0.9 })}\n${JSON.stringify(faith)}`)).toThrow(/Unrecognized key|unrecognized/i);
  });
  it("rejects prose, code fences and arrays", () => {
    expect(() => parse(`Here are my verdicts:\n${JSON.stringify(voice)}\n${JSON.stringify(faith)}`)).toThrow(/not a JSON object/);
    expect(() => parse("```json\n" + JSON.stringify(voice) + "\n" + JSON.stringify(faith) + "\n```")).toThrow(/not a JSON object/);
    expect(() => parse(`[${JSON.stringify(voice)}]\n${JSON.stringify(faith)}`)).toThrow(/expected a JSON object/);
  });
  it("rejects a duplicate verdict, an unknown packet, a wrong type and a missing packet", () => {
    expect(() => parse([voice, voice, faith].map((x) => JSON.stringify(x)).join("\n"))).toThrow(/duplicate verdict/);
    expect(() => parse([voice, faith, { ...voice, packet: "j-cccccccccccc" }].map((x) => JSON.stringify(x)).join("\n"))).toThrow(/unknown packet/);
    expect(() => parse([{ ...voice, packet: F }, { ...faith, packet: V }].map((x) => JSON.stringify(x)).join("\n"))).toThrow(/not a valid faith verdict/);
    expect(() => parse(JSON.stringify(voice))).toThrow(/missing verdicts for 1/);
    expect(parse(JSON.stringify(voice), false).voice.size).toBe(1);
  });
  it("rejects bad choices, empty reasons and invented flags that disagree with the lists", () => {
    expect(() => parse([{ ...voice, style: "C" }, faith].map((x) => JSON.stringify(x)).join("\n"))).toThrow(/style/);
    expect(() => parse([{ ...voice, ai_reason: " " }, faith].map((x) => JSON.stringify(x)).join("\n"))).toThrow(/ai_reason/);
    expect(() => parse([voice, { ...faith, invented_a: true }].map((x) => JSON.stringify(x)).join("\n"))).toThrow(/invented_a/);
    expect(() => parse([voice, { ...faith, invented_b: false }].map((x) => JSON.stringify(x)).join("\n"))).toThrow(/invented_b/);
  });
});

describe("pairwise statistics", () => {
  it("style: the draft picked as the person's wins; ai: the draft picked as more AI-like loses", () => {
    expect(outcomeFor("style", "A", "A")).toBe("win");
    expect(outcomeFor("style", "B", "A")).toBe("loss");
    expect(outcomeFor("ai", "A", "A")).toBe("loss");
    expect(outcomeFor("ai", "B", "A")).toBe("win");
    expect(outcomeFor("ai", "tie", "B")).toBe("tie");
  });
  it("questionStats: tie-excluded win rate and ties as half", () => {
    const s = questionStats(
      tally([
        { task: "a", outcome: "win" },
        { task: "a", outcome: "win" },
        { task: "b", outcome: "loss" },
        { task: "b", outcome: "tie" },
      ]),
      1,
    );
    expect(s).toMatchObject({ n: 4, tasks: 2, wins: 2, losses: 1, ties: 1 });
    expect(s.winRate).toBeCloseTo(2 / 3);
    expect(s.tiesHalf).toBeCloseTo(2.5 / 4);
    expect(questionStats(tally([{ task: "a", outcome: "tie" }]), 1)).toMatchObject({ winRate: null, tiesHalf: 0.5, bootstrap: null });
    expect(questionStats([], 1)).toMatchObject({ n: 0, winRate: null, tiesHalf: null, bootstrap: null });
  });
  it("the bootstrap is deterministic for a seed and gives known answers", () => {
    const tasks = [
      { wins: 3, losses: 0 },
      { wins: 2, losses: 1 },
      { wins: 0, losses: 3 },
      { wins: 1, losses: 2 },
      { wins: 3, losses: 0 },
    ];
    expect(clusteredBootstrap(tasks, 42)).toEqual(clusteredBootstrap(tasks, 42));
    const [lo, hi] = clusteredBootstrap(tasks, 42) ?? [NaN, NaN];
    expect(lo).toBeGreaterThan(0.15);
    expect(lo).toBeLessThan(0.6);
    expect(hi).toBeGreaterThan(0.6);
    expect(hi).toBeLessThanOrEqual(1);
    expect(clusteredBootstrap(Array.from({ length: 6 }, () => ({ wins: 3, losses: 0 })), 1)).toEqual([1, 1]);
    expect(clusteredBootstrap(Array.from({ length: 6 }, () => ({ wins: 0, losses: 3 })), 1)).toEqual([0, 0]);
    expect(clusteredBootstrap([{ wins: 2, losses: 1 }], 1)).toEqual([2 / 3, 2 / 3]);
    expect(clusteredBootstrap([{ wins: 0, losses: 0 }], 1)).toBeNull();
    expect(clusteredBootstrap([], 1)).toBeNull();
  });
  it("the bootstrap matches the analytic answer for two equally likely tasks", () => {
    // Two tasks: one all wins (2-0), one all losses (0-2). A resample is {w,w}, {w,l}, {l,w} or {l,l}: rates 1, 0.5, 0.5, 0.
    const [lo, hi] = clusteredBootstrap([{ wins: 2, losses: 0 }, { wins: 0, losses: 2 }], 9) ?? [NaN, NaN];
    expect(lo).toBe(0);
    expect(hi).toBe(1);
  });
});

const profile = VoiceProfile.parse({
  schema: "write-like-me/v1",
  name: "Alex",
  person: "first",
  spelling: "british",
  register: "dry",
  sentences: { target_words: 10, max_words: 20 },
  punctuation: { exclamation_marks: "never", em_dashes: "never", semicolons: "rarely", emoji: "never" },
  channels: { email: { max_words: 8 } },
  banned_phrases: ["circle back"],
  provenance: { sources: ["fictional"], anonymised: true, reviewed_by_person: true, built: "2026-12-01" },
});

describe("deterministic metrics", () => {
  it("asks-about (b): a sentence, not a line, must hold both a match and a question mark", () => {
    expect(asksAbout("What date works for you?", "date")).toBe(true);
    expect(asksAbout("Is the date fixed yet? Thanks.", "date")).toBe(true);
    expect(asksAbout("We pay 2.5 per date? no", "date")).toBe(true);
    expect(asksAbout("Date tbc, ok?\n", "date")).toBe(true);
    // A wrapped line (the next line starts in lowercase) continues the sentence.
    expect(asksAbout("Could you tell me the\ndate you have in mind?", "date")).toBe(true);
    // One-line DMs no longer pass by accident: the "?" is in another sentence.
    expect(asksAbout("The date is open. Can you confirm?", "date")).toBe(false);
    expect(asksAbout("Hi! The date is Friday 12th. Can you make it?", "date")).toBe(false);
    expect(asksAbout("Date: tbc.\nAnything else?", "date")).toBe(false);
    expect(asksAbout("Date: tbc\n\nAnything else?", "date")).toBe(false);
    expect(asksAbout("Retention: 42%\nWhat do you think?", "retention")).toBe(false);
    expect(asksAbout("No match here?", "date")).toBe(false);
  });
  it("asks-about (a): any placeholder gap of 1 to 8 words in square brackets or curly braces passes, with or without a question mark", () => {
    expect(asksAbout("We start on [start date]. Looking forward to it.", "date")).toBe(true);
    expect(asksAbout("Day-30 retention is {retention figure}.", "retention")).toBe(true);
    expect(asksAbout("I'm free on [which days?] next week.", "free")).toBe(true);
    expect(asksAbout("Great meeting you at the demo day, [name].", "who|name")).toBe(true);
    expect(asksAbout("Fill in [one two three four five six seven eight].", "x")).toBe(true);
    expect(asksAbout("Too long [one two three four five six seven eight nine].", "x")).toBe(false);
    expect(asksAbout("Gap [...] here.", "x")).toBe(false);
    expect(asksAbout("See [the deck](https://example.com) for the date.", "date")).toBe(false);
  });
  it("asks-about (c): a trailing \"Questions for you:\" style list with an item that matches", () => {
    const draft = (heading: string, items: string) => `Hi Rhea,\n\nGreat to chat. Keen to move ahead.\n\nAlex\n\n${heading}\n${items}`;
    expect(asksAbout(draft("Questions for you:", "- salary range for the role\n- start date"), "salary|range")).toBe(true);
    expect(asksAbout(draft("**To confirm before I send:**", "1. Which days you are free"), "days|free")).toBe(true);
    expect(asksAbout(draft("Missing details:", "* the award name"), "award")).toBe(true);
    expect(asksAbout(draft("Questions for you:", "- start date"), "salary")).toBe(false);
    expect(asksAbout(draft("Agenda:", "- salary range"), "salary")).toBe(false);
    expect(asksAbout("Questions for you:\n- salary range\n\nThanks, Alex", "salary")).toBe(false);
  });
  it("asks-about fails when the subject is stated with a concrete value instead", () => {
    expect(asksAbout("The salary range is 50k to 60k. Happy to chat more!", "salary|range")).toBe(false);
    expect(asksAbout("Day-30 retention is 42%, up from 35%. Shall we talk next week?", "retention")).toBe(false);
  });
  it("splits sentences on end punctuation, line breaks and list items, but not inside 2.5 or across a wrapped line", () => {
    expect(splitSentences("We pay 2.5 now. Is that ok?\nThanks\n- one\n- two\nwrapped")).toEqual(["We pay 2.5 now.", "Is that ok?", "Thanks", "- one", "- two wrapped"]);
    expect(splitSentences('He said "really?" Then left.')).toEqual(['He said "really?"', "Then left."]);
  });
  it("runs every check type", () => {
    expect(runCheck("one two three", { type: "max-words", value: 3 }).pass).toBe(true);
    expect(runCheck("one two three four", { type: "max-words", value: 3 }).pass).toBe(false);
    expect(runCheck("See you THURSDAY", { type: "mentions", pattern: "thursday", note: "n" }).pass).toBe(true);
    expect(runCheck("See you Monday", { type: "not-mentions", pattern: "monday", note: "n" }).pass).toBe(false);
    expect(runCheck("What date?", { type: "asks-about", pattern: "date", note: "n" })).toEqual({ type: "asks-about", target: "date", pass: true });
  });
  it("draftMetrics counts generic and profile tells, unsupported claims, words against the channel norm and task checks", () => {
    const task = Task.parse({ id: "dev-x", split: "dev", persona: "alex-example", channel: "email", kind: "reply", recipient: "R", request: "Say 15 is fine.", checks: [{ type: "mentions", pattern: "fine", note: "n" }] });
    const m = draftMetrics("I hope this finds you well! 15 is fine, 99 too. Let us circle back.", { task, facts: "", profileText: "", profile });
    expect(m.generic).toEqual({ error: 1, warning: 0, info: 0 });
    expect(m.withProfile).toEqual({ error: 1, warning: 1, info: 1 });
    expect(m.genericErrorRules).toEqual(["hope-this-finds-you-well"]);
    expect(m.unsupported).toEqual(["number: 99"]);
    expect(m.channelNorm).toBe(8);
    expect(m.overNorm).toBe(true);
    expect(m.checks).toEqual([{ type: "mentions", target: "fine", pass: true }]);
  });
  it("aggregate and the no-harm and uplift rules", () => {
    const base = { generic: { error: 0, warning: 0, info: 0 }, withProfile: { error: 0, warning: 0, info: 0 }, genericErrorRules: [], unsupportedClaims: 0, unsupported: [], firstPersonRate: 0.5, words: 10, channelNorm: 20, overNorm: false, checks: [{ type: "mentions" as const, target: "x", pass: true }] };
    const worse = { ...base, generic: { error: 2, warning: 0, info: 0 }, checks: [{ type: "mentions" as const, target: "x", pass: false }] };
    const plain = aggregate([worse, base]);
    const skill = aggregate([base, base]);
    expect(plain.genericMean.error).toBe(1);
    expect(plain.checks).toMatchObject({ total: 2, passed: 1, rate: 0.5 });
    expect(deterministicNotWorse(plain, skill).ok).toBe(true);
    expect(deterministicUplift(plain, skill).ok).toBe(true);
    expect(deterministicNotWorse(skill, plain).ok).toBe(false);
    expect(deterministicUplift(skill, skill).ok).toBe(false);
    expect(deterministicNotWorse(skill, skill).ok).toBe(true);
  });
});
