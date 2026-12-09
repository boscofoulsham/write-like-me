# Installing write-like-me

write-like-me is an Agent Skill: a folder at `skills/write-like-me/` with a `SKILL.md` file and a `references/` folder. This page covers three ways to install it, and how to add your own voice profile.

You need Node 22.18 or later only to build the `.skill` file. Copying the folder by hand needs nothing but a shell.

A skill is instructions that your agent follows with your permissions. Read `SKILL.md` before you install any skill, this one included.

## 1. Claude (upload a skill)

Build the file from a clone of this repository:

```sh
node src/cli.ts package
```

This writes `dist/write-like-me.skill`, prints the path, the number of files and the sha256 of the zip. A `.skill` file is an ordinary zip with one top-level folder, `write-like-me/`, holding `SKILL.md` and `references/`.

The build is reproducible: the same files give the same bytes, because timestamps and permissions are fixed and entries are sorted. The command stops with an error if it finds a symlink, a file starting with a dot, a file over 5 MB, or a `SKILL.md` whose frontmatter breaks the Agent Skills rules (`name` in lowercase letters, digits and hyphens, at most 64 characters and the same as the folder name; `description` not empty, at most 1024 characters).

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

This checks the profile first and stops if it is invalid, then adds it to the zip as `write-like-me/profile.md`. If you give `--profile` and the skill folder already has a `profile.md`, the one you pass wins.

A profile holds samples of your own writing. A package built with `--profile` contains them, and the command prints a warning for that reason. Keep that file private. Do not commit it, post it or share it. The plain `dist/write-like-me.skill` built without `--profile` is safe to share.

## 5. Options

```sh
node src/cli.ts package [--skill-dir skills/write-like-me] [--profile <file>] [--out dist/write-like-me.skill]
```

Exit codes: 0 for success, 1 if validation fails, 2 for a usage error such as an unknown flag.

## 6. Check that it worked

Start a new session and ask for something short in your voice, for example "Write a two line reply to this email, as me", then paste an email. Most agents show when a skill is loaded. If nothing happens, check that the path is `<skills-dir>/write-like-me/SKILL.md`, one level down, and restart the agent.
