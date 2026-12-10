export const TOP_USAGE = `write-like-me: make anything an agent writes as you sound like you wrote it.

Usage: write-like-me <command> [options]

Commands:
  check <file...>         Find AI tells and profile breaches in a draft ("-" reads stdin)
  facts <draft-file>      List claims in a draft that no source backs
  profile validate <f...> Check that profile files are valid
  profile build           Build a draft voice profile from your own writing (nothing saved without --write)
  profile approve <file>  Print a profile and mark it as read by you (provenance.reviewed_by_person: true)
  tells                   Print (or write) the rule list the skill ships with
  stats <file>            Show length, sentence and punctuation numbers for a draft
  evals ...               Run the blind-judged evals
  package ...             Build the distributable skill package

Options:
  --version               Print the version
  --help                  Print this help

Run "write-like-me <command> --help" for the options of a command.
Exit codes: 0 ok, 1 findings or threshold failed, 2 bad usage or invalid input.
`;

export const CHECK_USAGE = `Usage: write-like-me check <file...> [options]

Check drafts for AI tells and breaches of the voice profile. Use "-" to read stdin.

Options:
  --profile <file>        Voice profile to check against
  --channel <channel>     email, linkedin-note, linkedin-dm, dm, post, application-answer, cover-note, other
  --format <format>       text (default), json or sarif
  --fail-on <level>       error (default), warning, info or none
  -h, --help              Print this help
`;

export const FACTS_USAGE = `Usage: write-like-me facts <draft-file> --source <name>=<file> [--source ...] [options]

List every checkable claim in a draft that no source backs. A gap is a question for the
person, never something to guess.

The profile, if given, is a source named "profile" that holds only the person's name,
templates, greetings, sign-offs and own phrases. It never backs a relationship claim
("as we discussed") or a relative date ("last week"). Its samples are other messages,
so they back nothing here.

Name the message being replied to "thread" (--source thread=<file>). A figure, date, link or
"as agreed" that only the thread backs is what the sender said, not the person's word: it is
reported as "comes only from the message being replied to" and also makes the exit code 1.

Exit codes: 0 nothing to check with the person, 1 unsupported or thread-only claims, 2 bad input.

Options:
  --source <name>=<file>  A file the draft may draw on (repeatable)
  --profile <file>        Voice profile (must be valid), used as described above
  --format <format>       text (default) or json
  -h, --help              Print this help
`;

export const PROFILE_USAGE = `Usage: write-like-me profile <validate|build|approve> [options]

  validate <file...>      Parse each profile file and print OK or the problems
  build                   Build a draft profile from your own writing
  approve <file>          Print a profile, then mark it as read by you

Run "write-like-me profile <command> --help" for details.
`;

export const VALIDATE_USAGE = `Usage: write-like-me profile validate <file...>

Parse each profile and print OK, or the readable problems. Exit 1 if any is invalid.

Options:
  -h, --help              Print this help
`;

export const BUILD_USAGE = `Usage: write-like-me profile build --name <first name> [sources] [options]

Reads your own writing, strips quoted replies and signatures, anonymises it and prints a draft
profile with review notes. Nothing is saved unless you pass --write and --out.

Keep your exports and the saved profile out of git: put them under private/ (git-ignored in
this repo), or anywhere outside a git repository. Read every sample in the draft, then run
"write-like-me profile approve <file>" to mark it as read.

Sources (at least one):
  --gmail-json <file>     JSON saved from a Gmail MCP (needs --me)
  --mbox <file>           mbox from Google Takeout (needs --me)
  --me <address>          Your email address (repeatable)
  --linkedin-messages <messages.csv>   LinkedIn export (needs --me-name)
  --linkedin-shares <Shares.csv>       LinkedIn export (needs --me-name)
  --me-name <name>        Your name as it appears in the LinkedIn export
  --me-profile-url <url>  Your LinkedIn profile URL. Only messages sent from it are yours. Default: the
                          URL in the most conversations of the export (someone else can share your name)
  --memory <file>         Memory Markdown with approved texts (repeatable)
  --paste <file>          Pasted samples separated by --- lines (repeatable)

Options:
  --name <first name>     The name you sign with (required; one line, at most 60 characters)
  --known-name <name>     A person or company to always anonymise (repeatable)
  --keep-topic <topic>    Keep samples about health or finance instead of dropping them (repeatable;
                          ID documents and passwords are always dropped)
  --keep-ai-drafted       Keep samples that read as AI-drafted (left out by default)
  --out <file>            Where --write saves the profile (for example private/profile.md)
  --write                 Save the profile to --out
  --force                 Overwrite an existing --out file
  --today <YYYY-MM-DD>    Date to record as built (default: today)
  -h, --help              Print this help
`;

export const TELLS_USAGE = `Usage: write-like-me tells [--write]

Print the rule list as Markdown. With --write, save it to skills/write-like-me/references/tells.md.

Options:
  --write                 Write the file and print its path
  -h, --help              Print this help
`;

export const STATS_USAGE = `Usage: write-like-me stats <file>

Print word, sentence and punctuation numbers for a draft ("-" reads stdin).

Options:
  -h, --help              Print this help
`;

export const APPROVE_USAGE = `Usage: write-like-me profile approve <file>

The "I have read it" step. Prints the profile, then sets provenance.reviewed_by_person to true
and saves the file, changing nothing else. Run it only after you have read every sample and
nothing in them gives away something private. A file that is not a valid profile is refused.

Options:
  -h, --help              Print this help
`;
