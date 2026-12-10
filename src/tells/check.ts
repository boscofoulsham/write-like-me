// Runs the generic rules and the profile's rules over a draft and returns sorted findings, stats and counts.
import type { CheckResult, Finding, Rule, RuleContext, Severity } from "../types.ts";
import { RULES, profileRules } from "./rules.ts";
import { draftStats } from "./stats.ts";
import { MAX_HITS_PER_RULE, excerpt, lineCol, lineStartsOf, stripControl } from "./text.ts";

const SEVERITY_ORDER: Record<Severity, number> = { error: 0, warning: 1, info: 2 };

function applies(rule: Rule, ctx: RuleContext): boolean {
  return !rule.channels || !ctx.channel || rule.channels.includes(ctx.channel);
}

/** The rules that run for this context: every generic rule, plus the profile's rules when there is a profile. */
export function activeRules(ctx: RuleContext = {}): Rule[] {
  const rules: Rule[] = [...RULES, ...(ctx.profile ? profileRules(ctx.profile) : [])];
  return rules.filter((r) => applies(r, ctx));
}

/** Run every generic rule and every rule derived from ctx.profile over text. */
export function checkText(text: string, ctx: RuleContext = {}): CheckResult {
  const lineStarts = lineStartsOf(text);
  const found: { finding: Finding; index: number }[] = [];
  const seen = new Set<string>();
  for (const rule of activeRules(ctx)) {
    // One finding per place: a hit inside an earlier hit of the same rule (ever-evolving inside "navigate the
    // ever-evolving landscape") is dropped.
    const hits = [...rule.check(text, ctx)].sort((a, b) => a.index - b.index || b.length - a.length);
    let coveredTo = -1;
    let kept = 0;
    for (const hit of hits) {
      if (kept >= MAX_HITS_PER_RULE) break;
      const index = Math.max(0, Math.min(hit.index, text.length));
      const key = `${rule.id}\u0000${index}`;
      if (seen.has(key) || (index < coveredTo && hit.length > 0)) continue;
      seen.add(key);
      coveredTo = Math.max(coveredTo, index + Math.max(0, hit.length));
      kept++;
      const { line, column } = lineCol(lineStarts, index);
      found.push({
        index,
        finding: {
          ruleId: rule.id,
          source: rule.source,
          severity: rule.severity,
          message: stripControl(hit.message ?? rule.title).trim(),
          line,
          column,
          excerpt: excerpt(text.slice(index, index + Math.min(Math.max(0, hit.length), 400))),
          fix: stripControl(rule.fix).trim(),
        },
      });
    }
  }
  found.sort(
    (a, b) =>
      a.index - b.index ||
      SEVERITY_ORDER[a.finding.severity] - SEVERITY_ORDER[b.finding.severity] ||
      (a.finding.ruleId < b.finding.ruleId ? -1 : a.finding.ruleId > b.finding.ruleId ? 1 : 0),
  );
  const findings = found.map((f) => f.finding);
  const counts: Record<Severity, number> = { error: 0, warning: 0, info: 0 };
  for (const f of findings) counts[f.severity]++;
  return { findings, stats: draftStats(text), counts };
}
