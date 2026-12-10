// A small deterministic stand-in for src/tells/check.ts (owned by another builder), for the harness tests.
import type { CheckResult, Finding, RuleContext, Severity } from "../../../src/types.ts";

export function checkText(text: string, ctx: RuleContext = {}): CheckResult {
  const findings: Finding[] = [];
  const add = (ruleId: string, source: "generic" | "profile", severity: Severity, re: RegExp) => {
    const m = re.exec(text);
    if (m) findings.push({ ruleId, source, severity, message: ruleId, line: 1, column: m.index + 1, excerpt: m[0].slice(0, 80), fix: "rewrite" });
  };
  add("hope-this-finds-you-well", "generic", "error", /hope this finds you well/i);
  add("delve", "generic", "warning", /\bdelve\b/i);
  add("not-only-but-also", "generic", "info", /not only/i);
  if (ctx.profile) {
    for (const p of ctx.profile.banned_phrases) add(`banned:${p}`, "profile", "warning", new RegExp(p, "i"));
    if (ctx.profile.punctuation.exclamation_marks === "never") add("exclamation", "profile", "info", /!/);
  }
  const sentences = text.split(/[.!?]+/).map((s) => s.trim()).filter(Boolean);
  const words = text.split(/\s+/).filter(Boolean).length;
  const firstPerson = sentences.filter((s) => /\b(i|i'm|me|my)\b/i.test(s)).length;
  const counts = { error: 0, warning: 0, info: 0 };
  for (const f of findings) counts[f.severity]++;
  return {
    findings,
    counts,
    stats: {
      words,
      sentences: sentences.length,
      meanSentenceWords: sentences.length ? words / sentences.length : 0,
      longestSentenceWords: 0,
      firstPersonRate: sentences.length ? firstPerson / sentences.length : 0,
      firstPersonPluralRate: 0,
      exclamations: (text.match(/!/g) ?? []).length,
      emDashes: 0,
    },
  };
}
