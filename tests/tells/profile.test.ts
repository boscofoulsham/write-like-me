import { describe, expect, it } from "vitest";
import { PROFILE_RULE_INFO, RULES, profileRules } from "../../src/tells/rules.ts";
import { styleStats } from "../../src/profile/stats.ts";
import { countWords } from "../../src/text/sentences.ts";
import { FOR_AMERICAN, FOR_BRITISH, SPELLING_PAIRS } from "../../src/text/spelling.ts";
import { checkText } from "../../src/tells/check.ts";
import { EM, EN, ctxWith, findingsFor, fires, makeProfile } from "./helpers.ts";

describe("profileRules", () => {
  it("only switches on the rules the profile asks for", () => {
    const quiet = makeProfile({ punctuation: { exclamation_marks: "often", em_dashes: "allowed", semicolons: "often", emoji: "often" } });
    const got = profileRules(quiet).map((r) => r.id);
    expect(got).not.toContain("em-dash-never");
    expect(got).not.toContain("exclamation-never");
    expect(got).not.toContain("semicolon-never");
    expect(got).not.toContain("emoji-never");
    expect(got).not.toContain("banned-phrase");
    expect(got).not.toContain("lowercase-channel");
    expect(got).toContain("spelling");
    expect(got).toContain("sentence-too-long");
  });

  it("returns profile-sourced rules that all have catalogue entries", () => {
    const all = makeProfile({
      punctuation: { exclamation_marks: "never", em_dashes: "never", semicolons: "never", emoji: "never" },
      banned_phrases: ["x y"],
      lowercase_channels: ["dm"],
    });
    const rules = profileRules(all);
    const infoIds = PROFILE_RULE_INFO.map((r) => r.id);
    for (const r of rules) {
      expect(r.source).toBe("profile");
      expect(infoIds).toContain(r.id);
    }
    expect(rules.map((r) => r.id).sort()).toEqual([...infoIds].sort());
  });
});

describe("banned-phrase", () => {
  const ctx = ctxWith({ banned_phrases: ["just a quick one", "sorry to nag", "Synergy"] });
  it("flags whole phrases in any case as errors", () => {
    const f = findingsFor("banned-phrase", "JUST A QUICK ONE: are you free?", ctx);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ severity: "error", source: "profile", line: 1, column: 1 });
    expect(f[0]?.message).toContain("just a quick one");
    expect(fires("banned-phrase", "real synergy", ctx)).toBe(true);
  });
  it("does not match inside other words", () => {
    expect(fires("banned-phrase", "synergystic nonsense", ctx)).toBe(false);
    expect(fires("banned-phrase", "Is it just a quick oneliner?", ctx)).toBe(false);
  });
  it("treats regex characters in a phrase literally", () => {
    const c = ctxWith({ banned_phrases: ["a.b (c)", "100%"] });
    expect(fires("banned-phrase", "see a.b (c) now", c)).toBe(true);
    expect(fires("banned-phrase", "see axb c now", c)).toBe(false);
    expect(fires("banned-phrase", "give 100% today", c)).toBe(true);
  });
});

describe("em-dash-never", () => {
  it("makes every em dash and spaced en dash an error, replacing the generic warning", () => {
    const ctx = ctxWith();
    const r = checkText(`Yes ${EM} and yes ${EN} again -- fine.`, ctx);
    const dash = r.findings.filter((f) => f.ruleId === "em-dash-never");
    expect(dash).toHaveLength(3);
    expect(dash.every((f) => f.severity === "error" && f.source === "profile")).toBe(true);
    expect(r.findings.some((f) => f.ruleId === "em-dash")).toBe(false);
  });
  it("is off, and so is the generic rule, when the profile allows em dashes", () => {
    const ctx = ctxWith({ punctuation: { exclamation_marks: "sometimes", em_dashes: "allowed", semicolons: "rarely", emoji: "rarely" } });
    const r = checkText(`Yes ${EM} and yes.`, ctx);
    expect(r.findings.filter((f) => f.ruleId.startsWith("em-dash"))).toEqual([]);
  });
});

describe("punctuation never", () => {
  const ctx = ctxWith({ punctuation: { exclamation_marks: "never", em_dashes: "allowed", semicolons: "never", emoji: "never" } });
  it("flags each run of exclamation marks", () => {
    const f = findingsFor("exclamation-never", "Great! Thanks!! Bye.", ctx);
    expect(f.map((x) => x.column)).toEqual([6, 14]);
    expect(f[0]?.severity).toBe("warning");
    expect(fires("exclamation-overload", "Great! Thanks!! Bye!", { ...ctx, channel: "email" })).toBe(false);
  });
  it("flags semicolons but not winks or links", () => {
    expect(findingsFor("semicolon-never", "It went well; we start Monday.", ctx)).toHaveLength(1);
    expect(fires("semicolon-never", "See you soon ;) and ;-)", ctx)).toBe(false);
    expect(fires("semicolon-never", "https://x.io/a;b=1 is the link", ctx)).toBe(false);
  });
  it("flags emoji, one finding per cluster, but not (c) or TM signs", () => {
    expect(findingsFor("emoji-never", "See you \u{1F44B}\u{1F3FD} and \u{1F468}\u200d\u{1F469}\u200d\u{1F467} \u{1F1EC}\u{1F1E7}", ctx)).toHaveLength(3);
    expect(fires("emoji-never", "Acme\u00ae and Foo\u2122 \u00a9 2026", ctx)).toBe(false);
    expect(fires("emoji-never", "Thanks :)", ctx)).toBe(false);
  });
  it("is quiet when the profile allows them", () => {
    const loose = ctxWith({ punctuation: { exclamation_marks: "often", em_dashes: "allowed", semicolons: "often", emoji: "often" } });
    expect(checkText("Yes! It's fine; \u{1F44B}", loose).findings.filter((f) => f.source === "profile")).toEqual([]);
  });
});

describe("spelling", () => {
  it("flags American spellings for a British writer", () => {
    const f = findingsFor("spelling", "My favorite color is gray and I organized the center.", ctxWith());
    expect(f.map((x) => x.excerpt)).toEqual(["favorite", "color", "gray", "organized", "center"]);
    expect(f[0]?.message).toContain("favourite");
  });
  it("flags British spellings for an American writer", () => {
    const f = findingsFor("spelling", "My favourite colour. We analysed the programme while travelling.", ctxWith({ spelling: "american" }));
    expect(f.map((x) => x.excerpt)).toEqual(["favourite", "colour", "analysed", "programme", "travelling"]);
  });
  it("leaves words that are right in both varieties alone", () => {
    expect(fires("spelling", "I wrote a program, got my driving license, practice daily and check the meter.", ctxWith())).toBe(false);
    expect(fires("spelling", "The analyses were good.", ctxWith({ spelling: "american" }))).toBe(false);
  });
  it("skips capitalised proper nouns mid-sentence but not sentence starts", () => {
    expect(fires("spelling", "We went to the World Trade Center.", ctxWith())).toBe(false);
    expect(fires("spelling", "Color me impressed.", ctxWith())).toBe(true);
  });
  it("handles possessives and ignores links", () => {
    expect(findingsFor("spelling", "The color's fine.", ctxWith())[0]?.excerpt).toBe("color");
    expect(fires("spelling", "See https://example.com/color", ctxWith())).toBe(false);
  });
  it("has around 80 or more pairs and no word in both maps as a wrong spelling of itself", () => {
    expect(SPELLING_PAIRS.length).toBeGreaterThanOrEqual(80);
    for (const [american, british] of FOR_BRITISH) expect(american).not.toBe(british);
    for (const [british] of FOR_AMERICAN) expect(FOR_BRITISH.has(british)).toBe(false);
  });
});

describe("sentence-too-long", () => {
  it("flags sentences over max_words", () => {
    const ctx = ctxWith({ sentences: { target_words: 5, max_words: 8 } });
    const f = findingsFor("sentence-too-long", "Short one. This sentence has quite a few more words than eight in it.", ctx);
    expect(f).toHaveLength(1);
    expect(f[0]?.column).toBe(12);
    expect(f[0]?.message).toContain("12 words");
  });
  it("passes sentences at the limit", () => {
    const ctx = ctxWith({ sentences: { target_words: 5, max_words: 8 } });
    expect(fires("sentence-too-long", "One two three four five six seven eight.", ctx)).toBe(false);
  });
  it("says max_words is what the person usually writes, not their longest, and stays a warning", () => {
    // Built from samples, max_words is the 90th percentile, so the person's own longest sentence can be over it.
    const own = "I wanted to say thanks again for the call on Tuesday because it really helped me think it through.";
    const samples = [
      ...Array.from({ length: 10 }, (_, i) => `Thanks so much for the quick reply today ${i}.`),
      own,
    ].map((text, i) => ({ id: String(i), source: "paste" as const, channel: "email" as const, text }));
    const max = styleStats(samples).sentences.max_words;
    expect(max).toBeLessThan(19);
    const f = findingsFor("sentence-too-long", own, ctxWith({ sentences: { target_words: Math.min(8, max), max_words: max } }));
    expect(f).toHaveLength(1);
    expect(f[0]?.severity).toBe("warning");
    expect(f[0]?.message).toBe(`Sentence has 19 words, longer than this person usually writes (about ${max} words at most)`);
    expect(f[0]?.message).not.toContain("longest");
    const info = PROFILE_RULE_INFO.find((r) => r.id === "sentence-too-long");
    expect(info?.why).not.toMatch(/longest sentences are shorter/);
  });
  it("counts words exactly as the profile builder does", () => {
    // "e.g.", "3.5", "and/or" and a link are one word each to the profile builder, so they are one word here too.
    const sentence = "We sell e.g. 3.5 tonnes and/or more via https://example.com/a.b now.";
    expect(countWords(sentence)).toBe(10);
    const ctx = ctxWith({ sentences: { target_words: 5, max_words: 10 } });
    expect(fires("sentence-too-long", sentence, ctx)).toBe(false);
    expect(fires("sentence-too-long", sentence, ctxWith({ sentences: { target_words: 5, max_words: 9 } }))).toBe(true);
  });
});

describe("em-dash with a profile", () => {
  it("is silent when the profile allows em dashes, and its why text says so", () => {
    expect(fires("em-dash", `It works ${EM} mostly.`, ctxWith({ punctuation: { exclamation_marks: "often", em_dashes: "allowed", semicolons: "often", emoji: "often" } }))).toBe(false);
    expect(fires("em-dash", `It works ${EM} mostly.`)).toBe(true);
    const rule = RULES.find((r) => r.id === "em-dash");
    expect(rule?.why).toMatch(/profile/);
    expect(rule?.why).toMatch(/em-dash-never/);
  });
});

describe("we-for-i", () => {
  it("flags a draft that only says we and our", () => {
    const f = findingsFor("we-for-i", "We would love to join. Our experience fits well and we are keen.", ctxWith());
    expect(f).toHaveLength(1);
    expect(f[0]?.excerpt).toBe("We");
  });
  it("passes when I appears, or we appears once, or the person writes as we", () => {
    expect(fires("we-for-i", "We met last week and I enjoyed it. Our chat was fun.", ctxWith())).toBe(false);
    expect(fires("we-for-i", "Shall we get lunch?", ctxWith())).toBe(false);
    expect(fires("we-for-i", "We would love to join. Our experience fits.", ctxWith({ person: "first-plural" }))).toBe(false);
    expect(fires("we-for-i", "The US and the UK. The US again.", ctxWith())).toBe(false);
  });
});

describe("third-person-self", () => {
  it("flags the person's name used as a subject", () => {
    const f = findingsFor("third-person-self", "Hi Max,\nSam has three years of experience. Sam is keen.\nThanks,\nSam", ctxWith());
    expect(f).toHaveLength(2);
    expect(f[0]).toMatchObject({ severity: "error", line: 2, column: 1 });
  });
  it("does not flag the sign-off, a signature block, or other uses of the name", () => {
    expect(fires("third-person-self", "Thanks,\nSam", ctxWith())).toBe(false);
    expect(fires("third-person-self", "Thanks,\nSam\nSam is a founder at Acme", ctxWith())).toBe(false);
    expect(fires("third-person-self", "I'm Sam, I run Acme. Sam's brother says hi.", ctxWith())).toBe(false);
    expect(fires("third-person-self", "Samantha is great.", ctxWith())).toBe(false);
  });
});

describe("lowercase-channel", () => {
  const ctx = ctxWith({ lowercase_channels: ["dm"] }, "dm");
  it("flags capitalised sentence starts as info in a lower-case channel", () => {
    const f = findingsFor("lowercase-channel", "Sounds good. see you at 7. Cool", ctx);
    expect(f.map((x) => x.excerpt)).toEqual(["Sounds", "Cool"]);
    expect(f[0]?.severity).toBe("info");
  });
  it("leaves I, placeholders, acronyms and other channels alone", () => {
    expect(fires("lowercase-channel", "I think so. {first_name} said yes. OK then", ctx)).toBe(false);
    expect(fires("lowercase-channel", "Sounds good.", { ...ctx, channel: "email" })).toBe(false);
    expect(fires("lowercase-channel", "Sounds good.", { profile: ctx.profile })).toBe(false);
  });
});

describe("channel-too-long", () => {
  const ctx = ctxWith({ channels: { "linkedin-note": { max_words: 10, max_chars: 40 } } }, "linkedin-note");
  it("flags drafts over the word and character limits", () => {
    const f = findingsFor("channel-too-long", "one two three four five six seven eight nine ten eleven twelve", ctx);
    expect(f).toHaveLength(1);
    expect(f[0]?.message).toBe("Too long for linkedin-note: 12 words (limit 10), 62 characters (limit 40)");
    expect(f[0]?.column).toBe(41);
    expect(f[0]?.severity).toBe("warning");
  });
  it("counts characters as code points and ignores surrounding whitespace", () => {
    expect(fires("channel-too-long", `\n\n${"\u{1F600}".repeat(40)}\n\n`, ctx)).toBe(false);
    expect(fires("channel-too-long", "\u{1F600}".repeat(41), ctx)).toBe(true);
  });
  it("needs a channel with limits", () => {
    expect(fires("channel-too-long", "x ".repeat(50), { profile: ctx.profile })).toBe(false);
    expect(fires("channel-too-long", "x ".repeat(50), { ...ctx, channel: "email" })).toBe(false);
  });
});

describe("greeting and sign-off", () => {
  const ctx = ctxWith({ channels: { email: { greeting: "Hey {first_name},", sign_off: "Thanks so much,\nSam" } } }, "email");
  it("passes the usual greeting and sign-off, ignoring case and punctuation", () => {
    const r = checkText("Hey Max,\n\nAll good.\n\nthanks so much!\nSam", ctx);
    expect(r.findings.filter((f) => f.ruleId === "greeting" || f.ruleId === "sign-off")).toEqual([]);
  });
  it("notes a different greeting or sign-off as info", () => {
    const g = findingsFor("greeting", "Dear Max,\n\nAll good.\n\nThanks so much,\nSam", ctx);
    expect(g[0]).toMatchObject({ severity: "info", line: 1, column: 1 });
    const s = findingsFor("sign-off", "Hey Max,\n\nAll good.\n\nBest regards,\nSam\n", ctx);
    expect(s[0]).toMatchObject({ severity: "info", line: 6, excerpt: "Sam" });
  });
  it("is quiet for none, for a placeholder greeting, and without a channel", () => {
    const none = ctxWith({ channels: { email: { greeting: "none", sign_off: "none" } } }, "email");
    expect(checkText("Yo,\nhi\nCheers", none).findings.filter((f) => f.ruleId === "greeting" || f.ruleId === "sign-off")).toEqual([]);
    const ph = ctxWith({ channels: { email: { greeting: "{first_name}," } } }, "email");
    expect(fires("greeting", "Hi Max,\nhello", ph)).toBe(false);
    expect(fires("sign-off", "Hey Max,\nBest,\nSam", { profile: ctx.profile })).toBe(false);
    expect(fires("sign-off", "   ", ctx)).toBe(false);
  });
});

describe("profile and generic together", () => {
  it("runs both and labels the source", () => {
    const r = checkText("I hope this email finds you well. My favorite thing.", ctxWith());
    expect(r.findings.map((f) => `${f.source}:${f.ruleId}`)).toEqual(["generic:hope-this-finds-you-well", "profile:spelling"]);
    expect(r.counts).toEqual({ error: 1, warning: 1, info: 0 });
  });
});
