// Output formats for tell-check results: plain text for people and agents, JSON for tools, SARIF 2.1.0 for code
// scanning. Every string that came from a draft or a file name has its control and bidi characters stripped.
import type { CheckResult, Finding, Severity } from "../types.ts";
import { PROFILE_RULE_INFO, RULES } from "./rules.ts";
import { stripControl } from "./text.ts";

export interface FileResult {
  file: string;
  result: CheckResult;
}

const TOOL_NAME = "write-like-me";
const TOOL_VERSION = "1.0.0";

function clean(s: string): string {
  return stripControl(s).trim();
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function totals(results: FileResult[]): Record<Severity, number> {
  const t: Record<Severity, number> = { error: 0, warning: 0, info: 0 };
  for (const r of results) {
    t.error += r.result.counts.error;
    t.warning += r.result.counts.warning;
    t.info += r.result.counts.info;
  }
  return t;
}

/** One line per finding: file:line:col severity rule-id message "excerpt", then a summary line. */
export function formatText(results: FileResult[]): string {
  const lines: string[] = [];
  for (const { file, result } of results) {
    for (const f of result.findings) {
      const ex = clean(f.excerpt);
      lines.push(`${clean(file)}:${f.line}:${f.column} ${f.severity} ${f.ruleId} ${clean(f.message)}${ex ? ` "${ex}"` : ""}`);
    }
  }
  const t = totals(results);
  const problems = t.error + t.warning + t.info;
  const files = plural(results.length, "file");
  lines.push(
    problems === 0
      ? `No tells found in ${files}.`
      : `${plural(problems, "problem")} (${plural(t.error, "error")}, ${plural(t.warning, "warning")}, ${t.info} info) in ${files}.`,
  );
  return lines.join("\n") + "\n";
}

function findingJson(f: Finding): Record<string, unknown> {
  return {
    ruleId: f.ruleId,
    source: f.source,
    severity: f.severity,
    line: f.line,
    column: f.column,
    message: clean(f.message),
    excerpt: clean(f.excerpt),
    fix: clean(f.fix),
  };
}

/** Stable JSON: fixed key order, files in the order given, findings in position order. */
export function formatJson(results: FileResult[]): string {
  const out = {
    tool: TOOL_NAME,
    version: TOOL_VERSION,
    counts: totals(results),
    files: results.map(({ file, result }) => ({
      file: clean(file),
      counts: { error: result.counts.error, warning: result.counts.warning, info: result.counts.info },
      stats: {
        words: result.stats.words,
        sentences: result.stats.sentences,
        meanSentenceWords: result.stats.meanSentenceWords,
        longestSentenceWords: result.stats.longestSentenceWords,
        firstPersonRate: result.stats.firstPersonRate,
        firstPersonPluralRate: result.stats.firstPersonPluralRate,
        exclamations: result.stats.exclamations,
        emDashes: result.stats.emDashes,
      },
      findings: result.findings.map(findingJson),
    })),
  };
  return JSON.stringify(out, null, 2) + "\n";
}

const SARIF_LEVEL: Record<Severity, "error" | "warning" | "note"> = { error: "error", warning: "warning", info: "note" };

interface Descriptor {
  id: string;
  source: "generic" | "profile";
  severity: Severity;
  title: string;
  why: string;
  fix: string;
}

function descriptors(): Descriptor[] {
  return [
    ...RULES.map((r) => ({ id: r.id, source: r.source, severity: r.severity, title: r.title, why: r.why, fix: r.fix })),
    ...PROFILE_RULE_INFO.map((r) => ({ id: r.id, source: "profile" as const, severity: r.severity, title: r.title, why: r.why, fix: r.fix })),
  ];
}

function toUri(file: string): string {
  return encodeURI(clean(file).replace(/\\/g, "/"));
}

/** SARIF 2.1.0. */
export function formatSarif(results: FileResult[]): string {
  const rules = descriptors();
  const index = new Map(rules.map((r, i) => [r.id, i]));
  // A finding from a rule this module does not know (it should not happen) still gets a descriptor.
  for (const { result } of results) {
    for (const f of result.findings) {
      if (!index.has(f.ruleId)) {
        index.set(f.ruleId, rules.length);
        rules.push({ id: f.ruleId, source: f.source, severity: f.severity, title: f.ruleId, why: "", fix: f.fix });
      }
    }
  }
  const sarif = {
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs: [
      {
        tool: {
          driver: {
            name: TOOL_NAME,
            version: TOOL_VERSION,
            rules: rules.map((r) => ({
              id: r.id,
              name: r.id.replace(/(^|-)([a-z0-9])/g, (_m, _d: string, c: string) => c.toUpperCase()),
              shortDescription: { text: clean(r.title) },
              fullDescription: { text: clean(r.why || r.title) },
              help: { text: clean(r.fix ? `${r.why} Fix: ${r.fix}` : r.why || r.title) },
              defaultConfiguration: { level: SARIF_LEVEL[r.severity] },
              properties: { source: r.source },
            })),
          },
        },
        results: results.flatMap(({ file, result }) =>
          result.findings.map((f) => ({
            ruleId: f.ruleId,
            ruleIndex: index.get(f.ruleId) as number,
            level: SARIF_LEVEL[f.severity],
            message: { text: clean(f.message) || f.ruleId },
            locations: [
              {
                physicalLocation: {
                  artifactLocation: { uri: toUri(file) },
                  region: { startLine: f.line, startColumn: f.column, snippet: { text: clean(f.excerpt) } },
                },
              },
            ],
            properties: { source: f.source, fix: clean(f.fix) },
          })),
        ),
        columnKind: "utf16CodeUnits",
      },
    ],
  };
  return JSON.stringify(sarif, null, 2) + "\n";
}
