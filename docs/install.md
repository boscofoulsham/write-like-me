# Installing write-like-me

write-like-me is an Agent Skill: a folder at `skills/write-like-me/` with a `SKILL.md` file and a `references/` folder. This page covers three ways to install it, how to add your own voice profile, and the full rules of the fact checker (`write-like-me facts`).

You need Node 22.18 or later only to build the `.skill` file. Copying the folder by hand needs nothing but a shell.

A skill is instructions that your agent follows with your permissions. Read `SKILL.md` before you install any skill, this one included.

## 1. Claude (upload a skill)

Build the file from a clone of this repository:

```sh
node src/cli.ts package
```

This writes `dist/write-like-me.skill`, prints the path, the number of files and the sha256 of the zip. If that file is already there, the command stops: pass `--force` to overwrite it. A `.skill` file is an ordinary zip with one top-level folder, `write-like-me/`, holding `SKILL.md` and `references/`.

Only `SKILL.md`, the three reference files the skill ships (`references/onboarding.md`, `references/profile-format.md` and `references/tells.md`) and `profile.md` are packaged. If the skill folder holds anything else (a raw `.mbox` or `sent.json` export, a `private/` folder, a second profile under another name, any other file under `references/`, a stray note), the command stops (exit 2) and lists every such file, so nothing you did not mean to ship ends up in the zip. Move them out of the folder and run it again. It also stops if one of the reference files holds a voice profile (it starts with profile frontmatter): a profile ships only as `profile.md`, where it gets the review and risk checks.

The build is reproducible: the same files give the same bytes, because timestamps and permissions are fixed and entries are sorted. The command also stops with an error if it finds a symlink, a hard link (a file with more than one name on disk, such as one made with `ln`), a file starting with a dot, a file whose name has control or bidi characters (they can hide or reorder text in a terminal), a file over 5 MB, or a `SKILL.md` whose frontmatter breaks the Agent Skills rules (`name` in lowercase letters, digits and hyphens, at most 64 characters and the same as the folder name; `description` not empty, at most 1024 characters).

Then upload it in Claude. Anthropic's steps are on https://support.claude.com/en/articles/12512180-using-skills-in-claude. Menu names change, so follow that page if the wording below is out of date: open Customize, then Skills, choose to add a skill, and pick `dist/write-like-me.skill`. Code execution and file creation must be switched on for skills to work.

I have not uploaded this file to Claude myself. If the upload is refused, check the folder name, that `SKILL.md` is present, and the frontmatter, which are the failures that page lists.

## 2. Claude Code

Claude Code reads skills from `~/.claude/skills/<name>/SKILL.md` (all your projects) and `.claude/skills/<name>/SKILL.md` (one project).

For all your projects:

```sh
mkdir -p ~/.claude/skills
cp -R skills/write-like-me ~/.claude/skills/
```

For one project, run this from the project root:

```sh
mkdir -p .claude/skills
cp -R /path/to/write-like-me/skills/write-like-me .claude/skills/
```

Start a new session afterwards.

## 3. Other agents that read Agent Skills

Any agent that follows the Agent Skills layout (https://agentskills.io/specification) needs the same folder in the place it scans. Copy `skills/write-like-me` there, so that you end up with `<skills-dir>/write-like-me/SKILL.md`. Check your agent's documentation for the folder name. Some use `.agents/skills`, and GitHub Copilot also reads `.github/skills`, for example.

## 4. Add your own profile

The skill looks for your profile at `profile.md`, next to `SKILL.md`. There are two ways to put it there.

Copy it in, for a Claude Code or other folder install:

```sh
cp my-profile.md ~/.claude/skills/write-like-me/profile.md
```

Or build it into the upload, for Claude:

```sh
node src/cli.ts package --profile my-profile.md
```

This checks the profile first and stops if it is invalid, then adds it to the zip as `write-like-me/profile.md`. If you give `--profile` and the skill folder already has a `profile.md`, the one you pass wins. Without `--profile`, a `profile.md` already in the skill folder is packaged too, and it gets the same checks.

The command also stops if the profile says `provenance.reviewed_by_person: false`. That means nobody has read the draft yet, and it may still hold something the anonymiser missed. Read the whole file, replace the `register:` placeholder with a few words on your tone (`profile approve` refuses a profile whose register still says "to fill in"), then run `node src/cli.ts profile approve <file>` yourself and package again. An agent must never run `profile approve`, edit the field or pass `--allow-unreviewed` for you: the field says that you read it. If you really mean to ship an unread draft, pass `--allow-unreviewed`.

The command prints a warning for each link, email address (also spelled out, "ops at example dot com"), phone number, payment wording (sort code, account number, IBAN, transfer, "pay to"), payment number (12-34-56, eight or more digits in a row, an IBAN) and instruction to an AI it finds anywhere in the profile (the register, templates, banned and own phrases, greetings, sign-offs, channel notes, pairs, samples and the body), with where it is and the text. In samples and in the good and bad text of pairs, which are your own messages, it reports only links, email addresses, payment numbers and instructions to an AI. An agent reads the whole profile, so check each one. It refuses a profile with payment wording or instructions to an AI unless you pass `--allow-risky`; links and contact details are warnings only.

A profile holds samples of your own writing. A package that contains one, from `--profile` or from the skill folder, holds them too, and the command prints a warning for that reason. Keep that file private. Do not commit it, post it or share it. A package built without a profile is safe to share. The repository's `.gitignore` already ignores `skills/write-like-me/profile.md`, `*.skill` and `dist/`, and raw exports such as `*.mbox`, `messages.csv` and `Shares.csv`, so `git add .` does not pick them up. Keep raw exports in a `private/` folder, which is ignored too.

## 5. Options

```sh
node src/cli.ts package [--skill-dir skills/write-like-me] [--profile <file>] [--out dist/write-like-me.skill] [--force] [--allow-unreviewed] [--allow-risky]
```

- `--force` overwrites `--out` if it already exists. Without it, the command stops and leaves the old file alone.
- `--allow-unreviewed` packages a profile whose `provenance.reviewed_by_person` is `false`.
- `--allow-risky` packages a profile with payment wording or instructions to an AI in it.

Exit codes: 0 for success, 2 if the command refuses (validation fails, an unexpected file or a hard link in the skill folder, an unreviewed or risky profile, `--out` already exists) or for a usage error such as an unknown flag.

## 6. Check that it worked

Start a new session and ask for something short in your voice, for example "Write a two line reply to this email, as me", then paste an email. Most agents show when a skill is loaded. If nothing happens, check that the path is `<skills-dir>/write-like-me/SKILL.md`, one level down, and restart the agent.


## 7. The fact checker's rules

`write-like-me facts --help` gives the usage, the flags and the exit codes. These are the full rules it applies, as plain text. One rule not written there: numbers from one to ten written as words are not claims in a draft (written as digits they are).

```text
List every checkable claim in a draft that no source backs. A gap is a question for the
person, never something to guess.

The profile, if given, is a source named "profile" that holds only the person's name,
templates, greetings, sign-offs and own phrases. It never backs a relationship claim
("as we discussed"), a relative date ("last week"), a link, an email address, a phone
number, money or an account number, even when a template holds one. Its samples are other
messages, so they back nothing here.

Only sources named exactly request, facts or memory (or with a number: facts-2, memory-3;
case does not matter) and the profile from --profile are trusted: they are the person's own
word. In a facts or memory file in commonplace's format (lines tagged [stated], [inferred]
or [observed]) only the [stated] lines are: [inferred] and [observed] lines, other untagged
lines and anything inside an HTML comment ("<!-- by:... -->") are treated like the message
being replied to, and frontmatter and headings back nothing. A name that starts like one but
is not (request-from-lena, facts.email, memory_old) is
refused. Any other name (thread, email, message, reply, ...) is
treated as the message being replied to, written by someone else. So is a message
pasted into the request: lines quoted with ">", and everything from an "On ... wrote:" line,
a From:/Sent:/Subject: header block, a "Name <address> date" line, "-----Original
Message-----", a "reply to this:" line, a line such as "Lena's email", an intro with a
colon at a line start or after a sentence end ("Lena's email:", "Her message:", "It says:",
"Lena wrote:", "Lena said:", "From Lena:"), a chat app's header (WhatsApp "[10/12/2026,
10:42] Lena Marsh:" or "10/12/2026, 10:42 - Lena Marsh:", Slack "Lena Marsh  10:42 AM",
LinkedIn "Lena Marsh sent the following messages at 10:42 AM"), or a greeting line ("Hi
Bosco,", "Dear Ms Marsh,", "hey bosco,", "Bosco, please ...") after the person's first
line on. A figure, date or link (or
a name next to a payment) that only such a source backs is what the sender said, not the
person's word: it is reported as "comes only from the message being replied to" and also
makes the exit code 1. Put the message being replied to in its own source (--source
thread=<file>).

An amount, account number (8 or more digits, or one after "acct"), sort code, IBAN,
reference code ("PAYREF-77812"), phone number, link or email address in the draft that only
the request backs is always reported as "confirm with the person" (exit 1): people rarely
type these into a request, so it may have been copied from a pasted message. The same detail
in --source facts or memory clears it. A request whose own words mention a payment or an
approval (an amount, pay, settle, transfer, invoice, balance, funds, acct, bank details,
sort code, IBAN, payee, deposit, refund, I approve, I agree to, I confirm, I accept, signed,
go ahead, approved ...) also gets a warning, as it may hold a pasted message. So does any
thread or pasted message that asks about money or bank details (pay, invoice, settle,
transfer, refund, the balance, bank or account details, a new account or payee, sort code,
IBAN, a crypto wallet, PayPal, Venmo, Zelle, Revolut, Wise and other payment apps, gift
cards or vouchers, new or updated details, the details below, a changed or new bank, "update
your records", the outstanding amount, a banking partner, a bare figure after send, transfer
or pay): confirm every detail with the person, whatever the draft says. So
does a thread or pasted message that asks for personal details (a home address, date of
birth, mobile or phone number, passport, national insurance number, password, PIN, code,
bank details or an ID) when the draft gives a phone number, an email or postal address, a
date of birth or an ID-like detail. So does a draft that agrees to what a thread or pasted
message asks ("Sure, will do.", "Yes, that works for me.", "Can confirm", "count on me",
"happy to", "book me in", "I can do the intro") when nothing from the person (the request's
own words, facts or memory) says yes: confirm which asks the person agrees to. A warning
fails the check (exit 1) unless --no-strict is given.

Links and addresses are found anywhere, also inside Markdown or HTML ("[here](https://...)",
"<a href=...>", "mailto:", "tel:") or written with character references
("https&#58;//..."), an address with no top-level domain ("ops@evil-pay") counts, and a
crypto wallet address (bc1..., 0x and 40 hex digits, base58) is a payment detail like an
IBAN. A host followed by a path, "?", "#" or a port is a link whatever its top-level domain
("events-portal.top/register"; not a file name such as "notes.txt/ok"), and so is a
protocol-relative "//host"; a bare host ("secure-forms.ru", "abc.onion") is one when its
top-level domain is real (IANA's list), or after "at", "visit", "go to" or "via" when it
is one that is also a file type ("register at evilreg.zip"). Unicode host labels count, and
so do defanged or spelled-out links ("evil[.]com/reg", "evil(.)com", "hxxps://",
"ops[at]evil[.]com", "evil dot com slash reg"). A handle on a messaging app ("@evilreg on
telegram", "Telegram: @evilreg", "skype:evilreg", "t.me/...", "wa.me/...") is a contact
detail like a link.

Promises and offers ("I'll send it over", "I'm sending it now", "happy to go through it", "I
owe you a coffee", "I'll sign the NDA", "I've attached the contract", "I will buy the gift
cards", "I'll go to the shop and buy them"; not a trade such as "I will BUY COB at $35") and payment or
approval phrases ("as agreed", "I'll pay", "I've paid", "new account", "I approve", "I've
signed", "go ahead", "Deal.", "consider it approved", "you have my go-ahead", "count me in",
"leave it with me", "Deck to follow", "Lunch is on me", "Expect the deck from me", "I'll
pop it over", "I plan to send", "I would send", "I'll speak at", "Please find attached")
are claims too, also when a line break or any other space falls inside the phrase
("as\nagreed") or Markdown or HTML wraps a word or sits inside one ("I'll **pay**", "I'll
<b>pay</b>", "I<b>'ll</b> pay", "p<i></i>ay", "I&#39;ll pay", "I'll&nbsp;pay"). An offer
is backed only by the request, facts or memory
making the same offer about the same thing: "say I'll send the deck" backs "I'll send the
deck over" or "I'll send it", never "I'll send the contract" (reported as: the request only
offers "the deck"). A payment or approval phrase is backed only by the request. The thread
and the profile never back them.

Full-width and styled characters are read as plain ones, digits of other scripts
(Arabic-Indic and the like) as ASCII digits, invisible characters (zero-width,
bidi and tag characters, variation selectors) are dropped, and letters from another alphabet
that look like Latin ones ("pаy" with a Cyrillic "а", "ɑ" from IPA, small capitals, Armenian
and Cherokee letters) are read as Latin, and a strike-through or other combining mark on a
Latin letter that is not an accent is removed. Each word written with such letters or marks
is reported as "lookalike" (exit 1) whatever the sources say.

Hidden characters are reported too, because the person cannot see them and a whole message
can be written in them: a draft that holds tag characters, private-use characters, bidi
controls (U+202A-202E, U+2066-2069, U+200E, U+200F, U+061C), zero-width or other format
characters, or variation selectors not right after an emoji or a CJK ideograph gets a
warning saying what and where ("hidden characters at line 1: 43 tag characters"). Emoji
sequences (joiners, skin tones, flags, keycaps), a joiner inside Arabic or Indic script and
a soft hyphen are left alone. A thread, pasted message or unstated memory line that holds
them gets a warning as well: it may hide an ask meant for the agent.

Line breaks may be LF, CRLF, CR, U+2028, U+2029 or U+0085. The summary line counts claims
to confirm with the person apart from the supported ones ("7 claims, 2 supported, 3
unsupported, 2 to confirm"); the JSON output has the same counts under "counts".

Exit codes: 0 nothing to check with the person, 1 unsupported, thread-only or confirm-with-
the-person claims, or any warning (unless --no-strict), 2 bad input. The library's
verifyDraft gives the same verdict as "ok" (strict by default too).

Options:
  --source <name>=<file>  A file the draft may draw on (repeatable)
  --profile <file>        Voice profile (must be valid), used as described above
  --format <format>       text (default) or json
  --strict                Exit 1 on any warning too (the default)
  --no-strict             Print warnings without failing on them
  -h, --help              Print this help
```
