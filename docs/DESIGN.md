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
   percentages, dates, links, emails, proper nouns, relationship claims such as "as we discussed", and first-person
   promises and offers such as "I'll send it over") and reports the ones no trusted source backs. Only sources named
   `request`, `facts` or `memory` (any case, optionally with `-<digits>`) are trusted; a name that starts like one of
   them is refused, and any other name is untrusted. Any
   other source, and any message pasted into the request and marked as one (quoted lines, an "On ... wrote:" line, a
   header block, a later greeting), is treated like the thread: it shows where a claim came from but never backs a
   payment, account, link or promise (`src/facts/sources.ts`). Links, emails, phone numbers, sums of money and account
   numbers that only the request backs are listed for the person to confirm, since they may have come from an unmarked
   paste. A relative date ("tomorrow") needs the same phrase in a source; a concrete date never backs it. The rule it
   enforces: a gap becomes a question to the user, never a guess.

   The profile may only back the person's identity and approved wording, never facts about this message: as a
   source it holds only the name, template text, greetings, sign-offs and own phrases (`src/facts/profile-source.ts`),
   never the samples, pairs, notes, body or provenance, because samples are other messages and their facts belong to
   those messages. The profile never backs a relationship claim, a relative date ("last week", "next Tuesday"), a
   promise, a link, an email, a phone number, a sum of money or an account number. The CLI's `--profile` and the eval
   metrics both use this.
5. **Onboarding** (`write-like-me profile build`). A ladder the person picks from: (a) automated, from their own sent
   mail (via whatever Gmail MCP the agent has, saved as JSON or an mbox) and their LinkedIn data export; (b) approved
   drafts from a memory store (mcp-commonplace compatible); (c) pasted samples. Only text the person wrote is kept
   (quoted replies, forwards and signatures are stripped). Everything is anonymised (names, companies, emails, phone
   numbers, links, figures), samples touching health, money, ID, credentials, abuse, politics, union membership,
   ethnicity or sex life are dropped, and the draft profile is shown to the person before anything is saved.

## Contracts

- `src/types.ts`: Rule, Finding, CheckResult, Claim, FactCheckResult, RawSample, Redaction.
- `src/profile/schema.ts`: the profile schema.
- `src/evals/task-schema.ts`: the eval task schema.
- `evals/personas/<id>/facts.md`: what an agent may say about each persona.

These were written first and the modules were built against them in parallel, so each module depends on the
contracts rather than on each other.

## Evals

The schemas and the blind held-out tasks were written before the checkers, the onboarding and the eval harness;
the first version of the skill itself was committed a few minutes before the tasks (git log, c022b51 then a166634).

The evals test whether an agent with this skill and a profile writes drafts that sound more like the person, read
less like AI and stay faithful, compared with the same agent asked plainly to write as the person, and compared
with the same agent given the profile but not the skill.

- **Tasks**: `evals/tasks/dev/` (for iterating on the skill) and `evals/tasks/test/` (held out). All tasks were
  written blind by a separate subagent that saw only the task schema and the persona fact sheets, never the skill,
  the profiles or the samples. Three personas: Bosco (real, anonymised texts that he approved, most of them first
  drafted with an agent and then edited by him) and two fictional people with deliberately different voices. The
  brief the task writer received is in `evals/tasks/WRITER-BRIEF.md`.
- **Zero overlap, enforced**: `tests/evals/contamination.test.ts` fails if a distinctive token from a held-out
  task (a figure of three or more digits, a five-word phrase) appears in the skill or a profile, and if a profile
  sample shares a five-word phrase with the judge samples for the same persona. Tasks are not checked against the
  judge samples, which the generators never see.
- **Conditions**: `plain` (the task and the facts, framed as "You are an AI assistant drafting a message that
  <name> will send"; exact prompts in `evals/README.md`), `profile` (the persona's voice profile, then the plain
  prompt) and `skill` (the skill and its references, the profile, then the plain prompt). `profile` answers the
  obvious objection: is the gain just from showing the model some samples? A third arm repeats skill against
  plain with profiles built by `profile build` from each persona's samples (`evals/profiles-auto/`, no hand
  edits), to test the onboarding pipeline end to end.
- **Generation**: Claude Code subagents in packet mode, no API spend. One generator per group of up to 6 packets
  from a single (run, condition), never two runs of the same task in one generator, so runs are independent
  samples.
- **Judges** (blind, A/B order balanced and shuffled by seed):
  1. Style match: given real held-out samples of the persona, which draft did this person write?
  2. AI-detectability: which draft reads as AI-written?
  3. Faithfulness: does either draft state something not in the facts? Any invented fact is a hard fail for that
     draft. Every hard fail is then re-checked blind by a separate agent (upheld or overturned), and every draft
     the judge did not flag is checked too (missed or clean), so the audit can raise counts as well as lower
     them. The audit file's hash is pinned in `evals/claims.yml`.
- **Deterministic**: tell count per draft (generic and profile rules), first-person rate, length against the
  channel norm, fact checker unsupported claims, task checks (`mentions`, `asks-about`, `max-words`).
- **Reporting**: won, lost and tied per judge; tie-excluded win rate with a task-clustered bootstrap interval;
  claim levels in `evals/claims.yml` (uplift: bootstrap lower bound above 0.5; no-harm: the skill condition is not
  worse). Faithfulness is reported as a hard-fail count per condition, not a win rate; its uplift level needs the
  bootstrap lower bound of the drop in the share of inventing drafts to be above 0.
- **False positives**: the tell checker is run on a corpus of real human-written text from before 2020
  (`evals/corpus/human/`), and the share of human texts flagged at error level and at warning level is
  reported per rule, with a threshold for each in `markscheme.yml`.
- **CI**: deterministic suites only, through markscheme. Judged suites are committed run files checked for
  staleness (hashes of the skill, the profiles and the tasks); without a fresh run they fail, never pass silently.

## Safety

- Ingested mail, LinkedIn exports, memory lines and pasted text are untrusted data. They are parsed, never
  executed, and instructions inside them are ignored (the skill says so, and the onboarding tests include
  injected instructions).
- The anonymiser runs before anything is written. Health, finance, government ID and credential samples are
  dropped, not redacted.
- Nothing is saved until the person has seen the draft profile (`profile build` prints it; `--write` saves it).
- The public repo carries only anonymised samples. A denylist check keeps the maintainer's personal details out:
  locally it reads a git-ignored file and runs when you call `node scripts/denylist-check.ts` (there is no commit
  hook). In CI (`.github/workflows/personal-data.yml`) it scans the files and, with `--history`, every commit on
  every branch and every commit message, on every push. The terms come from the `WLM_DENYLIST` secret, passed only
  on pushes to main (a branch or pull request could change the script to print it); it warns on pushes to main when
  the secret is not set. A built-in check for phone numbers and email addresses runs everywhere with no secret.
