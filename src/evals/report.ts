// The readable report. Every judged number is recomputed from the stored verdicts; deterministic numbers are the
// stored ones (report --fresh recomputes and compares them). Strings from the run file are escaped before printing.
import { type LoadedAudit, auditedFaith } from "./audit.ts";
import type { ConditionAggregate } from "./metrics.ts";
import type { Baseline } from "./prompts.ts";
import { type Results, type RunFile, baselineOf, runBaseline } from "./runfile.ts";
import type { QuestionStats } from "./stats.ts";
import { fmt, oneLine } from "./util.ts";

export const MIN_TASKS = 5;

export function table(header: readonly string[], rows: ReadonlyArray<readonly string[]>): string {
  const widths = header.map((h, i) => Math.max(h.length, ...rows.map((r) => (r[i] ?? "").length)));
  const line = (cells: readonly string[]) => cells.map((c, i) => (i === 0 ? c.padEnd(widths[i] ?? 0) : c.padStart(widths[i] ?? 0))).join("  ").trimEnd();
  return [line(header), widths.map((w) => "-".repeat(w)).join("  "), ...rows.map(line)].join("\n");
}

const interval = (b: [number, number] | null) => (b === null ? "n/a" : `${fmt(b[0])} to ${fmt(b[1])}`);

function statsRow(label: string, s: QuestionStats): string[] {
  return [label, String(s.tasks), String(s.n), String(s.wins), String(s.losses), String(s.ties), fmt(s.winRate), fmt(s.tiesHalf), interval(s.bootstrap)];
}
const STATS_HEADER = ["", "tasks", "verdicts", "won", "lost", "tied", "win rate (ties excluded)", "ties as half", "95% interval (task bootstrap)"];

/**
 * How each task check type is named in the report. Counts are over drafts (tasks x runs), one per draft and check. A
 * task has at most one asks-about check (tasks.ts), so its count is the gap-task drafts, of gap tasks x runs.
 */
const CHECK_LABELS: Record<string, string> = {
  "asks-about": "gap-task drafts that asked or left a gap",
  "max-words": "max-words checks passed (per draft)",
  mentions: "mentions checks passed (per draft)",
  "not-mentions": "not-mentions checks passed (per draft)",
};

function deterministicTable(d: { plain?: ConditionAggregate; profile?: ConditionAggregate; skill: ConditionAggregate }, baseline: Baseline): string {
  const base = baselineOf(d, baseline);
  const row = (name: string, f: (a: ConditionAggregate) => string) => [name, f(base), f(d.skill)];
  const rate = (a: ConditionAggregate) => (a.checks.rate === null ? "n/a" : `${a.checks.passed} of ${a.checks.total} (${fmt(a.checks.rate, 2)})`);
  const rows = [
    row("drafts", (a) => String(a.drafts)),
    row("generic tells per draft: error", (a) => fmt(a.genericMean.error, 2)),
    row("generic tells per draft: warning", (a) => fmt(a.genericMean.warning, 2)),
    row("generic tells per draft: info", (a) => fmt(a.genericMean.info, 2)),
    row("tells with profile per draft: error", (a) => fmt(a.withProfileMean.error, 2)),
    row("tells with profile per draft: warning", (a) => fmt(a.withProfileMean.warning, 2)),
    row("tells with profile per draft: info", (a) => fmt(a.withProfileMean.info, 2)),
    row("drafts with a generic error tell", (a) => String(a.draftsWithGenericError)),
    row("unsupported claims per draft", (a) => fmt(a.unsupportedMean, 2)),
    row("first-person rate (mean per draft)", (a) => fmt(a.firstPersonRateMean, 2)),
    row("words per draft (mean)", (a) => fmt(a.wordsMean, 1)),
    row("drafts over the channel norm (of drafts with a norm)", (a) => `${a.overNorm} of ${a.normed}`),
    row("task checks passed (all checks of all drafts)", rate),
  ];
  const types = [...new Set([...Object.keys(base.checks.byType), ...Object.keys(d.skill.checks.byType)])].sort();
  for (const t of types) {
    const f = (a: ConditionAggregate) => {
      const x = a.checks.byType[t];
      return x ? `${x.passed} of ${x.total}` : "0 of 0";
    };
    rows.push(row(`  ${CHECK_LABELS[t] ?? t}`, f));
  }
  return table(["measure", baseline, "skill"], rows);
}

export interface ReportOptions {
  /** The faith audit overlay, when the run has one. */
  audit?: LoadedAudit | null;
  /** sha256 of the run file, printed so an audit can name it. */
  runSha256?: string;
}

export function renderReport(run: RunFile, results: Results, label: string, opts: ReportOptions = {}): string {
  const out: string[] = [];
  const m = run.meta;
  const baseline = runBaseline(run);
  const personaCounts = new Map<string, number>();
  for (const t of run.tasks) personaCounts.set(t.persona, (personaCounts.get(t.persona) ?? 0) + 1);
  out.push(`write-like-me evals: ${oneLine(label)}`);
  out.push(`Date ${m.date}, split ${m.split}, ${m.runs} run(s) per task, seed ${m.seed}.`);
  out.push(`Generator: ${oneLine(m.generatorModel)}. Judge: ${oneLine(m.judgeModel)}. Method: Claude Code subagents reading packet files.`);
  out.push(`Tasks: ${run.tasks.length} (${[...personaCounts].map(([p, n]) => `${p} ${n}`).join(", ")}).`);
  out.push(`Conditions: skill vs ${baseline}${m.baseline === undefined ? " (the run file names no baseline, which means plain)" : ""}.`);
  if (opts.runSha256) out.push(`Run file sha256: ${opts.runSha256}`);
  if (m.notes.trim() !== "") out.push(`Notes: ${oneLine(m.notes)}`);
  if (run.tasks.length < MIN_TASKS) out.push(`Too few tasks (${run.tasks.length}, fewer than ${MIN_TASKS}): the intervals are not meaningful and no claim can rest on this run.`);

  const j = results.judged;
  out.push("", `JUDGED: skill vs ${baseline}, the skill draft against the ${baseline} draft, blind, A/B order balanced`);
  out.push('A win for "style" means the judge picked the skill draft as the one this person wrote.');
  out.push(`A win for "ai" means the judge picked the ${baseline} draft as the one that reads more like AI.`);
  out.push("", table(["question", ...STATS_HEADER.slice(1)], [statsRow("style", j.style.overall), statsRow("ai", j.ai.overall)]));
  for (const [title, key] of [["By persona", "perPersona"], ["By channel", "perChannel"]] as const) {
    const rows: string[][] = [];
    for (const q of ["style", "ai"] as const) for (const [name, s] of Object.entries(j[q][key])) rows.push(statsRow(`${q}: ${name}`, s));
    out.push("", title, "", table(STATS_HEADER, rows));
  }
  const tasks = j.style.perTask.map((t) => t.task);
  const aiBy = new Map(j.ai.perTask.map((t) => [t.task, t]));
  out.push(
    "",
    "Per task (won-lost-tied over its runs)",
    "",
    table(
      ["task", "style", "ai"],
      tasks.map((id) => {
        const s = j.style.perTask.find((t) => t.task === id);
        const a = aiBy.get(id);
        return [id, s ? `${s.wins}-${s.losses}-${s.ties}` : "", a ? `${a.wins}-${a.losses}-${a.ties}` : ""];
      }),
    ),
  );

  const f = results.faith;
  const n = (c: { invented: number; drafts: number }) => `${c.invented} of ${c.drafts}`;
  out.push("", `FAITHFULNESS (skill vs ${baseline}): drafts the judge found stating something the sources do not support (each is a hard fail)`, "");
  const audit = opts.audit ?? null;
  const a = audit ? auditedFaith(results, baseline, new Map(run.tasks.map((t) => [t.id, t.persona])), audit.audit) : null;
  const faithRow = (name: string, x: { plain?: { invented: number; drafts: number }; profile?: { invented: number; drafts: number }; skill: { invented: number; drafts: number } }, ax?: { baseline: { invented: number; drafts: number }; skill: { invented: number; drafts: number } }) => [
    name,
    n(baselineOf(x, baseline)),
    n(x.skill),
    ...(ax ? [n(ax.baseline), n(ax.skill)] : []),
  ];
  const faithRows = [faithRow("all", f, a ? { baseline: a.baseline, skill: a.skill } : undefined)];
  for (const [p, x] of Object.entries(f.perPersona)) faithRows.push(faithRow(p, x, a?.perPersona[p]));
  const faithHeader = a ? ["", `${baseline} (judge)`, "skill (judge)", `${baseline} (audited)`, "skill (audited)"] : ["", baseline, "skill"];
  out.push(table(faithHeader, faithRows));
  for (const h of f.hardFails) out.push(`  ${h.task} run ${h.run} ${h.condition}: ${h.quotes.map((q) => `"${oneLine(q).slice(0, 120)}"`).join("; ")}`);
  if (audit && a) {
    out.push(
      "",
      `Faith audit ${oneLine(audit.path)}`,
      `Audit file sha256: ${audit.sha256}`,
      "Every hard fail is upheld or overturned. Missed: drafts the judge did not flag that the auditor found to invent a fact, among the",
      "unflagged drafts it sampled. Audited count = hard fails by the judge - overturned + missed.",
      "",
      table(
        ["condition", "drafts", "hard fails (judge)", "upheld", "overturned", "unflagged drafts sampled", "missed found", "audited count"],
        ([[baseline, a.conditions.baseline], ["skill", a.conditions.skill]] as const).map(([name, x]) => [name, String(x.drafts), String(x.judged), String(x.upheld), String(x.overturned), String(x.sampled), String(x.missed), String(x.invented)]),
      ),
    );
    for (const o of a.overturned) out.push(`  overturned: ${o.task} run ${o.run} ${o.condition}: ${oneLine(o.reason).slice(0, 200)}`);
    for (const m of a.missed) out.push(`  missed: ${m.task} run ${m.run} ${m.condition}: ${oneLine(m.reason).slice(0, 200)}`);
  }

  out.push("", `DETERMINISTIC (skill vs ${baseline}): computed from the stored drafts (tell checker, fact checker, task checks)`, "");
  out.push(deterministicTable(results.deterministic.overall, baseline));
  for (const [p, d] of Object.entries(results.deterministic.perPersona)) out.push("", `Deterministic, ${p}`, "", deterministicTable(d, baseline));

  const fl = run.flags;
  out.push("", "FLAGS");
  out.push(`Identical outputs across runs of one task and condition (not independent samples): ${fl.identicalOutputs.length}`);
  for (const x of fl.identicalOutputs) out.push(`  ${x.task} ${x.condition}: runs ${x.runs.join(", ")}`);
  out.push(`Outputs that could reveal their condition to a judge: ${fl.leaks.length}`);
  for (const x of fl.leaks) out.push(`  ${x.task} run ${x.run} ${x.condition}: mentions ${oneLine(x.match)}`);
  out.push(`Faith judge quotes not found in the draft: ${fl.quotesNotFound.length}`);
  for (const x of fl.quotesNotFound) out.push(`  ${x.task} run ${x.run} ${x.condition}: "${oneLine(x.quote).slice(0, 120)}"`);
  return `${out.join("\n")}\n`;
}
