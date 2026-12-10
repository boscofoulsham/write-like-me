// A small deterministic stand-in for src/facts/check.ts: every number in the draft is a claim, supported when a source has it.
import type { Claim, FactCheckResult, FactSource } from "../../../src/types.ts";

export function checkFacts(draft: string, sources: FactSource[]): FactCheckResult {
  const claims: Claim[] = [...draft.matchAll(/\d[\d,.]*/g)].map((m) => ({ kind: "number", text: m[0], index: m.index ?? 0, line: 1 }));
  const supported = [];
  const unsupported = [];
  for (const c of claims) {
    const src = sources.find((s) => s.text.includes(c.text));
    if (src) supported.push({ claim: c, source: src.name });
    else unsupported.push(c);
  }
  return { claims, supported, unsupported, threadOnly: supported.filter((s) => s.source === "thread") };
}
