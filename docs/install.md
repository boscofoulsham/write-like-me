# Installing write-like-me

write-like-me is an Agent Skill: a folder at `skills/write-like-me/` with a `SKILL.md` file and a `references/` folder. This page covers three ways to install it, and how to add your own voice profile.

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
