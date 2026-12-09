// Renders the rule list as Markdown for skills/write-like-me/references/tells.md, so an agent with no code can
// check its own drafts against the same rules the CLI runs.
import { PROFILE_RULE_INFO, RULES } from "./rules.ts";

/** Dash characters are written out by name: the repo never stores a literal em dash or spaced en dash. */
function safe(s: string): string {
  return s
    .replace(/\u2014/g, "[em dash]")
    .replace(/ \u2013 /g, " [en dash] ")
    .replace(/[\r\n]+/g, " ")
    .trim();
}

/** The rule list as Markdown, written to skills/write-like-me/references/tells.md by `write-like-me tells --write`. */
export function renderTellsMarkdown(): string {
  const out: string[] = [];
  out.push("# Tells");
  out.push("");
  out.push("<!-- Generated from src/tells/rules.ts by `write-like-me tells --write`. Do not edit by hand. -->");
  out.push("");
  out.push(
    "Check every draft against this list before it goes out. Fix every error and every warning, then check again. " +
      "Info items are worth a look but never block. If you can run code, `write-like-me check` runs the same rules.",
  );
  out.push("");
  out.push("- **error**: reads as AI to most people. Always fix.");
  out.push("- **warning**: probably a tell, or a break from the person's profile. Fix unless the person really writes this way.");
  out.push("- **info**: worth a look.");
  out.push("");
  out.push("## Generic tells");
  out.push("");
  for (const r of RULES) {
    out.push(`### ${r.id} (${r.severity})`);
    out.push("");
    out.push(`${safe(r.title)}${r.channels ? ` Only in: ${r.channels.join(", ")}.` : ""}`);
    out.push("");
    out.push(`- Tell: "${safe(r.example)}"`);
    if (r.watchFor) out.push(`- Watch for: ${r.watchFor.map((w) => `"${safe(w)}"`).join(", ")}`);
    out.push(`- Why: ${safe(r.why)}`);
    out.push(`- Fix: ${safe(r.fix)}`);
    out.push("");
  }
  out.push("## Profile rules");
  out.push("");
  out.push(
    "These come from the person's voice profile, so they only apply when there is one. Each is switched on by the " +
      "profile field shown. When the profile sets `punctuation.em_dashes`, the generic em-dash rule is replaced: " +
      "`never` makes every em dash an error (em-dash-never), and `allowed` means the person really uses them.",
  );
  out.push("");
  for (const r of PROFILE_RULE_INFO) {
    out.push(`### ${r.id} (${r.severity})`);
    out.push("");
    out.push(`${safe(r.title)}. Field: \`${r.field}\`.`);
    out.push("");
    out.push(`- Tell: "${safe(r.example)}"`);
    out.push(`- Why: ${safe(r.why)}`);
    out.push(`- Fix: ${safe(r.fix)}`);
    out.push("");
  }
  return out.join("\n").replace(/\n+$/, "") + "\n";
}
