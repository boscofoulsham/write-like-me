// Word lists shared by the claim extractor and the normaliser.
// Everything here is lowercase; callers lowercase before looking anything up.

/**
 * Words that are capitalised for grammatical reasons (sentence starts, greetings, sign-offs, "I") or are generic
 * enough that they never name a specific person, company, place or product. A capitalised word in this list never
 * becomes a proper-noun claim, and it breaks a run of capitalised words into separate names.
 */
export const STOPWORDS: ReadonlySet<string> = new Set([
  // Pronouns and contractions.
  "i", "i'm", "i've", "i'd", "i'll", "me", "my", "mine", "myself",
  "we", "we're", "we've", "we'd", "we'll", "us", "our", "ours",
  "you", "you're", "you've", "you'd", "you'll", "your", "yours",
  "he", "he's", "he'd", "he'll", "him", "his", "she", "she's", "she'd", "she'll", "her", "hers",
  "they", "they're", "they've", "they'd", "they'll", "them", "their", "theirs",
  "it", "it's", "its", "this", "that", "that's", "these", "those", "there", "there's", "here", "here's",
  "what", "what's", "who", "who's", "whom", "whose", "which", "where", "where's", "when", "why", "how", "how's",
  "let's", "everyone", "everybody", "anyone", "someone", "nobody", "something", "anything", "everything",
  // Articles, determiners, conjunctions, prepositions and adverbs that start sentences.
  "a", "an", "the", "and", "but", "or", "nor", "so", "yet", "if", "then", "than", "because", "though", "although",
  "as", "at", "in", "on", "of", "for", "to", "from", "with", "without", "by", "about", "after", "before", "since",
  "until", "into", "over", "under", "between", "during", "through", "also", "just", "only", "even", "still", "all",
  "any", "some", "each", "every", "both", "either", "neither", "no", "not", "none", "many", "much", "more", "most",
  "few", "several", "other", "another", "such", "own", "same", "very", "too", "quite", "really", "actually",
  "maybe", "perhaps", "please", "yes", "yeah", "yep", "nope", "ok", "okay", "now", "again", "already", "always",
  "never", "often", "sometimes", "usually", "anyway", "otherwise", "however", "instead", "meanwhile", "finally",
  "first", "firstly", "second", "secondly", "next", "last", "lastly", "plus", "while", "whilst", "once", "unless",
  // Auxiliaries and verbs that commonly open a sentence in a message.
  "is", "are", "was", "were", "be", "been", "being", "am", "do", "does", "did", "done", "don't", "didn't",
  "have", "has", "had", "having", "can", "can't", "could", "couldn't", "will", "won't", "would", "wouldn't",
  "shall", "should", "may", "might", "must", "let", "hope", "hoping", "looking", "wanted", "want", "wanting",
  "thought", "thinking", "saw", "noticed", "came", "reaching", "writing", "following", "attached", "sending",
  "sharing", "speak", "talk", "chat", "catch", "see", "soon", "later", "keep", "feel", "free", "shout", "know",
  "loved", "love", "enjoyed", "congrats", "congratulations", "welcome", "well", "oh", "ah", "wow", "haha",
  // Adjectives and interjections that open a sentence.
  "happy", "glad", "excited", "keen", "sure", "great", "good", "lovely", "nice", "brilliant", "amazing", "awesome",
  "perfect", "fantastic", "wonderful", "sorry", "quick", "short", "fair", "honestly", "totally", "absolutely",
  "definitely", "certainly", "obviously", "interesting", "exciting", "huge", "big", "small", "new",
  // Greetings and sign-offs.
  "hi", "hey", "hello", "dear", "hiya", "heya", "howdy", "yo", "morning", "afternoon", "evening", "thanks", "thank",
  "cheers", "best", "regards", "kind", "warm", "warmest", "warmly", "sincerely", "faithfully", "respectfully",
  "team", "folks", "guys", "friends", "all", "both", "ps", "pps", "nb", "re", "fwd", "fw", "subject", "note",
  "update", "hiring", "manager", "recruiter", "sir", "madam",
  // Titles (stripped so that "Dr Smith" is checked as "Smith").
  "mr", "mrs", "ms", "miss", "mx", "dr", "prof",
  // Days and months (these are date claims, never proper nouns).
  "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
  "mondays", "tuesdays", "wednesdays", "thursdays", "fridays", "saturdays", "sundays",
  "january", "february", "march", "april", "june", "july", "august", "september", "october", "november", "december",
  // Generic acronyms and metric names that never identify anyone.
  "ai", "cv", "fyi", "asap", "btw", "eta", "eod", "eow", "tbc", "tbd", "rsvp", "faq", "ceo", "cto", "coo", "cfo",
  "cmo", "cpo", "vp", "hr", "pr", "url", "api", "mvp", "kpi", "kpis", "okr", "okrs", "roi", "arr", "mrr", "gmv",
  "cac", "ltv", "yoy", "mom", "saas", "b2b", "b2c", "tl", "dr", "imo", "imho", "lol", "pm", "am", "dm", "dms",
  "q", "pdf", "doc", "docx", "ppt", "pptx", "csv", "png", "jpg", "jpeg", "gif", "md", "txt", "zip",
]);

/** Lowercase words that may sit inside a multiword name: "University of Oxford", "Ludwig van Beethoven". */
export const NAME_CONNECTORS: ReadonlySet<string> = new Set([
  "of", "the", "de", "du", "da", "di", "del", "della", "van", "von", "der", "den", "la", "le", "y", "upon", "on",
]);

/** Abbreviations whose full stop does not end a sentence. */
export const ABBREVIATIONS: ReadonlySet<string> = new Set([
  "e.g", "eg", "i.e", "ie", "etc", "vs", "v", "mr", "mrs", "ms", "dr", "st", "prof", "approx", "incl", "no",
  "cf", "ca", "c", "inc", "ltd", "co", "corp", "jr", "sr", "dept", "est",
]);

/** Verbs that, after a capitalised sentence-start word, show that the word is a person: "Max suggested I ...". */
export const PERSON_VERBS_AFTER_NAME =
  /^[ \t]+(?:suggested|mentioned|said|says|told|introduced|recommended|asked|thought|reckons|reckoned|and[ \t]+I\b)/;

/** Number words, small to large. Values for the words in the number-word grammar. */
export const NUMBER_WORDS: ReadonlyMap<string, number> = new Map([
  ["zero", 0], ["one", 1], ["two", 2], ["three", 3], ["four", 4], ["five", 5], ["six", 6], ["seven", 7],
  ["eight", 8], ["nine", 9], ["ten", 10], ["eleven", 11], ["twelve", 12], ["thirteen", 13], ["fourteen", 14],
  ["fifteen", 15], ["sixteen", 16], ["seventeen", 17], ["eighteen", 18], ["nineteen", 19], ["twenty", 20],
  ["thirty", 30], ["forty", 40], ["fifty", 50], ["sixty", 60], ["seventy", 70], ["eighty", 80], ["ninety", 90],
]);

export const MAGNITUDE_WORDS: ReadonlyMap<string, number> = new Map([
  ["hundred", 100], ["thousand", 1e3], ["million", 1e6], ["billion", 1e9], ["trillion", 1e12],
]);

/** Ordinal words used in rank claims ("came second"). */
export const ORDINAL_WORDS: ReadonlyMap<string, number> = new Map([
  ["first", 1], ["second", 2], ["third", 3], ["fourth", 4], ["fifth", 5],
  ["1st", 1], ["2nd", 2], ["3rd", 3], ["4th", 4], ["5th", 5],
]);

/** Multiplier verbs ("we doubled revenue"). */
export const MULTIPLIER_VERBS: ReadonlyMap<string, number> = new Map([
  ["doubled", 2], ["doubling", 2], ["tripled", 3], ["tripling", 3], ["trebled", 3], ["quadrupled", 4],
  ["quadrupling", 4],
]);

/** Letters that may follow digits directly and still leave a numeric claim (units, magnitudes, ordinals). */
export const NUMBER_UNIT_SUFFIXES: ReadonlySet<string> = new Set([
  "k", "m", "mn", "bn", "b", "st", "nd", "rd", "th", "s", "km", "kg", "g", "mg", "mi", "min", "mins", "hr", "hrs",
  "h", "sec", "secs", "ms", "gb", "mb", "tb", "kb", "ft", "cm", "mm", "ml", "l", "yo", "yrs", "wks", "p", "pc",
  "x", "am", "pm", "kw", "mw",
]);

/**
 * Weekday names to 0 (Sunday) .. 6 (Saturday), matching Date.prototype.getUTCDay. The short forms ("thu", "sat") are
 * only read as weekdays right before a dated day ("Sat 14 Jan"); see extract/dates.ts.
 */
export const WEEKDAYS: ReadonlyMap<string, number> = new Map([
  ["sunday", 0], ["monday", 1], ["tuesday", 2], ["wednesday", 3], ["thursday", 4], ["friday", 5], ["saturday", 6],
  ["sun", 0], ["mon", 1], ["tue", 2], ["wed", 3], ["thu", 4], ["thur", 4], ["fri", 5], ["sat", 6],
]);

/** Top-level domains accepted for bare domains (no scheme). Kept short so file names like README.md stay out. */
export const URL_TLDS =
  "com|org|net|io|ai|app|dev|co|uk|us|me|tech|xyz|gg|ly|so|to|fm|tv|info|biz|eu|de|fr|es|nl|ie|ca|au|nz|edu|gov|" +
  "ac|page|site|link|studio|design|blog|news|online|store|shop|cloud|health|club|vc|fund|careers|jobs|work|email";
