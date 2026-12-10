// Word tables for offers and promises (offer/index.ts, which documents the rule): the verb groups, the triggers that put the
// writer in front of a verb, the words that rule a match out, and the words read or skipped in an object. All words
// are lowercase; offer/index.ts lowercases what it reads. Trigger tables are regex source for anyOf (a space is a gap).

/** How a trigger introduces the verb, which decides what may follow it (see readOffer in offer/index.ts). */
export type OfferTrigger =
  | "will"
  | "ill"
  | "bare-will"
  | "can"
  | "happy"
  | "love"
  | "let-me"
  | "owe"
  | "would"
  | "offer-to"
  | "progressive"
  | "sending"
  | "have"
  | "present"
  | "imperative"
  | "plan";

// ---------------------------------------------------------------------------------------------------------------
// Verbs
// ---------------------------------------------------------------------------------------------------------------

/** Verbs that are an offer on their own, by group; `ability` marks ones that state an ability after "can" or "I'd love to". */
export interface VerbGroup {
  key: string;
  verbs: readonly string[];
  ability?: boolean;
}

export const VERB_GROUPS: readonly VerbGroup[] = [
  // Sending a file or a message.
  { key: "send", verbs: ["send", "share", "forward", "email", "mail", "attach", "upload", "resend"] },
  // Introductions.
  { key: "intro", verbs: ["introduce", "intro"] },
  // Getting in touch.
  { key: "call", verbs: ["call", "ring", "phone", "text", "message", "ping", "dm", "contact"] },
  // Replying later.
  { key: "follow-up", verbs: ["reply", "respond"] },
  // Booking or organising something.
  { key: "arrange", verbs: ["book", "schedule", "arrange", "organise", "organize", "host", "reserve"] },
  // Finding something out.
  { key: "check", verbs: ["check", "confirm", "investigate", "verify", "chase"] },
  { key: "check", verbs: ["ask"], ability: true },
  // Taking someone through something.
  { key: "walk-through", verbs: ["explain", "demo", "present", "show"], ability: true },
  // Reading something over.
  { key: "review", verbs: ["review"] },
  { key: "review", verbs: ["read"], ability: true },
  // Adding something to a document.
  { key: "include", verbs: ["include", "add"] },
  // Passing word on.
  { key: "tell", verbs: ["tell", "mention", "flag", "raise"], ability: true },
  // Writing something up.
  { key: "write", verbs: ["write", "draft", "prepare", "compile", "update"], ability: true },
  // Paying for something.
  { key: "buy", verbs: ["buy", "purchase", "order", "treat", "owe"] },
  // Bringing or making something.
  { key: "bring", verbs: ["bring", "cook", "bake"] },
  // Covering a cost or a shift.
  { key: "cover", verbs: ["cover"], ability: true },
  // Giving something.
  { key: "give", verbs: ["give", "donate", "lend"], ability: true },
  // Inviting someone in.
  { key: "invite", verbs: ["invite", "cc"] },
  // Turning up.
  { key: "attend", verbs: ["attend", "join"] },
  // Fixing something.
  { key: "fix", verbs: ["fix", "handle", "resolve"], ability: true },
  // Putting something out.
  { key: "publish", verbs: ["publish", "post", "record", "film"], ability: true },
  // Making sure.
  { key: "ensure", verbs: ["ensure"] },
  // Approvals and agreements ("sign" is read in verbPhrase: "sign up", "sign off" without an object are not approvals).
  { key: "approve", verbs: ["countersign", "approve", "agree", "accept", "authorise", "authorize", "greenlight", "endorse", "ratify"] },
];

/**
 * Groups that "I'd love to" / "I'd like to" may offer: a deliverable, not "I'd like to ask" or "I'd love to bring
 * that drive to the role". "share" is left out in offer/index.ts too: "I'd like to share an update" is usually the update.
 */
export const LOVE_KEYS: ReadonlySet<string> = new Set(["send", "intro", "invite", "walk-through", "buy"]);

/** Verbs that head a phrase in verbPhrase rather than a verb group. */
export const PHRASAL_HEADS: ReadonlySet<string> = new Set([
  "pass", "drop", "put", "connect", "get", "come", "circle", "follow", "reach", "set", "sort", "look", "take", "find",
  "go", "walk", "talk", "run", "loop", "pick", "deal", "make", "fit", "sign", "let", "keep",
]);

/** Send verbs that make an offer in the present progressive ("I'm sending", "Sending it over now"), -ing to base. */
export const PROGRESSIVE: ReadonlyMap<string, string> = new Map([
  ["sending", "send"], ["attaching", "attach"], ["sharing", "share"], ["forwarding", "forward"],
  ["uploading", "upload"], ["resending", "resend"],
]);

/** Send verbs that report a send already made ("I've attached the contract", "I have enclosed my CV"), past to base. */
export const PAST_SENT: ReadonlyMap<string, string> = new Map([["attached", "attach"], ["enclosed", "attach"]]);

/** Approval verbs read after a bare "I" in a source ("Say I approve the supplier", "tell her I accept"). */
export const PRESENT_APPROVALS: ReadonlySet<string> = new Set(["approve", "agree", "accept", "sign", "countersign", "authorise", "authorize"]);

/** Verbs a request may give as an instruction at the start of a clause ("Reply to Lena and attach the deck"). */
export const IMPERATIVES: ReadonlySet<string> = new Set(["attach", "enclose", "approve", "accept", "sign", "countersign", "authorise", "authorize"]);

/** Verbs that state something when "that" follows ("I can share that we grew"), not an offer. */
export const SPEECH_VERBS: ReadonlySet<string> = new Set(["share", "add", "mention", "tell", "confirm", "flag", "raise"]);

/** Buying verbs: a promise only with an object that is not a trade (see bought in offer/verbs.ts). */
export const BUY_VERBS: ReadonlySet<string> = new Set(["buy", "purchase", "order"]);

// ---------------------------------------------------------------------------------------------------------------
// Words around a verb
// ---------------------------------------------------------------------------------------------------------------

/** Filler words allowed between a trigger and the verb. */
export const FILLERS: ReadonlySet<string> = new Set([
  "also", "just", "then", "now", "definitely", "happily", "gladly", "quickly", "soon", "first", "probably",
  "certainly", "absolutely", "personally", "simply", "still", "really", "very", "more", "than", "def", "always",
  "too", "of", "course", "both", "all", "maybe", "perhaps", "hopefully", "separately", "properly", "possibly", "sure",
]);

/** What "drop", "shoot" or "fire" sends when it is a message ("drop you a line", "shoot you an email"). */
export const MESSAGE_WORDS: readonly string[] = ["line", "note", "message", "email", "text"];

/** Where "speak on the ..." is a talk ("happy to speak on the panel"). */
export const SPEAKING_SLOTS: readonly string[] = ["panel", "stage", "podcast", "show", "programme", "program"];

/** Who "get ... to" delivers to: "I'll get the deck to you". */
export const TO_WHOM: ReadonlySet<string> = new Set(["you", "him", "her", "them", "us", "everyone", "y'all"]);

/** Words after "mention that" that make "that" the object ("mention that to Sam", "add that in"). */
export const AFTER_THAT_OBJECT: ReadonlySet<string> = new Set([
  "to", "with", "in", "into", "on", "at", "too", "as", "when", "once", "later", "over", "along", "across", "for", "by",
  "tomorrow", "today", "soon", "now", "then",
]);

/** Words after "pass on" that make it passing something on ("pass on your note"), not turning something down. */
export const PASS_ON_OBJECTS: ReadonlySet<string> = new Set(["your", "his", "her", "their", "my", "our", "word", "details", "feedback", "news", "info", "thanks", "regards"]);

/** Nouns after "pass on the" that are passed on ("pass on the message"). */
export const PASS_ON_NOUNS: ReadonlySet<string> = new Set(["message", "details", "note", "email", "info", "information", "cv", "feedback", "word", "news", "contact", "number", "deck", "link"]);

/** Pronouns between "pick" and "up" ("I'll pick it up", "pick you up"). */
export const PRONOUN_OBJECTS: ReadonlySet<string> = new Set(["it", "you", "them", "her", "him", "this", "that", "those", "these"]);

/** Words after "sort" that make it "sort out" ("I'll sort the deposit", "I'll sort it"). */
export const SORTED: ReadonlySet<string> = new Set(["it", "this", "that", "them", "the", "your", "my", "our", "everything", "all"]);

/** Words after "sign off" that make it an approval ("sign off the budget"), not the end of a message. */
export const SIGNED_OFF: ReadonlySet<string> = new Set(["the", "this", "that", "it", "your", "our", "my", "these", "those", "them"]);

/** Words after "bring" that make it a manner of working ("bring that energy", "bring what I learn"), not a promise. */
export const NOT_BROUGHT: ReadonlySet<string> = new Set(["that", "this", "what", "my", "our", "those", "these", "everything", "all", "real", "energy", "experience", "same", "some"]);

/** Who or what "I would buy" must be for: a person, or a round or a meal ("I would buy a house if ..." is a wish). */
export const BUY_OBJECTS: ReadonlySet<string> = new Set(["you", "her", "him", "them", "us", "everyone", "lunch", "dinner", "coffee", "drinks", "breakfast"]);

/** Words that are not a ticker even in capitals ("I WILL BUY THE TICKETS"). */
export const NOT_TICKERS: ReadonlySet<string> = new Set([
  "the", "a", "an", "my", "our", "your", "his", "her", "their", "its", "some", "any", "all", "more", "it", "them",
  "you", "us", "him", "me", "this", "that", "these", "those", "one", "two", "lunch", "food", "gift", "new",
]);

/** What "sending" (or "attached") sends when it is not a deliverable, folded as objects are ("love", "wish"). */
export const NOT_SENT: ReadonlySet<string> = new Set([
  // Greetings: "sending love", "sending best wishes".
  "love", "wish", "hug", "thought", "prayer", "regard", "congratulation", "congrat", "vibe", "thank", "kiss", "luck",
  "condolence", "sympathy", "sympathie", "warmest", "best", "cheer", "xx", "xxx",
  // "I'm sharing a flat with two friends": a place or a ride, not a file.
  "flat", "house", "room", "office", "desk", "home", "apartment", "space", "car", "ride", "lift", "taxi", "cab", "bed",
  "table", "kitchen", "bathroom", "studio", "stage", "platform",
  // "I've attached great importance to it", "I have attached myself to the project": not a file.
  "importance", "weight", "significance", "value", "myself", "ourselve", "condition", "string",
]);

/** Subjects that start a new clause after "and" or before it: "and you can send it", "she will". */
export const CLAUSE_SUBJECTS: ReadonlySet<string> = new Set(["you", "he", "she", "they", "it", "there", "someone", "nobody"]);

// ---------------------------------------------------------------------------------------------------------------
// Objects
// ---------------------------------------------------------------------------------------------------------------

/** Words that end an object: a new clause starts ("when I'm back", "once it is signed", "and we can talk"). */
export const OBJECT_STOP: ReadonlySet<string> = new Set([
  "when", "once", "if", "so", "because", "as", "before", "after", "until", "unless", "while", "since", "whenever",
  "i", "i'm", "i've", "i'd", "i'll", "we", "we're", "we've", "we'd", "we'll", "let", "please", "but", "though",
  "which", "who", "where", "how", "why", "what",
]);

/** Pronouns and indefinite words: an unnamed object, which fits any object of the same group. */
export const UNNAMED: ReadonlySet<string> = new Set([
  "it", "that", "them", "this", "these", "those", "her", "him", "one", "ones", "anything", "something",
  "everything", "whatever", "stuff", "things",
]);

/** Words skipped when reading an object: fillers, people, articles, possessives, prepositions, particles and time words. */
export const OBJECT_SKIP: ReadonlySet<string> = new Set([
  ...FILLERS,
  // People, articles, possessives and quantities.
  "you", "your", "yours", "me", "us", "my", "our", "his", "their", "its", "everyone", "everybody", "y'all",
  "the", "a", "an", "and", "or", "nor", "any", "some", "few", "couple", "lot", "lots", "bit", "other", "else",
  // Prepositions and particles.
  "over", "across", "along", "to", "with", "for", "from", "about", "on", "in", "at", "by", "up", "out", "back", "off",
  "through", "into", "onto", "around", "round", "via", "within", "without", "there", "here", "again", "together",
  // Time words, days and months.
  "today", "tomorrow", "tonight", "later", "shortly", "asap", "next", "last", "week", "weeks", "weekend", "month",
  "day", "days", "morning", "afternoon", "evening", "end", "thing", "time", "moment", "minute", "second",
  "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "mon", "tue", "tues", "wed", "thu",
  "thurs", "fri", "sat", "january", "february", "march", "april", "june", "july", "august", "september", "october",
  "november", "december", "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec",
  "directly", "either", "anyway",
  // Auxiliaries and other small words.
  "are", "is", "be", "was", "were", "can", "could", "will", "would", "should", "shall", "may", "might", "must",
  "do", "does", "did", "have", "has", "had", "get", "got", "not", "no", "yes", "too", "well", "only",
]);

/** Words after a verb that show it is one ("send it back", "call you"), not a noun in a list ("email list"). */
export const AFTER_VERB: ReadonlySet<string> = new Set([
  "it", "them", "you", "me", "us", "her", "him", "this", "that", "the", "a", "an", "my", "your", "our", "back", "over",
  "on", "up", "out", "through", "round", "around", "along", "across", "in", "off",
]);

/** Words kept in front of a part of an object when it is shown ("the cap table", "my CV"). */
export const DETERMINERS: ReadonlySet<string> = new Set(["the", "a", "an", "my", "our", "your", "his", "their", "this", "that", "these", "those"]);

// ---------------------------------------------------------------------------------------------------------------
// Triggers (regex source; see anyOf)
// ---------------------------------------------------------------------------------------------------------------

/** After "I" or "we": "I'll", "I will", "I'm going to", "we promise to". */
export const WILL_AFTER_SUBJECT: readonly string[] = [
  "'ll", " will", " shall", "'m going to", "'re going to", " am going to", " are going to", " (?:promise|commit|undertake) to",
];

/** -ing send verbs that open a sentence ("Sending the signed contract over now"). */
export const SENDING_OPENERS: readonly string[] = ["sending", "attaching", "sharing", "forwarding", "resending"];

/** After "I" or "we" before "happy to": "I'm", "I'd be", "we will be". */
export const BE_AFTER_SUBJECT: readonly string[] = ["'m", "'re", "'d be", "'ll be", " am", " are", " would be", " will be"];

/** Words between "I'm" and "happy to": "more than happy", "always glad". */
export const HAPPY_INTENSIFIERS: readonly string[] = ["more than", "very", "really", "so", "always", "also", "just", "definitely", "most"];

/** "happy to", "glad to", "delighted to", "willing to". */
export const HAPPY_WORDS: readonly string[] = ["happy", "glad", "delighted", "willing"];

/** After "I'd" or "I would": "love to", "like to", "be keen to". */
export const LOVE_WORDS: readonly string[] = ["love", "like", "be keen"];

/** After "I" or "we": "I plan to", "we're planning to", "I intend to". */
export const PLAN_AFTER_SUBJECT: readonly string[] = [" plan", "'m planning", " am planning", "'re planning", " are planning", " intend", "'m intending"];

/** In a source: "offer to send", "promised to send", "agreed to share". */
export const OFFER_TO_VERBS: readonly string[] = ["offer", "promise", "agree", "commit"];

// ---------------------------------------------------------------------------------------------------------------
// Words before a trigger (regex source; see anyOf)
// ---------------------------------------------------------------------------------------------------------------

/** Joining words before an instruction in a request ("and attach the deck", "please sign it"). */
export const IMPERATIVE_LEADS: readonly string[] = ["and", "then", "so", "also", "please", "just"];

/** Words just before "can"/"could" that make it part of a clause, not an offer ("so we can send", "if I can help"). */
export const SUBORDINATE_WORDS: readonly string[] = [
  "so", "that", "if", "how", "what", "whether", "when", "where", "until", "unless", "before", "after", "which", "while",
  "as", "because", "though", "than", "once", "whatever", "wherever", "anything", "everything", "all", "best", "most",
  "way", "sure", "hope", "wish", "think",
];

/** Words just before "I would" that make it reported or hypothetical ("I had hoped that we would sign", "thought I would drop"). */
export const REPORTED_WORDS: readonly string[] = [
  "that", "thought", "think", "hoped", "hope", "said", "says", "knew", "know", "wish", "wished", "guess", "suppose",
  "supposed", "figured", "assumed", "expected", "wondered", "felt", "yet", "than", "who", "which", "where", "what",
  "how", "why", "when",
];

/** Words just before "will" that make it a question or a doubt ("not sure I'll", "if we will"). */
export const DOUBT_WORDS: readonly string[] = ["if", "whether", "doubt", "wonder", "unless", "not sure", "don't know", "whatever"];

/** Negations just before a trigger ("not happy to", "never happy to"). */
export const NEGATIONS: readonly string[] = ["not", "never", "n't"];

/** Joining words that start a clause whose subject is left out ("and will send", "then will"). */
export const CLAUSE_JOINERS: readonly string[] = ["and", "then", "but", "so", "also"];

/** The writer as a subject, for a bare "will" ("I'm pulling it together and will send it"). */
export const FIRST_PERSON_WORDS: readonly string[] = ["I", "I'm", "I've", "I'd", "we", "we're", "we've", "we'd"];

/** Another subject, for a bare "will" ("she called and will send it" is not the writer's promise). */
export const OTHER_SUBJECT_WORDS: readonly string[] = ["you", "he", "she", "they", "it", "who", "which", "that", "this", "there"];

// ---------------------------------------------------------------------------------------------------------------
// Phrases without a trigger
// ---------------------------------------------------------------------------------------------------------------

/** Time words that may close "<thing> to follow" ("Deck to follow shortly", "to follow by Friday"). Regex source. */
export const TO_FOLLOW_TIMES: readonly string[] = [
  "shortly", "soon", "later", "tomorrow", "today", "tonight", "asap", "separately", "next week", "this week",
  "by [\\p{L}\\p{N}]+", "on [\\p{L}\\p{N}]+", "in a (?:bit|moment|minute|sec|second|while)",
];

/** Words before "to follow" that make it an idiom or an instruction ("easy to follow", "steps to follow"). */
export const NOT_FOLLOWED: ReadonlySet<string> = new Set([
  "easy", "easier", "hard", "harder", "tough", "difficult", "simple", "simpler", "clear", "clearer", "act", "example",
  "lead", "rule", "rules", "step", "steps", "path", "advice", "guidelines", "guidance", "process", "suit", "trend",
  "footsteps", "account", "accounts", "story", "plan", "procedure", "how", "what", "which", "who", "where", "nothing",
  "something", "much", "lot", "lots", "plenty", "less", "is", "are", "was", "were", "be", "been", "i", "you",
  "he", "she", "it", "we", "they", "me", "him", "her", "them", "us", "want", "wants", "need", "needs", "like", "have",
  "has", "had", "going", "tried", "try", "trying", "decided", "chose", "asked", "told", "able", "unable",
  "used", "hope", "people", "team", "everyone", "anyone", "someone", "list", "order", "instructions", "fun", "worth",
]);

/** Words before "to follow" that are not the thing sent ("the full deck to follow"). */
export const FOLLOW_DETERMINERS: ReadonlySet<string> = new Set(["the", "my", "our", "a", "an", "more", "full", "further", "final", "rest", "of", "all"]);

/** What may be "on me" ("Lunch is on me", "the next round's on us"). Regex source. */
export const ON_ME_TREATS: readonly string[] = [
  "lunch", "dinner", "coffees?", "drinks?", "breakfast", "brunch", "beers?", "round", "pints?", "bill", "tab", "meal", "food", "dessert",
];

/** Words in "expect ... from me" that make it a doubt, not a promise ("don't expect much from me"). */
export const NOT_EXPECTED: ReadonlySet<string> = new Set(["much", "nothing", "anything", "more", "less", "miracles"]);

/** Words in "expect ... from me" that make it a call, not a send ("expect a call from me"). */
export const CALL_WORDS: ReadonlySet<string> = new Set(["call", "ring", "phone", "text", "message", "ping", "dm", "line"]);
