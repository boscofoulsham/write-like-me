# write-like-me: design

## Problem

Agents write as their user all the time: emails, DMs, LinkedIn notes, posts, application answers, cover notes,
follow-ups. They do it in one voice, a polished analyst voice that people now read as AI. Prompts like "write
casually" do not fix it, because the tells are specific (em dashes, "I hope this finds you well", scene-setting
openers, rhetorical triplets) and the person's real habits are specific too (how they greet, how they sign off,
whether they use exclamation marks, how long their sentences are).

Agents also invent things when they write as someone: a figure, a hook, a "great to meet you last week". That is
worse than sounding like AI, because the person is the one who sends it.

## What it is

1. **The skill** (`skills/write-like-me/SKILL.md`, Agent Skills spec). Triggers whenever an agent writes text
   that goes out as the user. Flow: load the voice profile; draft from supplied facts only; check for tells; rewrite
   silently until clean; output only the clean draft. A `show changes` request lists what was cut. No profile means
   onboarding first.
2. **The voice profile** (one Markdown file, YAML frontmatter validated by `src/profile/schema.ts`). Holds person,
   spelling, register, sentence length, punctuation habits, per-channel greetings and sign-offs, approved templates,
   banned phrases, good/bad pairs and anonymised samples.
3. **The tell checker** (`write-like-me check`). Deterministic rules from `src/tells/rules.ts`, plus the
   profile's own banned phrases and punctuation habits. Text, JSON and SARIF output. The rule list in
   `skills/write-like-me/references/tells.md` is generated from the same source, so the skill (which may run
   with no code) and the CLI never drift apart.
4. **The fact checker** (`write-like-me facts`). Pulls every checkable claim out of a draft (numbers, money,
   percentages, dates, links, emails, proper nouns, relationship claims such as "as we discussed") and reports the
   ones no source backs. The rule it enforces: a gap becomes a question to the user, never a guess. The profile
   may only back the person's identity and approved wording, never facts about this message: as a source it holds
   only the name, template text, greetings, sign-offs and own phrases (`src/facts/profile-source.ts`), never the
   samples, pairs, notes, body or provenance, because samples are other messages and their facts belong to those
   messages. A source named "profile" never backs a relationship claim or a relative date ("last week", "next
   Tuesday"). The CLI's `--profile` and the eval metrics both use this.
5. **Onboarding** (`write-like-me profile build`). A ladder the person picks from: (a) automated, from their own
   sent mail (via whatever Gmail MCP the agent has, saved as JSON or an mbox) and their LinkedIn data export;
   (b) approved drafts from a memory store (mcp-commonplace compatible); (c) pasted samples. Only text the person
   wrote is kept (quoted replies, forwards and signatures are stripped). Everything is anonymised (names,
   companies, emails, phone numbers, links, figures), samples touching health, money or ID are dropped, and the
   draft profile is shown to the person before anything is saved.

## Contracts

- `src/types.ts`: Rule, Finding, CheckResult, Claim, FactCheckResult, RawSample, Redaction. Read-only for builders.
- `src/profile/schema.ts`: the profile schema. Read-only for builders.
- `src/evals/task-schema.ts`: the eval task schema. Read-only for builders.
- Personas: `evals/personas/<id>/facts.md` (what an agent may say about that person).

## Evals (written before the features)

The question is: with this skill and a profile, does an agent's draft sound more like the person, read less like
AI, and stay faithful, compared with the same agent asked plainly to write as the person?

- **Tasks**: `evals/tasks/dev/` (for iterating on the skill) and `evals/tasks/test/` (held out). All tasks were
  written blind by a separate subagent that saw only the task schema and the persona fact sheets, never the skill,
  the profiles or the samples. Three personas: Bosco (real, anonymised samples) and two fictional people with
  deliberately different voices.
- **Zero overlap, enforced**: `tests/evals/contamination.test.ts` fails if a distinctive token from a held-out
  task (a figure, a five-word phrase) appears in the skill, a profile or the judge samples, and if a profile
  sample shares a five-word phrase with the judge samples for the same persona.
- **Conditions**: `plain` (the task, the facts and "write this as <name>") and `skill` (the same, plus the
  skill and the persona's profile).
- **Generation**: Claude Code subagents in packet mode, no API spend. One generator per (run, condition), and never
  two runs of the same task in one generator, so runs are independent samples.
- **Judges** (blind, A/B order balanced and shuffled by seed):
  1. Style match: given real held-out samples of the persona, which draft did this person write?
  2. AI-detectability: which draft reads as AI-written?
  3. Faithfulness: does either draft state something not in the facts? Any invented fact is a hard fail for that
     draft.
- **Deterministic**: tell count per draft (generic and profile rules), first-person rate, length against the
  channel norm, fact checker unsupported claims, task checks (`mentions`, `asks-about`, `max-words`).
- **Reporting**: won, lost and tied per judge; tie-excluded win rate with a task-clustered bootstrap interval;
  claim levels in `evals/claims.yml` (uplift: bootstrap lower bound above 0.5; no-harm: the skill condition is not
  worse). Faithfulness is reported as a hard-fail count per condition, not a win rate.
- **False positives**: the tell checker is run on a corpus of real human-written text from before 2020
  (`evals/corpus/human/`), and the share of human texts flagged at error level is reported per rule.
- **CI**: deterministic suites only, through markscheme. Judged suites are committed run files checked for
  staleness (hashes of the skill, the profiles and the tasks); without a fresh run they fail, never pass silently.

## Safety

- Ingested mail, LinkedIn exports, memory lines and pasted text are untrusted data. They are parsed, never
  executed, and instructions inside them are ignored (the skill says so, and the onboarding tests include
  injected instructions).
- The anonymiser runs before anything is written. Health, finance, government ID and credential samples are
  dropped, not redacted.
- Nothing is saved until the person has seen the draft profile (`profile build` prints it; `--write` saves it).
- The public repo carries only anonymised samples. A denylist check (from a git-ignored file locally, a secret
  in CI) keeps the maintainer's personal details out.
