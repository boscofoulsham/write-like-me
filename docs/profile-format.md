# Voice profile format

A voice profile is one Markdown file. It says how one person writes, so an agent can write as them. The settings sit at the top, between two lines of `---`. Notes for the agent go underneath, as normal Markdown.

The format is checked by `src/profile/schema.ts`. If a file breaks the rules, the loader lists every problem, for example `channels.email.max_words: expected a positive integer`.

## Rules for the file

- The very first line must be `---`. A closing `---` line ends the settings.
- Use plain YAML. No tags, no anchors, no repeated keys.
- The file must be under 256 KB.
- Unknown keys are errors. This catches typos.
- Windows line endings and a byte order mark are fine.
- Write `built` as a date like `2026-12-09`. It is read as text, not as a date.

## Fields

### Person

- `schema`: always `write-like-me/v1`.
- `name`: first name only. This is the name the person signs with. 1 to 60 characters on one line, with no control characters.
- `person`: `first` for I, me and my. `first-plural` for we and our, for someone who writes for a team.
- `spelling`: `british` or `american`.
- `register`: a few plain words, such as `warm, informal, direct`.

### Sentences

- `sentences.target_words`: how many words a typical sentence has.
- `sentences.max_words`: about as long as their sentences usually get. Most of their sentences are no longer, but the odd one can be. Never less than `target_words`. The checker warns about a sentence over it (`sentence-too-long`, a warning, never an error), with a message such as "Sentence has 31 words, longer than this person usually writes (about 22 words at most)".

### Punctuation

Each of these takes `never`, `rarely`, `sometimes` or `often`, except `em_dashes`.

- `punctuation.exclamation_marks`: how often they use "!".
- `punctuation.em_dashes`: `never` or `allowed`.
- `punctuation.semicolons`: how often they use ";".
- `punctuation.emoji`: how often they use emoji.

### Channels

- `lowercase_channels`: channels where they write in lower case, such as `dm`.
- `channels`: settings for each channel. The channel names are `email`, `linkedin-note`, `linkedin-dm`, `dm`, `post`, `application-answer`, `cover-note` and `other`. Each channel can have:
  - `greeting`: the opening line. `{first_name}` is the only placeholder. `none` means no greeting.
  - `sign_off`: the closing lines. Can run over several lines. `none` means no sign-off.
  - `max_words`: a word limit for the channel.
  - `max_chars`: a character limit for the channel.
  - `notes`: anything else about this channel.

### Phrases and examples

- `templates`: approved texts. Each has an `id` (lower case, digits and hyphens), a `channel`, a `when` that says when to use it, and the `text`. Placeholders look like `{recent_raise}` and must be filled from real facts, never guessed. Ids must be unique.
- `banned_phrases`: phrases they never use. Matched without regard to case, as whole words.
- `own_phrases`: phrases they really do use. These show their voice. Never force them in.
- `pairs`: examples with a `bad` line, a `good` line and a `why`.
- `samples`: real messages they wrote, with a `channel`, an optional `context` and the `text`. Keep them anonymised.

### Provenance

- `provenance.sources`: where the profile came from. Any of `gmail`, `linkedin`, `memory`, `paste` or `fictional`.
- `provenance.anonymised`: `true` if names, companies, emails, links and figures were replaced.
- `provenance.reviewed_by_person`: `true` once the person has read the profile.
- `provenance.built`: the date it was built, as `YYYY-MM-DD`.

### Lists you can leave out

`lowercase_channels`, `channels`, `templates`, `banned_phrases`, `own_phrases`, `pairs` and `samples` can be left out. They default to empty.

## Example

```markdown
---
schema: write-like-me/v1
name: Jamie
person: first
spelling: british
register: warm, informal, direct
sentences:
  target_words: 11
  max_words: 22
punctuation:
  exclamation_marks: sometimes
  em_dashes: never
  semicolons: rarely
  emoji: never
lowercase_channels:
  - dm
channels:
  email:
    greeting: Hi {first_name},
    sign_off: |-
      Thanks,
      Jamie
    max_words: 150
  linkedin-note:
    greeting: Hey {first_name},
    sign_off: none
    max_chars: 300
    notes: |-
      Keep it to two lines.
      No pitch in the first message.
  dm:
    greeting: none
    sign_off: none
templates:
  - id: cv-offer
    channel: linkedin-note
    when: First note to a founder after a recent raise.
    text: |-
      Hey {first_name}, congrats on {recent_raise}!

      Can I send you my CV?
banned_phrases:
  - I hope this finds you well
  - circle back
  - delve
own_phrases:
  - happy to
  - sounds good
  - let me know
pairs:
  - bad: I hope this email finds you well.
    good: Hi Sam, thanks for getting back to me!
    why: Jamie opens with the point and a warm hello.
samples:
  - channel: email
    context: reply to a recruiter
    text: |-
      Hi Priya,

      Thanks for getting back to me! Happy to chat on Thursday if that works.

      Thanks,
      Jamie
  - channel: dm
    text: sounds good, see you at 6
provenance:
  sources:
    - fictional
  anonymised: true
  reviewed_by_person: true
  built: 2026-12-09
---
# Notes for the agent

Jamie never opens with small talk.
If a fact is missing, ask Jamie.
```

The same file lives at `fixtures/profile/jamie.md`.

## Editing by hand

1. Open the file in any text editor. Change the values you want.
2. Keep the two-space indent. Lists start with `- `.
3. For text over several lines, write `|-` after the key and indent the lines underneath.
4. If a value has a colon, a `#` or starts with a quote, wrap it in double quotes.
5. Words like `none`, `yes` and `true` are fine for `greeting` and `sign_off`. They are read as text.
6. Check the file by loading it. Any mistake is listed with its path, so you can go straight to the line.
7. Set `provenance.reviewed_by_person` to `true` only when you have read the whole file.

Rewriting the file with the tool puts the keys back in the standard order and turns long text into block text. Your values stay the same. Comments inside the settings are not kept.

## How the numbers are measured

When a profile is built from real samples, `styleStats` measures these fields. Every value comes from the samples, not from a guess.

- Sentence length: `target_words` is the median words per sentence. `max_words` is the 90th percentile (nine in ten of their sentences are no longer), never below the target, so it is not their longest sentence. With fewer than five prose sentences, it falls back to 12 and 20. Sentences are split, and words counted, by the same code the checker uses (`src/text/sentences.ts`): a word is anything between spaces with a letter or digit in it, so "e.g.", "3.5" and a link each count as one.
- Exclamation marks, semicolons and emoji: the share of samples with at least one. None is `never`. Under 15% is `rarely`. Under 50% is `sometimes`. 50% or more is `often`.
- Em dashes: `never` if no sample has an em dash or a spaced en dash. Otherwise `allowed`.
- Spelling: counted from the same list of British and American pairs that the checker's `spelling` rule uses (`src/text/spelling.ts`). A word counts only where the checker would flag it for the other variety, so "program" and "judgment" count for neither. It says `unknown` with fewer than three hits or a tie.
- Lower case channels: at least three samples in the channel, and at least 80% of them with no capital letter at a sentence start.
- Greeting and sign-off: the first line and the last one to three lines, kept only when seen in at least two samples of that channel. A name in a greeting becomes `{first_name}`.
- Own phrases: phrases of two to five words in at least three different samples. Up to 15 are kept.
- First person rate: the share of sentences with I, me, my, mine or myself.
