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
  --json, --sarif         Short for --format json and --format sarif
  --fail-on <level>       error (default), warning, info or none
  -h, --help              Print this help
`;

export const FACTS_USAGE = `Usage: write-like-me facts <draft-file> --source <name>=<file> [--source ...] [options]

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
`;

export const PROFILE_USAGE = `Usage: write-like-me profile <validate|build|approve> [options]

  validate <file...>      Parse each profile file and print OK or the problems
  build                   Build a draft profile from your own writing
  approve <file>          Print a profile, then mark it as read by you

Run "write-like-me profile <command> --help" for details.
`;

export const VALIDATE_USAGE = `Usage: write-like-me profile validate <file...>

Parse each profile and print OK, or the readable problems. Exit 1 if any is invalid.
Also warns (without failing) about links (defanged ones such as hxxps://evil[.]example too),
email addresses, phone numbers, payment wording or numbers, instructions to an AI and hidden
characters (tag, private-use, bidi or format characters, shown as \\u escapes) anywhere in the
profile (samples and pairs: links, email addresses, payment numbers, instructions and hidden
characters only). The body is read line by line and paragraph by paragraph, and table cells
one by one.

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
nothing in them gives away something private. A file that is not a valid profile is refused,
and so is one whose register is still the placeholder: replace it with a few words on your tone
first. Run it yourself: an agent must never run it for you. Links, contact details, payment
wording, instructions to an AI and hidden characters in the profile are listed as warnings
first. Hidden characters (tag, private-use, bidi or format characters) and control characters
are printed as \\u escapes, never passed to the terminal or left out.

Options:
  -h, --help              Print this help
`;
