// Decision logic for the deterministic markscheme CI suite (evals/markscheme-agent.ts does the printing). Every function
// returns evidence lines whose last line is "RESULT: PASS (why)" or "RESULT: FAIL (why)". A check that cannot run fails.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { parseProfile } from "../profile/load.ts";
import { checkText } from "../tells/check.ts";
import { computeResults } from "./analyse.ts";
import { auditedFaith, readAudit } from "./audit.ts";
import { RunCache, evaluateClaim, readClaims, runPath } from "./claims.ts";
import { type RunFile, readRunFile, runBaseline } from "./runfile.ts";
import { PERSONAS } from "./task-schema.ts";
import { validateTasksDir } from "./tasks.ts";
import { fmt, oneLine } from "./util.ts";

export const result = (pass: boolean, why: string) => `RESULT: ${pass ? "PASS" : "FAIL"} (${why})`;

/** Every task file in evals/tasks/<split> validates against the task schema. No task files is a fail. */
export function judgeTasks(root: string, split: "dev" | "test"): string[] {
  const dir = join(root, "evals", "tasks", split);
  const { tasks, problems } = validateTasksDir(dir, split);
  const lines = [`${tasks.length} valid task(s) in evals/tasks/${split}`, ...problems.map((p) => `problem: ${oneLine(p)}`)];
  if (tasks.length === 0 && problems.length === 0) return [...lines, result(false, `no task files in evals/tasks/${split}`)];
  return [...lines, result(problems.length === 0, problems.length === 0 ? "every task file validates" : `${problems.length} problem(s)`)];
}

/** Every voice/*.md parses as a profile, and every persona has one. */
export function judgeProfiles(root: string): string[] {
  const dir = join(root, "voice");
  const files = existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith(".md")).sort() : [];
  const lines: string[] = [];
  let bad = 0;
  for (const p of PERSONAS) {
    if (!files.includes(`${p}.md`)) {
      lines.push(`voice/${p}.md: missing`);
      bad++;
    }
  }
  for (const f of files) {
    try {
      const { profile } = parseProfile(readFileSync(join(dir, f), "utf8"), `voice/${f}`);
      lines.push(`voice/${f}: valid (${oneLine(profile.name)})`);
    } catch (e) {
      bad++;
      const issues = (e as { issues?: string[] }).issues ?? [];
      lines.push(`voice/${f}: INVALID: ${oneLine((e as Error).message)}`, ...issues.slice(0, 10).map((i) => `  ${oneLine(i)}`));
    }
  }
  return [...lines, result(bad === 0 && files.length > 0, bad === 0 ? `${files.length} profile(s) valid` : `${bad} problem(s)`)];
}

/**
 * fixtures/tells/human/*.txt must give zero error-level findings. fixtures/tells/ai/*.txt must each give at least one
 * finding at warning or error level (an info finding alone is not a detection).
 */
export function judgeTellFixtures(root: string, kind: "human" | "ai"): string[] {
  const dir = join(root, "fixtures", "tells", kind);
  const files = existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith(".txt")).sort() : [];
  if (files.length === 0) return [result(false, `no fixtures in fixtures/tells/${kind}`)];
  const lines: string[] = [];
  let bad = 0;
  for (const f of files) {
    const r = checkText(readFileSync(join(dir, f), "utf8"), {});
    const rules = [...new Set(r.findings.filter((x) => (kind === "human" ? x.severity === "error" : x.severity !== "info")).map((x) => x.ruleId))].sort();
    const ok = kind === "human" ? r.counts.error === 0 : r.counts.error + r.counts.warning > 0;
    if (!ok) bad++;
    lines.push(`${f}: error ${r.counts.error}, warning ${r.counts.warning}, info ${r.counts.info}${rules.length ? ` [${rules.map(oneLine).join(", ")}]` : ""} ${ok ? "ok" : "FAILED"}`);
  }
  const want = kind === "human" ? "zero error findings" : "at least one warning or error finding";
  return [...lines, result(bad === 0, bad === 0 ? `all ${files.length} ${kind} fixture(s) give ${want}` : `${bad} of ${files.length} fixture(s) do not give ${want}`)];
}

const CorpusLine = z.object({ id: z.string().min(1), source: z.string().min(1), text: z.string().min(1) });

/**
 * Share of real human texts (evals/corpus/human/*.jsonl) flagged by the generic tell rules, at two levels: texts with at
 * least one error finding (at most errorThreshold) and texts with at least one warning finding (at most
 * warningThreshold). Prints the share per rule for both levels.
 */
export function judgeCorpusFalsePositives(root: string, errorThreshold: number, warningThreshold: number): string[] {
  const dir = join(root, "evals", "corpus", "human");
  const files = existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith(".jsonl")).sort() : [];
  const lines: string[] = [];
  let n = 0;
  let bad = 0;
  const levels = [
    { severity: "error" as const, threshold: errorThreshold, flagged: 0, perRule: new Map<string, number>() },
    { severity: "warning" as const, threshold: warningThreshold, flagged: 0, perRule: new Map<string, number>() },
  ];
  const ids = new Set<string>();
  for (const f of files) {
    readFileSync(join(dir, f), "utf8")
      .split(/\r?\n/)
      .forEach((raw, i) => {
        if (raw.trim() === "") return;
        let v: unknown;
        try {
          v = JSON.parse(raw);
        } catch {
          bad++;
          lines.push(`${f}:${i + 1}: not valid JSON`);
          return;
        }
        const r = CorpusLine.safeParse(v);
        if (!r.success) {
          bad++;
          lines.push(`${f}:${i + 1}: needs id, source and text`);
          return;
        }
        if (ids.has(r.data.id)) {
          bad++;
          lines.push(`${f}:${i + 1}: duplicate id ${oneLine(r.data.id).slice(0, 40)}`);
          return;
        }
        ids.add(r.data.id);
        n++;
        const generic = checkText(r.data.text, {}).findings.filter((x) => x.source === "generic");
        for (const level of levels) {
          const hits = generic.filter((x) => x.severity === level.severity);
          if (hits.length > 0) level.flagged++;
          for (const rule of new Set(hits.map((x) => x.ruleId))) level.perRule.set(rule, (level.perRule.get(rule) ?? 0) + 1);
        }
      });
  }
  if (n === 0) return [...lines, result(false, "no corpus texts in evals/corpus/human/*.jsonl yet")];
  const verdicts: string[] = [];
  let pass = bad === 0;
  for (const level of levels) {
    const rate = level.flagged / n;
    const ok = rate <= level.threshold;
    if (!ok) pass = false;
    lines.push(`${n} human text(s), ${level.flagged} with at least one generic ${level.severity} finding: rate ${fmt(rate)} (threshold ${level.threshold})`);
    for (const [rule, c] of [...level.perRule].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) lines.push(`  ${level.severity} ${oneLine(rule)}: ${c} (${fmt(c / n)})`);
    verdicts.push(`${level.severity} rate ${fmt(rate)} ${ok ? "<=" : ">"} ${level.threshold}`);
  }
  return [...lines, result(pass, bad > 0 ? `${bad} invalid corpus line(s)` : `false-positive ${verdicts.join(", ")}`)];
}

/**
 * The README's key numbers match the run files. For every run file named in evals/claims.yml it recomputes, from the
 * stored verdicts and drafts, and requires in README.md table rows (lines starting with "|"):
 * - one row holding the style triple, then the style win rate with its interval ("0.94 (0.84 to 1.00)"), then the ai
 *   triple, each triple written "<won>, <lost>, <tied>";
 * - a "Drafts inventing" row holding "| <baseline> | <skill> |" with the audited counts (the judge's counts when the run
 *   has no audit file);
 * - a "Gap-task drafts" row holding "| <baseline> | <skill> |" (asks-about checks passed);
 * - a "Required facts" row holding "| <baseline> | <skill> |" (mentions checks passed).
 */
export function judgeReadmeNumbers(root: string, claimsPath = join(root, "evals", "claims.yml")): string[] {
  const readmePath = join(root, "README.md");
  if (!existsSync(readmePath)) return [result(false, "README.md not found")];
  const rows = readFileSync(readmePath, "utf8")
    .split(/\r?\n/)
    .filter((l) => l.trimStart().startsWith("|"));
  const runs: Array<{ path: string; run: RunFile }> = [];
  const lines: string[] = [];
  for (const path of [...new Set(readClaims(claimsPath).map((c) => c.run))].sort()) {
    try {
      runs.push({ path, run: readRunFile(runPath(root, path)) });
    } catch (e) {
      return [...lines, result(false, `${oneLine(path)}: ${oneLine((e as Error).message)}`)];
    }
  }
  if (runs.length === 0) return [result(false, "evals/claims.yml names no run files")];
  const two = (x: number) => x.toFixed(2);
  let bad = 0;
  for (const { path, run } of runs) {
    const baseline = runBaseline(run);
    const results = computeResults(run);
    const j = results.judged;
    const triple = (q: "style" | "ai") => `${j[q].overall.wins}, ${j[q].overall.losses}, ${j[q].overall.ties}`;
    const style = triple("style");
    const ai = triple("ai");
    const { winRate, bootstrap } = j.style.overall;
    const rate = winRate === null || bootstrap === null ? "n/a" : `${two(winRate)} (${two(bootstrap[0])} to ${two(bootstrap[1])})`;
    const inOrder = (r: string, parts: readonly string[]) => {
      let at = 0;
      for (const p of parts) {
        const i = r.indexOf(p, at);
        if (i < 0) return false;
        at = i + p.length;
      }
      return true;
    };
    const audit = readAudit(runPath(root, path));
    const faith = audit
      ? auditedFaith(results, baseline, new Map(run.tasks.map((t) => [t.id, t.persona])), audit.audit).conditions
      : { baseline: { invented: results.faith[baseline]?.invented ?? 0 }, skill: { invented: results.faith.skill.invented } };
    const det = results.deterministic.overall;
    const checks = (c: "baseline" | "skill", type: "asks-about" | "mentions") => (c === "skill" ? det.skill : det[baseline])?.checks.byType[type]?.passed ?? 0;
    const pairRow = (label: string, b: number, sk: number) => rows.some((r) => r.trimStart().startsWith(`| ${label}`) && r.includes(`| ${b} | ${sk} |`));
    const want: Array<[string, boolean]> = [
      [`style "${style}", rate "${rate}", ai "${ai}" in one row`, rows.some((r) => inOrder(r, [style, rate, ai]))],
      [`invented ${faith.baseline.invented} vs ${faith.skill.invented}${audit ? " (audited)" : ""}`, pairRow("Drafts inventing", faith.baseline.invented, faith.skill.invented)],
      [`gap-task drafts ${checks("baseline", "asks-about")} vs ${checks("skill", "asks-about")}`, pairRow("Gap-task drafts", checks("baseline", "asks-about"), checks("skill", "asks-about"))],
      [`required facts ${checks("baseline", "mentions")} vs ${checks("skill", "mentions")}`, pairRow("Required facts", checks("baseline", "mentions"), checks("skill", "mentions"))],
    ];
    const missing = want.filter(([, ok]) => !ok).map(([what]) => what);
    if (missing.length > 0) bad++;
    lines.push(`${oneLine(path)} (skill vs ${baseline}): ${missing.length === 0 ? "every number is in the README tables" : `NOT in the README tables: ${missing.join("; ")}`}`);
  }
  return [...lines, result(bad === 0, bad === 0 ? `README matches ${runs.length} run file(s)` : `${bad} run file(s) do not match the README`)];
}

/** With no claims, the case passes only while the flag file exists (the lead deletes it once real claims are added). */
function noClaims(flag: string): string[] {
  return existsSync(flag)
    ? ["evals/claims.yml lists no claims and evals/.no-claims-yet exists", result(true, "no claims yet")]
    : [result(false, "evals/claims.yml lists no claims and evals/.no-claims-yet is gone: add claims")];
}

/** Every run file named in evals/claims.yml is fresh (hashes, coverage, completeness, recomputed numbers). */
export function judgeRunsFresh(root: string, claimsPath = join(root, "evals", "claims.yml"), flag = join(root, "evals", ".no-claims-yet")): string[] {
  const claims = readClaims(claimsPath);
  if (claims.length === 0) return noClaims(flag);
  const cache = new RunCache(root);
  const lines: string[] = [];
  let stale = 0;
  for (const run of [...new Set(claims.map((c) => c.run))].sort()) {
    const { problems } = cache.get(run);
    if (!existsSync(runPath(root, run))) lines.push(`${oneLine(run)}: NO RUN FILE`);
    lines.push(`${oneLine(run)}: ${problems.length === 0 ? "fresh" : `STALE (${problems.length} problem(s)): re-run needed`}`, ...problems.slice(0, 10).map((p) => `  ${oneLine(p)}`));
    if (problems.length > 0) stale++;
  }
  return [...lines, result(stale === 0, stale === 0 ? "every claimed run file is fresh" : `${stale} run file(s) not fresh: re-run needed`)];
}

/** Every claim in evals/claims.yml holds. */
export function judgeClaims(root: string, claimsPath = join(root, "evals", "claims.yml"), flag = join(root, "evals", ".no-claims-yet")): string[] {
  const claims = readClaims(claimsPath);
  if (claims.length === 0) return noClaims(flag);
  const cache = new RunCache(root);
  const lines: string[] = [];
  let failed = 0;
  for (const c of claims) {
    const r = evaluateClaim(c, cache);
    lines.push(...r.lines.slice(0, 12).map((l) => `  ${oneLine(l)}`), `claim ${c.id}: ${r.pass ? "holds" : "FAILS"}: ${oneLine(r.reason)}`);
    if (!r.pass) failed++;
  }
  return [...lines, result(failed === 0, failed === 0 ? `all ${claims.length} claim(s) hold` : `${failed} of ${claims.length} claim(s) fail`)];
}

/** Makes an untrusted line safe to print: escapes control and invisible characters, and defuses any verdict marker. */
export function sanitiseLine(text: string): string {
  return oneLine(text).replace(/result\s*:/gi, "result(colon)");
}

/** The first 8 hex digits of the sha256 of the trimmed case input: ties a verdict line to its own case. */
export function caseHash(input: string): string {
  return createHash("sha256").update(input.trim()).digest("hex").slice(0, 8);
}

/**
 * Turns a judge's lines (the last is its own "RESULT: PASS|FAIL (why)") into the printed answer. Every evidence line is
 * sanitised, so only the final line, which this function writes, can carry the marker.
 */
export function renderVerdict(lines: readonly string[], input: string): string {
  const last = lines.at(-1) ?? "";
  const pass = /^RESULT: PASS\b/.test(last);
  const why = last.replace(/^RESULT: (PASS|FAIL)\s*/, "");
  return [...lines.slice(0, -1).map(sanitiseLine), `verdict: ${pass ? "pass" : "fail"} ${sanitiseLine(why)}`, `RESULT: ${pass ? "PASS" : "FAIL"} ${caseHash(input)}`].join("\n");
}
