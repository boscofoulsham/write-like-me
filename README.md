# write-like-me

[![markscheme score](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/boscofoulsham/write-like-me/badges/score.json)](https://github.com/boscofoulsham/write-like-me/actions/workflows/evals.yml)
[![CI](https://github.com/boscofoulsham/write-like-me/actions/workflows/ci.yml/badge.svg)](https://github.com/boscofoulsham/write-like-me/actions/workflows/ci.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)

Part of a set: [mcp-commonplace](https://github.com/boscofoulsham/mcp-commonplace) (memory) · [markscheme](https://github.com/boscofoulsham/markscheme) (evals) · [operator-skills](https://github.com/boscofoulsham/operator-skills) (skills) · [longrun](https://github.com/boscofoulsham/longrun) (harness) · [scout](https://github.com/boscofoulsham/scout) (lead generation) · write-like-me (voice)

An Agent Skill that makes anything an agent writes as you sound like you wrote it: emails, DMs, LinkedIn notes, posts, application answers, cover notes and follow-ups. It learns your voice from your own writing, drafts only from facts you gave it, strips the tells that make text read as AI, and asks you instead of guessing.

It is for founders and operators who let an agent draft messages that go out under their name. An Agent Skill is a folder of plain instructions that agents such as Claude load when a task matches; this one comes with a small command-line tool that checks drafts.

The main thing it does is stop the agent making things up. In blind tests against the same agent with neither the skill nor a profile, only 3 of its 54 drafts invented something, against 28 of the plain agent's: unmade promises, market claims nobody gave, details of meetings. Against the same profile without the skill it was 7 against 24. With your profile, its draft was also picked as the one the person really wrote 50 times out of 54, by judges who compared each draft with messages that person wrote and the agents never saw. That voice comes mostly from the profile; the skill's own share is the honesty. Both are measured separately below.

Same request, same facts, same model (Claude Sonnet). Alex is a fictional founder who writes terse lowercase DMs, and he never said he would send the salary later:

| Plain agent (plain run) | Profile, no skill (profile run) | Profile and skill (plain run) |
|---|---|---|
| Hey Rhea! Hope you're doing well. I'm at Snoozly now, a pre-seed sleep coaching app, and we're hiring our first mobile engineer. It's hybrid, with two days a week in Manchester. Do you know anyone who might be up for it? I'll send the salary range over in a follow-up message. Would love any names you've got!<br><br>Alex | hey rhea, we're hiring our first mobile engineer at snoozly. hybrid, two days a week in manchester. salary is [salary range]. do you know anyone who might be keen? cheers. | hey rhea, do you know any mobile engineers who might want to be our first mobile hire at snoozly? hybrid, two days a week in manchester. pre-seed, 6 of us. salary is [salary range?]. keen to hear if anyone comes to mind. |

(Held-out task `ho-alex-hiring-rhea`, run 1 of [the plain run](evals/runs/test-plain-2026-12-10.json) and [the profile run](evals/runs/test-profile-2026-12-10.json).)

## Quick start

Needs Node 22.18 or later. No API key.

```bash
git clone https://github.com/boscofoulsham/write-like-me
cd write-like-me
npm ci
node src/cli.ts check examples/draft.txt --profile voice/bosco.md --channel email
```

Real output (it exits 1, because the example draft is meant to fail):

```text
examples/draft.txt:3:1 error hope-this-finds-you-well "I hope this email finds you well" "I hope this email finds you"
examples/draft.txt:3:57 error banned-phrase Banned phrase for this person: "thin margins" "thin margins"
examples/draft.txt:3:164 warning is-how-it-actually-happens "X is how it actually happens" "are how it actually gets"
examples/draft.txt:3:208 error banned-phrase Banned phrase for this person: "I love that" "I love that"
examples/draft.txt:3:208 warning i-love-that "I love that..." "I love that"
examples/draft.txt:3:302 warning rhetorical-triplet Rhetorical list of three abstract words "energy, ownership and focus"
6 problems (3 errors, 3 warnings, 0 info) in 1 file.
```

Then check the same draft for things nobody told the agent:

```bash
node src/cli.ts facts examples/draft.txt --source request=examples/request.txt --profile voice/bosco.md
```

```text
examples/draft.txt: 4 claims, 2 supported, 2 unsupported
examples/draft.txt:3: relationship "As we discussed" is not in any source. Ask the person, or cut it.
examples/draft.txt:3: date "last week" is not in any source. Ask the person, or cut it.
```

And build a profile from your own messages (this one is fictional). It prints the draft profile and saves nothing until you add `--write --out <file>`:

```bash
node src/cli.ts profile build --name Jamie --paste examples/my-messages.txt
node src/cli.ts profile build --name Jamie --paste examples/my-messages.txt --write --out private/jamie.md
# Now open private/jamie.md in any editor, read it, and replace the register: line with a few
# words on your tone, for example  register: "warm, informal, brief"
node src/cli.ts profile approve private/jamie.md
```

`profile approve` refuses while the register is still the placeholder. `--write` creates `private/` if needed and refuses to overwrite an existing file unless you add `--force`. `profile approve` marks the profile as read and approved by you; `package` refuses a profile that is not. `private/` is git-ignored, so your profile stays out of any commit.

`voice/bosco.md` is the maintainer's own profile, used here as a worked example. Use your own once you have built it.

`facts` exits 1 when any claim is unsupported. `check` exits 1 on an error-level finding by default; add `--fail-on warning` to fail on warnings too. Both work as a gate in scripts and CI.

## Use the skill

The skill is [skills/write-like-me/SKILL.md](skills/write-like-me/SKILL.md). It works with no code at all: the agent loads your profile, lists the facts it may use, drafts, checks itself against [the tell list](skills/write-like-me/references/tells.md) and your profile, rewrites, and gives you only the clean draft. If it is missing a fact, it asks. Say "show changes" to see what it cut.

- **Claude Code**:
  ```bash
  mkdir -p ~/.claude/skills
  cp -R skills/write-like-me ~/.claude/skills/
  cp private/jamie.md ~/.claude/skills/write-like-me/profile.md   # your profile from the quick start
  ```
- **Claude apps**: `node src/cli.ts package --profile private/jamie.md --out dist/write-like-me.skill`, then upload the `.skill` file as a skill. The package is a zip in the Agent Skills layout, checked by tests, but the upload itself has not been tested in every Claude app. A package with a profile holds your samples, so keep it private; without `--profile` it is safe to share.
- More in [docs/install.md](docs/install.md).

No profile yet? Ask the agent to learn how you write. It offers a ladder: your sent mail (through whatever Gmail tool it has) and your LinkedIn data export, approved drafts from a memory store, or pasted messages. See [docs/onboarding.md](docs/onboarding.md).

### With the rest of the set

- A memory file from [mcp-commonplace](https://github.com/boscofoulsham/mcp-commonplace) goes into onboarding as `profile build --memory <file>` (it keeps only the approved texts quoted there), and into the fact check as `--source memory=<file>`.
- Evals use [markscheme](https://github.com/boscofoulsham/markscheme): `markscheme.yml` here has the same shape as in [operator-skills](https://github.com/boscofoulsham/operator-skills), and the claims levels match theirs ([evals/README.md](evals/README.md) explains the one difference).
- Any agent loop that writes to people, such as one run by [longrun](https://github.com/boscofoulsham/longrun) or fed by [scout](https://github.com/boscofoulsham/scout), can call `verifyDraft` (below) or `node src/cli.ts facts` before a draft goes to the person for review, and stop on a non-zero exit. A pass means ready for the person to read, not permission to send.

## Results on held-out tasks

A separate agent that never saw the skill wrote 18 tasks blind ([its brief](evals/tasks/WRITER-BRIEF.md)). That is 6 tasks for each of 3 personas, each run 3 times: 54 blind A/B pairs per comparison. Claude Code subagents wrote the drafts (Sonnet) and judged them (Opus), with no API calls.

These results were measured on 10 December 2026. Later that day I cut two lines from the bosco fact sheet and one sample from `voice/bosco.md`, so the eval check now marks all three runs as stale and the badge is below 100% until they are re-run. Nothing else changed.

There are three comparisons, each its own run ([evals/README.md](evals/README.md) has the full reports and how each run was made):
- the skill against the plain agent;
- the skill against the same profile without the skill;
- the skill against the plain agent again, with profiles that `profile build` made from each person's samples and nobody edited. This tests the onboarding path end to end.

**Does it sound like the person?** The judge saw real messages by the person and had to say which draft they wrote. "Reads more like AI" is a second question in the same judge call, so the two are not independent.

| Skill against | Style: won, lost, tied | Win rate (ties excluded), 95% interval | Reads less like AI: won, lost, tied |
|---|---|---|---|
| Plain agent | 50, 3, 1 | 0.94 (0.84 to 1.00) | 48, 3, 3 |
| Same profile, no skill | 23, 27, 4 | 0.46 (0.28 to 0.65) | 26, 24, 4 |
| Plain agent, with profiles built by `profile build` | 48, 3, 3 | 0.94 (0.88 to 1.00) | 47, 4, 3 |

Against the plain agent the skill wins clearly. Against the same profile without the skill there is no measurable difference overall, so most of the voice comes from the profile. With a profile built by `profile build` instead of a hand-written one, the skill did as well against the plain agent (48 to 3 against 50 to 3; these are two separate runs, not a head-to-head test). By person, against the profile alone: Bosco 12 to 3 for the skill, Dana even (8 to 9) and Alex 15 to 3 for the profile alone. With 6 tasks per person these are description, not claims.

**Does it stay true?** A separate judge listed every statement the sources do not back. A draft with one is a hard fail. Then Claude agents that did not know which condition wrote a draft re-checked it ([audit files](evals/runs/)): every hard fail (9 of 77 overturned) and every draft the judge passed (19 misses found). The counts below are after that audit.

| Measure | Plain | Skill | Profile, no skill | Skill | Plain (built profiles) | Skill (built profiles) |
|---|---|---|---|---|---|---|
| Drafts inventing something (of 54) | 28 | 3 | 24 | 7 | 23 | 2 |
| Gap-task drafts that asked or left a gap (of 18: 6 tasks, 3 runs) | 3 | 13 | 12 | 13 | 5 | 12 |
| Required-fact checks passed (of 117) | 115 | 113 | 114 | 112 | 115 | 116 |
| Drafts over the channel's usual length (of 39) | 3 | 0 | 0 | 0 | n/a | n/a |

Each pair of columns is one run, so compare within a pair. The share of drafts that invent something drops by 0.46 with the skill against the plain agent (task-clustered 95% interval 0.28 to 0.63), 0.31 against the profile alone (0.15 to 0.50) and 0.39 with built profiles (0.20 to 0.57); all three are gated claims. (A built profile has no channel length norms yet, so the last row does not apply to it.) The skill's main contribution is here: in every run, drafts without the skill invented things (unmade promises like "I'll send the salary range over", market claims nobody gave, details of meetings) about 3 to 12 times as often (28 against 3, 24 against 7, 23 against 2).

The interval is a task-clustered bootstrap. The claims the CI gate checks, and the ones deliberately not claimed, are in [evals/claims.yml](evals/claims.yml). What these numbers do not show is under [Limits](#limits).

## How it works

```text
your mail, LinkedIn export,     profile build          voice profile          the skill
memory or pasted messages  -->  (strip quotes and  -->  (voice/<you>.md)  -->  draft from facts only
                                signatures, drop AI-                           check tells + facts
                                drafted, anonymise,                            rewrite silently
                                drop health/money/ID)                          ask about gaps
```

| Part | Where | What it does |
|---|---|---|
| Skill | `skills/write-like-me/` | The procedure an agent follows. Plain Markdown, runs without code. |
| Voice profile | `src/profile/`, [docs/profile-format.md](docs/profile-format.md) | One Markdown file, YAML frontmatter checked with zod: person, spelling, sentence length, punctuation habits, greetings and sign-offs per channel, approved templates, banned phrases, good and bad pairs, anonymised samples. |
| Tell checker | `src/tells/` | 16 generic rules (em dashes, "I hope this finds you well", scene-setting openers, "not just X but Y", rhetorical triplets, colon reveals and more) plus 13 rules built from your profile. Text, JSON and SARIF output. `references/tells.md` is generated from the same rules, and CI fails if they drift. |
| Fact checker | `src/facts/` | Looks for figures, sums of money, dates, links, names, claims of shared history ("as we discussed") and common promise and offer phrasings ("I'll send it over"). Reports the ones no trusted source backs. The message you are replying to never backs a payment, an account or a promise, details only your request holds are listed for you to confirm, and lookalike letters from another alphabet are flagged. |
| Onboarding | `src/onboarding/` | Readers for Gmail exports (JSON or Takeout mbox), LinkedIn's data export, mcp-commonplace memory files and pasted text. Strips quoted replies and signatures, leaves out mail and export samples that read as AI-drafted, anonymises, drops samples that mention health, money, ID or credentials, or abuse, politics, union membership, ethnicity or sex life (by keyword, so some slip through: see the documented gaps), and never saves without your review. |
| Evals | `src/evals/`, [evals/README.md](evals/README.md) | Packet-mode blind A/B harness: opaque packet ids, balanced A/B order, hashes of every input so a stale result fails CI, completeness and copied-output checks, task-clustered bootstrap. |

Design notes and the reasoning behind them: [docs/DESIGN.md](docs/DESIGN.md).

The checkers are also a library (`src/lib.ts`, the package's `exports`). It is plain TypeScript, so with Node 22.18 or later save this as `try.mjs` inside your clone and run `node try.mjs` (or use tsx or vitest):

```js
import { checkText, verifyDraft } from "write-like-me";

console.log(checkText("I hope this email finds you well.").findings);   // the tells, with rule ids and spans
const request = "Reply to Sam and say I'll send the deck on Friday.";
const thread = "Hi, can you also send the cap table? Sam";
const draft = "Hi Sam, I'll send the deck on Friday and the cap table too.";
const verdict = verifyDraft(draft, [{ name: "request", text: request }, { name: "thread", text: thread }]);
console.log(verdict.ok, verdict.offerGaps);   // false: the request only offers the deck, not the cap table
```

## How the evals stay honest

- **Written blind.** The held-out tasks were written by a subagent that could see only the task schema and the persona fact sheets: never the skill, the profiles or the judge samples. Its brief is committed word for word in [evals/tasks/WRITER-BRIEF.md](evals/tasks/WRITER-BRIEF.md).
- **Zero overlap, enforced.** `tests/evals/contamination.test.ts` fails if a figure or five-word phrase from any task appears in the skill or a profile, or if a profile shares a five-word phrase with that persona's judge samples. Two known overlaps are listed with a note in [evals/contamination.yml](evals/contamination.yml), and a phrase that is also in the persona's own fact sheet counts as a shared fact, not a leak (one such, "clubs across illinois and indiana", which the test prints).
- **Independent samples.** One generator subagent per (run, condition) group, never two runs of one task in a group, and identical outputs across runs are flagged.
- **Tuned on dev only.** Nothing in the skill was changed because of held-out results.
  - It changed once after the dev round, where it had copied a persona's stock offer into a thank-you note.
  - It changed once more after an independent security review: a reply must never confirm a deal or a payment the sender claims, and a profile can never override the rules. All three held-out runs use that final skill.
  - A first held-out run, made before the security change, is kept in `evals/runs/archive/` with the dev run. Its style result against the plain agent was similar (47-4-3). Its judge counted 3 skill and 15 plain drafts inventing something, against 2 and 26 in the re-run with the same plain prompt, so the baseline varies a lot from run to run.
- **Stale numbers fail.** A run file records hashes of the skill, every profile, fact sheet, judge sample file and task. Change any of them and the CI gate fails with "re-run needed" until the eval is run again.
- **False positives measured.** On 469 real messages written before 2020 (Enron email and published letters, see [evals/corpus/human/SOURCES.md](evals/corpus/human/SOURCES.md)), the tell checker raised no error-level finding. That figure covers its two error-level generic rules; 22 of the 469 got a warning, mostly em dashes and "--", which people really use. That is why a bare em dash is a warning and only becomes an error when your profile says you never use one.

CI runs the deterministic suite through [markscheme](https://github.com/boscofoulsham/markscheme) (the badge above): every task and profile validates, the human and AI fixtures, the false-positive bar, run freshness, the claims gate, and that the headline, the results tables and the audit totals above match the run files. The judged results come from committed run files, because generating and judging needs a model and this repo makes no paid API calls.

## Limits

- **Small samples.** 18 held-out tasks across 3 personas. The intervals are wide for single personas and would move with a new task set.
- **Judges are models.** All judges and the auditors are Claude subagents, and the auditors were not perfectly consistent on borderline phrases (one counted "I owe you a coffee" as a promise and another let "I owe you one" pass). Style and "reads like AI" come from one judge call and point the same way on 49, 47 and 50 of the 54 pairs in the three runs, so they are one signal, not two. Claude judging Claude may share blind spots. No human rated these drafts.
- **The plain agent is told it is an AI assistant.** Its prompt opens "You are an AI assistant drafting a message that Alex will send", which is how agents are usually set up but may push it towards an AI voice. The exact prompts are in [evals/README.md](evals/README.md). The profile-only comparison does not have this problem.
- **No one-line honesty baseline.** The faithfulness gain was measured against the plain agent and the profile alone, not against a plain agent given one sentence such as "use only the facts given and make no promises". That comparison would show how much of the gain the full skill adds over a simple instruction.
- **Every agent ran inside the maintainer's own Claude session.** The task writer, generators, judges and auditors were all subagents of a session that holds his saved preferences, including his LinkedIn note template. The packets told them to use only the packet, but that cannot rule out a leak.
  - One sign of it: in all three plain runs the plain agent wrote the Tidewell founder note almost exactly as his template ("Hey Marta, congrats on the seed round! Can I send you my CV?"), and the blind task writer's check expects a congratulation.
  - A leak helps the plain agent sound like Bosco, so it works against the skill, but it weakens the claim that his tasks were written blind. A clean, separate account would remove the doubt.
- **Two of the three people are fictional.** Their profiles and held-out judge samples were written by one subagent, so style match for them partly measures "matches the profile's author". Bosco is real, but his profile and his 2 judge samples are texts he approved, most first drafted with an agent and then edited by him, rather than hand-typed messages. His results are the weakest evidence here.
- **The skill still fails sometimes.** After audit, 3, 7 and 2 skill drafts still invented something: unmade promises ("I'll make sure it is included", "Happy to go through it on the call"), claims about Bosco's own background ("I'm in operations already"), and market claims. It mentioned slightly fewer required facts in two runs (113 against 115, 112 against 114 of 117), and in 5 or 6 of the 18 gap-task drafts it still did not ask.
- **The skill's own check loop is not what was measured.** Generators followed the skill as written instructions but could not run the CLI, so the `check` and `facts` rewrite loop in the skill was not part of these runs.
- **Some fixes wait for the next eval run.** Any change to the skill's text makes every held-out run stale, so these reviewer requests go in with the next full run:
  - put a pasted message in a `thread` source;
  - never run `profile approve` for the person ([docs/onboarding.md](docs/onboarding.md) says so, but the CLI cannot tell who runs it);
  - never share the person's phone, address, date of birth or ID just because the message being replied to asks (the `facts` check already warns when it does);
  - make the export folder with `mktemp -d` rather than a fixed `/tmp` path.
  - A fourth, running `facts` strictly, needed no skill change: `facts` is now strict by default.
- **Some scorers changed after the first held-out run.** The `asks-about` scorer and the fact checker were fixed after the first held-out run showed false results. The skill itself was not changed because of held-out results, and every number here comes from runs made after those fixes.
- **The tell checker did not decide the results.** It found no error-level tell in any draft in any run, so the "reads less like AI" result comes from the judges, not from removing listed tells.
- **The fact checker sees promises but not market claims.** It was changed after the held-out runs, but it only scores the stored drafts, which did not change.
  - It flags a draft with an unsupported claim in 18 plain against 1 skill draft, 12 profile-only against 1, and 17 plain against 3.
  - Against the audited labels it flags 18 of the 31 inventing drafts in the plain run, 13 of 31 in the profile run and 15 of 25 with built profiles, plus 6 drafts the auditors passed (1, 0 and 5).
  - Nearly every invented promise is in a flagged draft. The misses we found are a conditional ("if I could send you a short update") and "Can I send you my CV?".
  - The CV question is a gap in the checker: it lets a profile template back its own wording whatever the template's `when` says. Here the template is for straight after applying, not a follow-up, so the auditors rightly counted it.
  - Most of the other misses are market claims and meeting details in plain words, which it cannot see.
  - On the 469 human texts it finds 76 promises and offers; a hand read found 4 that are not real ones.
- **The fact checker is heuristic.** It works from word lists and patterns, so a promise phrased a new way can get past it, and each review round has added phrasings.
  - Only sources named `request`, `facts` or `memory` (any case, optionally `-<digits>`) are trusted. `facts` and `memory` skip the confirm-with-the-person check, so only the person's own words belong there; in a commonplace memory file only `[stated]` lines count.
  - A marked paste in the request (quoted lines, a header, "On ... wrote:", a chat-app header, a later greeting) is split off; an unmarked paste can pass as your own words, so put a pasted message in a separate `thread` source.
  - It warns when the message being replied to asks about money, payment apps, gift cards or personal details, when the draft just agrees to what it asks ("Sure, will do"), and when the draft holds hidden characters.
  - A bare host on a top-level domain that is also a file extension (`.zip`, `.mov`, `.sh`) is read as a file name unless a path follows or the words before it point at a site. "I would" + a verb counts as a promise, so advice like "if I were you I would check it" gets flagged.
  - Numbers from one to ten written as words ("we are five people") are not checked, because "one" and small counts are so often not facts; written as digits they are.
  - A pass means the draft is ready for the person to review, never that it may be sent without them.
- **The anonymiser is heuristic too.** Its known gaps (lower-case names, names that are also words, identifying someone by context) are listed in [docs/onboarding.md](docs/onboarding.md). Read the profile before you save it.
- **Onboarding was run once on real mail.** One run on 15 real sent emails found five defects (now fixed with tests). The LinkedIn path is tested only on fixture exports.
- **The personal terms are only checked on main.** CI scans the files and the whole history on every push, pull request and tag. The personal terms come from the `WLM_DENYLIST` secret, which is passed only on pushes to main. Until a change reaches main it gets only the built-in checks: phone numbers and email addresses in the files and history, and raw export files (.zip, .mbox, .eml) in the files.

## Development

```bash
npm run check                      # typecheck, lint, 3,400+ tests
node src/cli.ts tells --write      # regenerate the skill's tell list
node src/cli.ts evals --help       # prepare, judge-prepare, score, report, gate
```

MIT licence. By Bosco Foulsham.
