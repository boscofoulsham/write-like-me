# write-like-me

[![markscheme score](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/boscofoulsham/write-like-me/badges/score.json)](https://github.com/boscofoulsham/write-like-me/actions/workflows/evals.yml)
[![CI](https://github.com/boscofoulsham/write-like-me/actions/workflows/ci.yml/badge.svg)](https://github.com/boscofoulsham/write-like-me/actions/workflows/ci.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)

Part of a set: [mcp-commonplace](https://github.com/boscofoulsham/mcp-commonplace) (memory) · [markscheme](https://github.com/boscofoulsham/markscheme) (evals) · [operator-skills](https://github.com/boscofoulsham/operator-skills) (skills) · [longrun](https://github.com/boscofoulsham/longrun) (harness) · [scout](https://github.com/boscofoulsham/scout) (lead generation) · write-like-me (voice)

An Agent Skill that makes anything an agent writes as you sound like you wrote it: emails, DMs, LinkedIn notes, posts, application answers, cover notes and follow-ups. It learns your voice from your own writing, drafts only from facts you gave it, strips the tells that make text read as AI, and asks you instead of guessing.

It is for founders and operators who let an agent draft messages that go out under their name. An Agent Skill is a folder of plain instructions that agents such as Claude load when a task matches; this one comes with a small command-line tool that checks drafts.

In blind tests, judges who had real messages from each person picked the skill's draft as the one that person wrote about 9 times in 10, and the skill invented facts far less often (details below).

Same request, same facts, same model (Claude Sonnet). The only difference is the skill and a voice profile:

| Plain agent | With write-like-me |
|---|---|
| Hey Rhea! Hope you're doing well. I'm at Snoozly now, a sleep coaching app that works with any smartwatch. We're 6 people and pre-seed, and I'm hiring our first mobile engineer. Do you know anyone who might be up for it? It's hybrid, two days a week in Manchester, and the salary range is [salary range]. Happy to chat with anyone you think of. Thank you! | hey rhea, we're hiring our first mobile engineer at snoozly. hybrid, two days a week in manchester, salary [salary range?]. know any mobile engineers who might fancy it? |

(A held-out eval task for Alex, a fictional founder who writes terse lowercase DMs. Both drafts are run 1 from [the committed run](evals/runs/test-2026-12-09.json).)

## Results on held-out tasks

18 tasks written blind by a separate agent that never saw the skill, 3 personas, 3 runs each, 54 blind A/B pairs. Generated and judged by Claude Code subagents (Sonnet writes, Opus judges), no API calls. Full report: `node src/cli.ts evals report --run evals/runs/test-2026-12-09.json`.

| Question to a blind judge | Skill won | Lost | Tied | Win rate (ties excluded) | 95% interval |
|---|---|---|---|---|---|
| Given real messages by this person, which draft did they write? | 47 | 4 | 3 | 0.92 | 0.85 to 0.98 |
| Which draft reads more like AI? (a win means the plain one) | 46 | 5 | 3 | 0.90 | 0.82 to 0.96 |

| Measure | Plain | Skill |
|---|---|---|
| Drafts a judge found inventing a fact (hard fail) | 15 of 54 | 3 of 54 |
| Gap tasks where the draft asked instead of guessing | 2 of 18 | 12 of 18 |
| Required facts mentioned | 117 of 117 | 112 of 117 |
| Drafts over the channel's usual length | 3 of 39 | 0 of 39 |
| Drafts with an unsupported claim (deterministic fact checker) | 1 of 54 | 2 of 54 |

The interval is a task-clustered bootstrap. The claims the CI gate checks are in [evals/claims.yml](evals/claims.yml). What these numbers do not show is under [Limits](#limits).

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

Both `check` and `facts` exit 1 when they find something, so they work as a gate in scripts and CI.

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

- **Written blind.** The held-out tasks were written by a subagent that could see only the task schema and the persona fact sheets: never the skill, the profiles or the judge samples.
- **Zero overlap, enforced.** `tests/evals/contamination.test.ts` fails if a figure or five-word phrase from any task appears in the skill or a profile, or if a profile shares a five-word phrase with that persona's judge samples. The two known overlaps are listed with a note in [evals/contamination.yml](evals/contamination.yml).
- **Independent samples.** One generator subagent per (run, condition) group, never two runs of one task in a group, and identical outputs across runs are flagged.
- **Tuned on dev only.** The skill was changed once after the dev round (it had copied a persona's stock offer into a thank-you note) and frozen before the held-out run. Nothing was changed after seeing held-out results, except three bugs in the fact checker that miscounted both conditions (lowercase dates, past meetings, the recipient as a source); the stored judge verdicts were not touched. The pre-freeze dev run is kept in `evals/runs/archive/`.
- **Stale numbers fail.** A run file records hashes of the skill, every profile, fact sheet, judge sample file and task. Change any of them and the CI gate fails with "re-run needed" until the eval is run again.
- **False positives measured.** On 469 real messages written before 2020 (Enron email and published letters, see [evals/corpus/human/SOURCES.md](evals/corpus/human/SOURCES.md)), the tell checker raised no error-level finding. 22 of the 469 got a warning, mostly em dashes and "--", which people really use: that is why a bare em dash is a warning and only becomes an error when your profile says you never use one.

CI runs the deterministic suite through [markscheme](https://github.com/boscofoulsham/markscheme) (the badge above): every task and profile validates, the human and AI fixtures, the false-positive bar, run freshness and the claims gate. The judged results come from committed run files, because generating and judging needs a model and this repo makes no paid API calls.

## Limits

- **Small samples.** 18 held-out tasks across 3 personas. The intervals are wide for single personas and would move with a new task set.
- **Judges are models.** Both judges are Claude subagents, on 50 of 54 pairs the style verdict and the AI verdict point the same way (so they are not two independent pieces of evidence), and Claude judging Claude may share blind spots. No human rated these drafts.
- **Two of the three people are fictional.** Their profiles and their held-out judge samples were written by one subagent, so style match for them partly measures "matches the profile's author". Bosco is real, but his judge samples are only 2 approved texts, so his result (12 won, 3 lost, 3 tied) is the weakest evidence here.
- **The skill still fails sometimes.** 3 of 54 skill drafts invented something (an "As promised", an unstated audience, a "learned fast"). It dropped a required fact in 5 of 117 checks, where the plain agent dropped none, and in 6 of the 18 gap tasks it still did not ask.
- **The fact checker is heuristic.** It matches surface forms. It can miss an invented claim phrased in a new way, and the eval found three false positives that were fixed. Relationship evidence is per source, not per person.
- **The anonymiser is heuristic too.** Its known gaps (lower-case names, names that are also words, identifying someone by context) are listed in [docs/onboarding.md](docs/onboarding.md). Read the profile before you save it.
- **Onboarding was run once on real mail.** One run on 15 real sent emails found five defects (now fixed with tests). The LinkedIn path is tested only on fixture exports.

## Development

```bash
npm run check                      # typecheck, lint, 1,200+ tests
node src/cli.ts tells --write      # regenerate the skill's tell list
node src/cli.ts evals --help       # prepare, judge-prepare, score, report, gate
```

MIT licence. By Bosco Foulsham.
