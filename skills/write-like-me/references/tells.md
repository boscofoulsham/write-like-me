# Tells

<!-- Generated from src/tells/rules.ts by `write-like-me tells --write`. Do not edit by hand. -->

Check every draft against this list before it goes out. Fix every error and every warning, then check again. Info items are worth a look but never block. If you can run code, `write-like-me check` runs the same rules.

- **error**: reads as AI to most people. Always fix.
- **warning**: probably a tell, or a break from the person's profile. Fix unless the person really writes this way.
- **info**: worth a look.

## Generic tells

### hope-this-finds-you-well (error)

"I hope this email finds you well"

- Tell: "I hope this email finds you well."
- Watch for: "I hope this email finds you well", "hope this message finds you", "trust this finds you well"
- Why: The stock opener of template and AI email. Nobody says it out loud.
- Fix: Cut it, or say something real like "Hope you're well!" or nothing at all.

### ai-vocabulary-strong (error)

Stock AI vocabulary

- Tell: "Your work is a testament to the team's dedication."
- Watch for: "delve", "tapestry", "testament to", "ever-evolving", "in today's fast-paced (world)", "navigate the complexities", "navigate the ... landscape"
- Why: Words like delve, tapestry and testament to are rare in real messages and common in AI text.
- Fix: Say the plain thing: "look at", "mix", "shows", "changing".

### em-dash (warning)

Em dash used as a dash

- Tell: "Thanks for the intro [em dash] it was really helpful."
- Why: Em dashes are the best known sign of AI text. Most people type a comma, a full stop or brackets instead. With a profile loaded this rule is silent: em-dash-never flags them when the profile says never, and a profile that allows them means the person really uses them.
- Fix: Use a comma, a full stop or brackets, or split the sentence.

### ai-vocabulary (warning)

AI-flavoured vocabulary

- Tell: "We can leverage our robust platform to elevate your workflow."
- Watch for: "game-changer", "seamless(ly)", "elevate", "unlock the (full) potential", "leverage (as a verb)", "synergy", "robust", "pivotal", "foster", "embark", "realm", "resonates with me", "cutting-edge", "transformative", "holistic", "unwavering", "meticulous", "spearhead", "harness the power"
- Why: Words like seamless, robust, leverage and elevate are corporate filler that AI reaches for.
- Fix: Use the everyday word: "smooth", "solid", "use", "improve", or cut it.

### scene-setting-opener (warning)

Opens with a general truth about the world

- Tell: "Grocery stores run on thin margins and shifts that are hard to fill."
- Why: AI often opens by setting the scene with an impersonal statement. People open with themselves or the reader.
- Fix: Start with why you are writing, in the first person.

### is-how-it-actually-happens (warning)

"X is how it actually happens"

- Tell: "Small pilots are how change actually happens."
- Why: Turning a noun into "how it actually gets done" is a grand AI framing for a simple point.
- Fix: Say plainly what the thing does.

### i-love-that (warning)

"I love that..."

- Tell: "I love that your team puts customers first."
- Why: "I love that" and "What I love about" are stock AI enthusiasm in cover notes and replies.
- Fix: Say what you want to do or why it matters to you, in plain words.

### not-just-x-but-y (warning)

"Not just X, but Y" contrast

- Tell: "It's not just a job, it's a mission."
- Why: Setting up a contrast to knock it down is one of the most common AI sentence shapes.
- Fix: Say the Y part directly.

### rhetorical-triplet (warning)

Rhetorical list of three abstract words

- Tell: "The new process brings clarity, focus and momentum."
- Why: Ending on three neat abstract words (clarity, focus and momentum) is a slogan rhythm AI loves.
- Fix: Keep the one that matters and say it concretely, or give a real example.

### colon-reveal (warning)

Colon or question reveal ("The result: ...")

- Tell: "The best part? It's completely free."
- Watch for: "The result:", "The kicker:", "The catch:", "The truth:", "The best part?", "Here's the thing:", "Here's why:", "Spoiler:", "Plot twist:", "Bottom line:"
- Why: A short teaser then a colon or question mark, then the point, is a copywriting trick AI overuses.
- Fix: Write it as one plain sentence: "It cut costs by half."

### stacked-adjectives (warning)

Stacked praise adjectives

- Tell: "You've built an incredible, innovative, mission-driven team."
- Why: Piling up praise words before one noun (incredible, innovative, mission-driven) reads as flattery from a template.
- Fix: Keep one adjective, or replace them with one specific fact.

### hedging-filler (warning)

Hedging or template filler

- Tell: "I wanted to reach out because I'm passionate about climate tech."
- Watch for: "I (just) wanted to reach out", "I'm reaching out", "it's worth noting", "needless to say", "at the end of the day", "I'd be remiss", "(please) don't hesitate to", "feel free to reach out", "I'm excited to", "I'm thrilled", "I'm passionate about"
- Why: Phrases like "I wanted to reach out" and "don't hesitate to" are padding from email templates.
- Fix: Cut the phrase and start with the point.

### just-a-quick-one (warning)

"Just a quick one"

- Tell: "Just a quick one: did you get my CV?"
- Watch for: "just a quick one", "just a quick note", "quick one:"
- Why: A stock softener that adds nothing. It reads as filler, and as AI imitating casual email.
- Fix: Start with the actual point.

### sorry-to-nag (warning)

"Sorry to nag"

- Tell: "Sorry to nag, but did you see my last email?"
- Watch for: "sorry to nag", "sorry to chase", "sorry to pester", "sorry for chasing"
- Why: A stock apology for following up. It sounds scripted and makes the message weaker.
- Fix: Just ask again, warmly, without apologising.

### just-checking-in (warning)

"Just circling back" and other follow-up filler

- Tell: "Just circling back on my last email."
- Watch for: "(just) circling back", "just checking in", "touching base", "just wanted to check in", "bumping this"
- Why: Circling back, checking in and touching base are template follow-up phrases.
- Fix: Say what you want: "Did you get a chance to look at this?"

### exclamation-overload (info)

Too many exclamation marks Only in: email, linkedin-note, linkedin-dm, post, application-answer, cover-note.

- Tell: "Thanks so much!! Can't wait!! See you soon!"
- Why: A few exclamation marks are warm. A lot of them, or "!!", reads as forced enthusiasm.
- Fix: Keep one or two where you would really raise your voice.

## Profile rules

These come from the person's voice profile, so they only apply when there is one. Each is switched on by the profile field shown. When the profile sets `punctuation.em_dashes`, the generic em-dash rule is replaced: `never` makes every em dash an error (em-dash-never), and `allowed` means the person really uses them.

### banned-phrase (error)

Phrase this person never uses. Field: `banned_phrases`.

- Tell: "Just a quick one before the weekend."
- Why: The person has said they never write this.
- Fix: Cut it or say it the way they would.

### em-dash-never (error)

Em dash, and this person never uses them. Field: `punctuation.em_dashes: never`.

- Tell: "Happy to help [em dash] send it over."
- Why: Their profile says they never use em dashes, so one is a giveaway.
- Fix: Use a comma, a full stop or brackets.

### exclamation-never (warning)

Exclamation mark, and this person never uses them. Field: `punctuation.exclamation_marks: never`.

- Tell: "Great to hear from you!"
- Why: Their profile says they never use exclamation marks.
- Fix: Use a full stop.

### semicolon-never (warning)

Semicolon, and this person never uses them. Field: `punctuation.semicolons: never`.

- Tell: "It went well; we start Monday."
- Why: Their profile says they never use semicolons.
- Fix: Use a full stop or a comma.

### emoji-never (warning)

Emoji, and this person never uses them. Field: `punctuation.emoji: never`.

- Tell: "See you there 👋"
- Why: Their profile says they never use emoji.
- Fix: Remove the emoji.

### spelling (warning)

Spelling from the other side of the Atlantic. Field: `spelling`.

- Tell: "My favorite color is gray. (for a British writer)"
- Why: The person writes British (or American) spelling. The other variety gives the draft away.
- Fix: Use the suggested spelling.

### sentence-too-long (warning)

Sentence longer than this person usually writes. Field: `sentences.max_words`.

- Tell: "A 45-word sentence for someone whose max_words is 30."
- Why: Most of their sentences are no longer than the profile's max_words (a built profile sets it so nine in ten are), so a longer one stands out. They do write the odd longer one, so this is a warning, not an error.
- Fix: Split it into two short sentences.

### we-for-i (warning)

"We" where this person says "I". Field: `person: first`.

- Tell: "We would love to join and our experience fits well. (for someone who writes as I)"
- Why: They write as themselves, so a draft that only says we and our sounds like a company.
- Fix: Write in the first person singular: I, me, my.

### third-person-self (error)

The person talks about themselves by name. Field: `name`.

- Tell: "Sam has three years of experience in growth."
- Why: People do not write "Sam is" about themselves in a message. It reads as a bio written by someone else.
- Fix: Use "I".

### lowercase-channel (info)

Capital letter in a channel where this person writes in lower case. Field: `lowercase_channels`.

- Tell: "Sounds good, see you at 7 (in a lower-case DM)"
- Why: They write this channel in lower case, so capitals look formal.
- Fix: Lower-case the start of the sentence.

### channel-too-long (warning)

Longer than this person's limit for the channel. Field: `channels.<channel>.max_words, max_chars`.

- Tell: "A 400 character LinkedIn note."
- Why: The channel has a word or character limit in the profile (a LinkedIn note has a hard 300 character cap).
- Fix: Cut it to the limit. Drop the least important sentence first.

### greeting (info)

Greeting differs from this person's usual one. Field: `channels.<channel>.greeting`.

- Tell: "Dear Max, (for someone who always writes Hey Max,)"
- Why: They usually open this channel a set way.
- Fix: Use their usual greeting, unless the situation needs something else.

### sign-off (info)

Sign-off differs from this person's usual one. Field: `channels.<channel>.sign_off`.

- Tell: "Best regards, Sam (for someone who signs off Thanks, Sam)"
- Why: They usually sign off this channel a set way.
- Fix: Use their usual sign-off.
