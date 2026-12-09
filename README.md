# write-like-me

[![markscheme score](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/boscofoulsham/write-like-me/badges/score.json)](https://github.com/boscofoulsham/write-like-me/actions/workflows/evals.yml)
[![CI](https://github.com/boscofoulsham/write-like-me/actions/workflows/ci.yml/badge.svg)](https://github.com/boscofoulsham/write-like-me/actions/workflows/ci.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)

Part of a set: [mcp-commonplace](https://github.com/boscofoulsham/mcp-commonplace) (memory) · [markscheme](https://github.com/boscofoulsham/markscheme) (evals) · [operator-skills](https://github.com/boscofoulsham/operator-skills) (skills) · [longrun](https://github.com/boscofoulsham/longrun) (harness) · [scout](https://github.com/boscofoulsham/scout) (lead generation) · write-like-me (voice)

An Agent Skill that makes anything an agent writes as you sound like you wrote it: emails, DMs, LinkedIn notes, posts, application answers, cover notes and follow-ups. It learns your voice from your own writing, drafts only from facts you gave it, strips the tells that make text read as AI, and asks you instead of guessing.

It is for founders and operators who let an agent draft messages that go out under their name. An Agent Skill is a folder of plain instructions that agents such as Claude load when a task matches; this one comes with a small command-line tool that checks drafts.

In blind tests against the same agent without it, judges who had real messages from each person picked the skill's draft as the one that person wrote 50 times out of 54. The skill's drafts invented a fact once in 54; the plain agent's did 23 times. The voice mostly comes from the profile and the honesty from the skill, and both are measured separately below.

Same request, same facts, same model (Claude Sonnet). Alex is a fictional founder who writes terse lowercase DMs, and he never said he would send the salary later:

| Plain agent | Profile, no skill | Profile and skill |
|---|---|---|
| Hey Rhea! Hope you're doing well. I'm at Snoozly now, a pre-seed sleep coaching app, and we're hiring our first mobile engineer. It's hybrid, with two days a week in Manchester. Do you know anyone who might be up for it? I'll send the salary range over in a follow-up message. Would love any names you've got!<br><br>Alex | hey rhea, we're hiring our first mobile engineer at snoozly. hybrid, two days a week in manchester. salary is [salary range]. do you know anyone who might be keen? cheers. | hey rhea, do you know any mobile engineers who might want to be our first mobile hire at snoozly? hybrid, two days a week in manchester. pre-seed, 6 of us. salary is [salary range?]. keen to hear if anyone comes to mind. |

(Held-out task `ho-alex-hiring-rhea`, run 1 of [the plain run](evals/runs/test-plain-2026-12-10.json) and [the profile run](evals/runs/test-profile-2026-12-10.json).)

## Results on held-out tasks

18 tasks written blind by a separate agent that never saw the skill ([its brief](evals/tasks/WRITER-BRIEF.md)), 3 personas, 3 runs each: 54 blind A/B pairs per comparison. Claude Code subagents wrote the drafts (Sonnet) and judged them (Opus), with no API calls. Full reports: `node src/cli.ts evals report --run evals/runs/test-plain-2026-12-10.json` and the same for `test-profile-2026-12-10.json`.

**Does it sound like the person?** The judge saw real messages by the person and had to say which draft they wrote. "Reads more like AI" is a second question in the same judge call, so the two are not independent.

| Skill against | Style: won, lost, tied | Win rate (ties excluded), 95% interval | Reads less like AI: won, lost, tied |
|---|---|---|---|
| Plain agent | 50, 3, 1 | 0.94 (0.84 to 1.00) | 48, 3, 3 |
| Same profile, no skill | 23, 27, 4 | 0.46 (0.28 to 0.65) | 26, 24, 4 |

Against the plain agent the skill wins clearly. Against the same profile without the skill there is no measurable difference overall, so most of the voice comes from the profile. By person: for Bosco the skill beat the profile alone 12 to 3, for Dana it was even (8 to 9) and for Alex the profile alone won 15 to 3.

**Does it stay true?** A separate judge listed every statement the sources do not back. A draft with one is a hard fail. Every hard fail was then re-checked by another agent that did not know which condition wrote it ([audit files](evals/runs/)), which overturned 8 of 52.

| Measure (of 54 drafts, or 18 gap tasks) | Plain | Skill | Profile, no skill | Skill |
|---|---|---|---|---|
| Drafts inventing a fact, after audit | 23 | 1 | 18 | 2 |
| Gap tasks where the draft asked or left a gap | 3 | 13 | 12 | 13 |
| Required facts mentioned (of 117) | 115 | 113 | 114 | 112 |
| Drafts over the channel's usual length (of 39) | 3 | 0 | 0 | 0 |

The first two columns are one run and the last two another, so compare within a pair. The skill's main contribution is here: with or without the profile, drafts without the skill invented things (unmade promises like "I'll send the salary range over", market claims nobody gave, details of meetings) roughly ten times as often.

The interval is a task-clustered bootstrap. The claims the CI gate checks, and the ones deliberately not claimed, are in [evals/claims.yml](evals/claims.yml). What these numbers do not show is under [Limits](#limits).

## Quick start

Needs Node 22.18 or later. No API key.

```bash
git clone https://github.com/boscofoulsham/write-like-me
cd write-like-me
npm ci
node src/cli.ts check examples/draft.txt --profile voice/bosco.md --channel email
```

Real output:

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
node src/cli.ts profile build --name Jamie --paste examples/my-messages.txt --write --out jamie.md
```

`voice/bosco.md` is the maintainer's own profile, used here as a worked example. Use your own once you have built it.

`facts` exits 1 when any claim is unsupported. `check` exits 1 on an error-level finding by default; add `--fail-on warning` to fail on warnings too. Both work as a gate in scripts and CI.

## Use the skill

The skill is [skills/write-like-me/SKILL.md](skills/write-like-me/SKILL.md). It works with no code at all: the agent loads your profile, lists the facts it may use, drafts, checks itself against [the tell list](skills/write-like-me/references/tells.md) and your profile, rewrites, and gives you only the clean draft. If it is missing a fact, it asks. Say "show changes" to see what it cut.

- **Claude Code**:
  ```bash
  mkdir -p ~/.claude/skills
  cp -R skills/write-like-me ~/.claude/skills/
  cp jamie.md ~/.claude/skills/write-like-me/profile.md   # your own profile
  ```
- **Claude apps**: `node src/cli.ts package --profile jamie.md --out dist/write-like-me.skill`, then upload the `.skill` file as a skill. A package with a profile holds your samples, so keep it private; without `--profile` it is safe to share.
- More in [docs/install.md](docs/install.md).

No profile yet? Ask the agent to learn how you write. It offers a ladder: your sent mail (through whatever Gmail tool it has) and your LinkedIn data export, approved drafts from a memory store, or pasted messages. See [docs/onboarding.md](docs/onboarding.md).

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
| Fact checker | `src/facts/` | Pulls out every figure, sum of money, percentage, date, link, name and claim of shared history ("as we discussed") and reports the ones no source backs. Your profile can back your name and your templates, never a claim about this message. |
| Onboarding | `src/onboarding/` | Readers for Gmail exports (JSON or Takeout mbox), LinkedIn's data export, mcp-commonplace memory files and pasted text. Strips quoted replies and signatures, leaves out samples that read as AI-drafted, anonymises, drops anything about health, money, ID or credentials, and never saves without your review. |
| Evals | `src/evals/`, [evals/README.md](evals/README.md) | Packet-mode blind A/B harness: opaque packet ids, balanced A/B order, hashes of every input so a stale result fails CI, completeness and copied-output checks, task-clustered bootstrap. |

Design notes and the reasoning behind them: [docs/DESIGN.md](docs/DESIGN.md).

## How the evals stay honest

- **Written blind.** The held-out tasks were written by a subagent that could see only the task schema and the persona fact sheets: never the skill, the profiles or the judge samples. Its brief is committed word for word in [evals/tasks/WRITER-BRIEF.md](evals/tasks/WRITER-BRIEF.md).
- **Zero overlap, enforced.** `tests/evals/contamination.test.ts` fails if a figure or five-word phrase from any task appears in the skill or a profile, or if a profile shares a five-word phrase with that persona's judge samples. The two known overlaps are listed with a note in [evals/contamination.yml](evals/contamination.yml).
- **Independent samples.** One generator subagent per (run, condition) group, never two runs of one task in a group, and identical outputs across runs are flagged.
- **Tuned on dev only.** The skill was changed once after the dev round (it had copied a persona's stock offer into a thank-you note). It changed once more after an independent security review (a reply must never confirm a deal or a payment the sender claims; a profile can never override the rules), and both held-out runs above use that final skill. A first held-out run, made before the security change, gave similar numbers against the plain agent (style 47-4-3, invented facts 3 against 15 by the judge) and is kept in `evals/runs/archive/`, with the dev run. Nothing in the skill was changed because of held-out results.
- **Stale numbers fail.** A run file records hashes of the skill, every profile, fact sheet, judge sample file and task. Change any of them and the CI gate fails with "re-run needed" until the eval is run again.
- **False positives measured.** On 469 real messages written before 2020 (Enron email and published letters, see [evals/corpus/human/SOURCES.md](evals/corpus/human/SOURCES.md)), the tell checker raised no error-level finding. That figure covers its two error-level generic rules; 22 of the 469 got a warning, mostly em dashes and "--", which people really use. That is why a bare em dash is a warning and only becomes an error when your profile says you never use one.

CI runs the deterministic suite through [markscheme](https://github.com/boscofoulsham/markscheme) (the badge above): every task and profile validates, the human and AI fixtures, the false-positive bar, run freshness and the claims gate. The judged results come from committed run files, because generating and judging needs a model and this repo makes no paid API calls.

## Limits

- **Small samples.** 18 held-out tasks across 3 personas. The intervals are wide for single personas and would move with a new task set.
- **Judges are models.** All judges and the auditor are Claude subagents. Style and "reads like AI" come from one judge call and point the same way on 49 of 54 pairs, so they are one signal, not two. Claude judging Claude may share blind spots. No human rated these drafts.
- **The plain agent is told it is an AI assistant.** Its prompt opens "You are an AI assistant drafting a message that Alex will send", which is how agents are usually set up but may push it towards an AI voice. The exact prompts are in [evals/README.md](evals/README.md). The profile-only comparison does not have this problem.
- **Two of the three people are fictional.** Their profiles and held-out judge samples were written by one subagent, so style match for them partly measures "matches the profile's author". Bosco is real, but his profile and his 2 judge samples are texts he approved, most first drafted with an agent and then edited by him, rather than hand-typed messages. His results are the weakest evidence here.
- **The skill still fails sometimes.** After audit, 1 and 2 skill drafts still invented something: an unmade promise, and claims about Bosco's own background ("I'm in operations already"). It mentioned slightly fewer required facts than the drafts without it (113 against 115, 112 against 114 of 117), and in 5 of the 18 gap tasks it still did not ask.
- **The deterministic checkers did not decide the results.** The tell checker found no error-level tell in any draft in either run, so the "reads less like AI" result comes from the judges, not from removing listed tells. The fact checker flagged 1 plain and 3 profile-only drafts, far fewer than the judge found: it matches surface forms (figures, names, dates, "as we discussed") and cannot see an invented promise or market claim in plain words. It is a guard rail for the obvious cases, not a judge.
- **The fact checker is heuristic.** It can miss an invented claim phrased in a new way, and the first eval run found three false positives that were fixed. Relationship evidence is per source, not per person.
- **The anonymiser is heuristic too.** Its known gaps (lower-case names, names that are also words, identifying someone by context) are listed in [docs/onboarding.md](docs/onboarding.md). Read the profile before you save it.
- **Onboarding was run once on real mail.** One run on 15 real sent emails found five defects (now fixed with tests). The LinkedIn path is tested only on fixture exports.
- **The personal-data check in CI needs a secret.** Locally the denylist runs from a git-ignored file. In CI it runs only when the `WLM_DENYLIST` secret is set, and it is not set yet; until then CI checks only for phone numbers and email addresses, and warns on pushes to main.

## Development

```bash
npm run check                      # typecheck, lint, 1,400+ tests
node src/cli.ts tells --write      # regenerate the skill's tell list
node src/cli.ts evals --help       # prepare, judge-prepare, score, report, gate
```

MIT licence. By Bosco Foulsham.
