// Word tables for the marks that start a message pasted into a request (splitPasted in sources.ts, which documents
// the split). Entries are regex source for anyOf (a space is a gap); sources.ts builds the line patterns from them.

/** Words that name a message: "her email", "Message from Lena:", "message below". */
export const MESSAGE_NOUNS: readonly string[] = ["message", "email", "e-mail", "dm", "text", "note", "reply", "thread"];

/** What a reply intro may name ("reply to her post", "here's the comment"): a message, a post or a comment. */
export const INTRO_NOUNS: readonly string[] = [...MESSAGE_NOUNS, "post", "comment"];

/** What a line naming the message may name ("Lena's letter", "the invoice below"): a message, a letter or an invoice. */
export const LINE_NOUNS: readonly string[] = [...MESSAGE_NOUNS, "letter", "invoice"];

/** Verbs of a reply intro: "reply to this:", "respond to her email below:", "answering the following:". */
export const REPLY_VERBS: readonly string[] = ["reply", "respond", "answer"];

/** Whose message a reply intro names: "reply to her email", "respond to the message". */
export const INTRO_OWNERS: readonly string[] = ["the", "his", "her", "their", "this", "that"];

/** What may follow "reply to <whose> <message>": "reply to this email", "respond to her note below". */
export const REPLY_TAILS: readonly string[] = ["message", "email", "e-mail", "note", "dm", "text", "below"];

/** Words after "here's" that start naming a message: "here's the email:", "here is what she said:". */
export const HERES_OPENERS: readonly string[] = ["the", "her", "his", "their", "my", "a", "what"];

/** What may end "here's the ...:": a message, or what was written ("here's what she wrote:"). */
export const HERES_ENDINGS: readonly string[] = [...INTRO_NOUNS, "wrote", "said", "sent"];

/** Words after a message noun that say it follows: "email below:", "message pasted:". */
export const BELOW_WORDS: readonly string[] = ["below", "pasted", "follows"];

/** Words after "pasted" in an intro: "pasted below:", "pasted email:". */
export const PASTED_WORDS: readonly string[] = ["below", "message", "email", "text"];

/** Someone else's words: "she wrote:", "they said:". */
export const THIRD_PERSON: readonly string[] = ["she", "he", "they"];
export const SAID_WORDS: readonly string[] = ["wrote", "said", "says", "sent"];

/** Words before a message noun that say which one: "her latest email", "the original message". */
export const MESSAGE_AGES: readonly string[] = ["latest", "last", "original", "new", "full"];

/** What a named sender did, before a colon: "Lena emailed:", "Lena Marsh sent me this:". */
export const SENDER_VERBS: readonly string[] = ["e-?mailed", "said", "says", "wrote", "writes", "messaged", "texted", "sent(?: (?:me|us|this))?"];

/** Weekday stems ("Mon" + "day") and months: a capitalised word after "From" that is a date, not a sender. */
export const WEEKDAY_STEMS: readonly string[] = ["Mon", "Tues", "Wednes", "Thurs", "Fri", "Satur", "Sun"];
export const MONTHS: readonly string[] = [
  "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December",
];

/** Mail header fields that start a pasted header block ("From:", "Subject:"). */
export const HEADER_FIELDS: readonly string[] = ["from", "sent", "date", "to", "cc", "subject"];

/** Greetings that open a pasted message ("Hi Bosco,", "DEAR MS MARSH,"): case as written. */
export const GREETINGS: readonly string[] = ["[Hh]i", "[Hh]ello", "[Dd]ear", "[Hh]ey", "[Hh]iya", "HI", "HELLO", "DEAR", "HEY"];

/** Greetings in lower case ("hey bosco, please ..."). */
export const LOWER_GREETINGS: readonly string[] = ["hi", "hello", "hey", "hiya", "dear"];

/** Capitalised words that are not a sender before "Name, please ...": an assistant, a greeting or a common opener. */
export const NOT_ASK_NAMES: readonly string[] = [
  "Claude", "ChatGPT", "Gemini", "Copilot", "Assistant", "AI", "Agent", "Bot", "Siri", "Alexa", "Hi", "Hey", "Hello",
  "Dear", "Thanks", "Thank", "Please", "Ok", "Okay", "So", "Also", "And", "But", "Yes", "No", "Sure", "Right", "As", "If",
  "When", "Then", "Now", "Again", "Sorry",
];

/** An ask after "Name, ": "Bosco, please send ...", "Bosco, could you ...". Case as written. */
export const ASK_OPENERS: readonly string[] = [
  "[Pp]lease", "[Pp]ls", "[Cc]ould you", "[Cc]an you", "[Ww]ould you", "[Ww]ill you", "[Kk]indly", "[Qq]uick one",
  "[Jj]ust checking", "[Ff]ollowing up",
];

/** Words before a time that name a slot, not a Slack sender ("Lunch 12:30", "Call at 3pm"). Case as written. */
export const SLOT_WORDS: readonly string[] = [
  "Lunch", "Dinner", "Breakfast", "Call", "Meeting", "Standup", "Stand-up", "Start", "Starts", "End", "Ends", "Doors",
  "Today", "Tomorrow", "Tonight", "Arrive", "Arrival", "Leave", "Pickup", "Kickoff", "Kick-off", "At", "From", "Until",
  "Till", "Before", "After", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun", "Monday", "Tuesday", "Wednesday",
  "Thursday", "Friday", "Saturday", "Sunday", "Back", "Free", "Busy", "Done", "Sent", "Landing", "Lands", "Train",
  "Flight",
];
