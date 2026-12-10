// The "agent" behind markscheme.yml. markscheme passes each case input in MARKSCHEME_INPUT (and on stdin). This script
// dispatches the input to the repository's own checks and prints evidence lines, then the verdict. It calls no model.
// Exit 0 means it produced an answer (which may say FAIL); exit 3 means it could not run at all.
//
// The verdict is the LAST line, in a form only this script prints: "RESULT: PASS <case-hash>" or "RESULT: FAIL <case-hash>",
// where case-hash is the first 8 hex digits of the sha256 of the case input. Every other line is sanitised (control,
// invisible and line characters escaped, any "RESULT:" made inert), so text from a task, a profile, a fixture or a run
// file can never look like a verdict. markscheme.yml asserts that exact last line and that "RESULT: FAIL" is absent.
//
// Inputs:
//   tasks dev | tasks test            every task file in evals/tasks/<split> validates (no files is a fail)
//   profiles                          every voice/*.md validates, and every persona has one
//   tells-fixtures human | ai         fixtures/tells/human/*.txt give no error finding; fixtures/tells/ai/*.txt give a finding
//   corpus-fp <error> <warning>       shares of evals/corpus/human texts with a generic error finding and with a generic
//                                     warning finding are at most the two thresholds
//   readme-numbers                    README.md's results tables hold the key numbers (style and ai won, lost, tied,
//                                     style interval, audited invented, gap and required-fact counts) of every run
//                                     file named in evals/claims.yml
//   runs-fresh                        every run file named in evals/claims.yml is fresh (with its faith audit, if any)
//   claims-gate                       every claim in evals/claims.yml holds
// With no claims, runs-fresh and claims-gate pass ("no claims yet") only while evals/.no-claims-yet exists.
import { readFileSync } from "node:fs";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { judgeClaims, judgeCorpusFalsePositives, judgeProfiles, judgeReadmeNumbers, judgeRunsFresh, judgeTasks, judgeTellFixtures, renderVerdict, sanitiseLine } from "../src/evals/suite.ts";

const root = process.env.WLM_ROOT ?? fileURLToPath(new URL("..", import.meta.url));

let cached: string | undefined;
function input(): string {
  cached ??= (process.env.MARKSCHEME_INPUT ?? readFileSync(0, "utf8")).trim();
  return cached;
}

function main(): string[] {
  const text = input();
  const [cmd, a, b, extra] = text.split(/\s+/);
  if (extra !== undefined || (b !== undefined && cmd !== "corpus-fp")) throw new Error(`unrecognised input "${text}"`);
  const share = (x: string | undefined) => x !== undefined && /^(0(\.\d+)?|1(\.0+)?)$/.test(x);
  if (cmd === "tasks" && (a === "dev" || a === "test")) return judgeTasks(root, a);
  if (cmd === "profiles" && a === undefined) return judgeProfiles(root);
  if (cmd === "tells-fixtures" && (a === "human" || a === "ai")) return judgeTellFixtures(root, a);
  if (cmd === "corpus-fp" && share(a) && share(b)) return judgeCorpusFalsePositives(root, Number(a), Number(b));
  if (cmd === "readme-numbers" && a === undefined) return judgeReadmeNumbers(root);
  if (cmd === "runs-fresh" && a === undefined) return judgeRunsFresh(root);
  if (cmd === "claims-gate" && a === undefined) return judgeClaims(root);
  throw new Error(`unrecognised input "${text}"`);
}

try {
  console.log(renderVerdict(main(), input()));
} catch (e) {
  console.log(`AGENT ERROR: ${sanitiseLine((e as Error).message)}`);
  process.exit(3);
}
