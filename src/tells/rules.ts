// The tell rules. Generic rules catch text that reads as AI to most people; profile rules catch text that breaks
// this person's own habits. Every regex is linear time (see text.ts for the conventions). why and fix are plain
// British English, short, and are shown to the writer as instructions.
import type { Rule, RuleContext, RuleHit, Severity } from "../types.ts";
import type { VoiceProfile } from "../profile/schema.ts";
import { FIRST_PLURAL, FIRST_SINGULAR, dashHits } from "./stats.ts";
import { countWords } from "../text/sentences.ts";
import { FOR_AMERICAN, FOR_BRITISH } from "../text/spelling.ts";
import {
  MAX_HITS_PER_RULE,
  around,
  bodyStart,
  escapeRegex,
  findAll,
  isSentenceInitial,
  phraseRegex,
  prepare,
  sentenceWords,
  type Prepared,
  type Span,
  type WordToken,
} from "./text.ts";

/** A rule with a short example of the tell, used by the catalogue. */
export interface TellRule extends Rule {
  example: string;
  /** The words or phrases the rule looks for, listed in the catalogue so an agent with no code can check by eye. */
  watchFor?: string[];
}

/** What a profile rule is, without a profile: for the catalogue and SARIF rule descriptors. */
export interface ProfileRuleInfo {
  id: string;
  severity: Severity;
  title: string;
  why: string;
  fix: string;
  example: string;
  /** The profile field that switches the rule on. */
  field: string;
}

const L = "(?<![\\p{L}\\p{N}_])"; // start of a word
const R = "(?![\\p{L}\\p{N}_])"; // end of a word
const AP = "['\\u2019]";

function re(source: string, flags = "giu"): RegExp {
  return new RegExp(source, flags);
}

/** Regex hits on the masked text (so links, emails and placeholders never match); messages quote the original. */
function hitsOf(regex: RegExp, text: string, message?: (m: string) => string): RuleHit[] {
  return findAll(regex, prepare(text).masked).map((m) => ({
    index: m.index,
    length: m.length,
    message: message?.(text.slice(m.index, m.index + m.length)),
  }));
}

function quoteLine(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

// ---------------------------------------------------------------------------------------------------------------
// Word lists
// ---------------------------------------------------------------------------------------------------------------

/** Abstract nouns and evaluative adjectives that make a list of three sound like a slogan. */
const ABSTRACT = new Set([
  // nouns
  "clarity", "focus", "momentum", "growth", "impact", "innovation", "efficiency", "excellence", "integrity", "passion",
  "purpose", "creativity", "collaboration", "resilience", "transparency", "trust", "empathy", "curiosity", "ownership",
  "agility", "scalability", "reliability", "simplicity", "speed", "quality", "value", "vision", "alignment",
  "accountability", "connection", "community", "belonging", "confidence", "consistency", "craft", "rigour", "rigor",
  "depth", "insight", "strategy", "execution", "leadership", "opportunity", "potential", "success", "wellbeing",
  "balance", "freedom", "flexibility", "joy", "meaning", "sustainability", "inclusion", "diversity", "autonomy",
  "mastery", "care", "energy", "ambition", "drive", "precision", "performance", "productivity", "engagement",
  "transformation", "progress", "discipline", "humility", "kindness", "courage", "authenticity", "excitement",
  "innovation", "intention", "craftsmanship", "storytelling", "connection", "possibility", "possibilities", "scale",
  "results", "outcomes", "learning", "partnership", "respect", "honesty", "grit", "hustle", "creativity", "delight",
  // adjectives
  "fast", "simple", "reliable", "scalable", "robust", "seamless", "intuitive", "powerful", "efficient", "effective",
  "elegant", "innovative", "impactful", "meaningful", "sustainable", "secure", "flexible", "accessible", "affordable",
  "transparent", "collaborative", "dynamic", "engaging", "inclusive", "resilient", "agile", "bold", "clear", "focused",
  "thoughtful", "authentic", "creative", "strategic", "data-driven", "mission-driven", "user-friendly", "cutting-edge",
  "world-class", "best-in-class", "actionable", "personalised", "personalized", "holistic", "empowering",
  "transformative", "compelling", "smart", "modern", "lean", "delightful", "frictionless", "trustworthy",
  "consistent", "purposeful", "curious", "driven", "passionate", "ambitious", "rigorous", "human", "honest", "kind",
  "practical", "measurable", "sustainable", "intentional", "simpler", "faster", "smarter", "better", "stronger",
]);

/** Evaluative adjectives that, stacked two or more before a noun, read as AI praise. */
const EVAL_ADJ = new Set([
  "incredible", "innovative", "mission-driven", "cutting-edge", "dynamic", "passionate", "world-class", "exceptional",
  "amazing", "talented", "visionary", "groundbreaking", "ground-breaking", "transformative", "impactful",
  "forward-thinking", "fast-growing", "fast-paced", "vibrant", "inspiring", "remarkable", "outstanding", "unique",
  "exciting", "thriving", "ambitious", "purpose-driven", "values-driven", "customer-centric", "data-driven",
  "best-in-class", "seamless", "robust", "scalable", "powerful", "intuitive", "meaningful", "invaluable",
  "unparalleled", "unwavering", "profound", "compelling", "fantastic", "phenomenal", "extraordinary", "dedicated",
  "driven", "high-performing", "high-impact", "game-changing", "next-generation", "industry-leading", "award-winning",
  "visionary", "collaborative", "diverse", "inclusive", "empowering", "holistic", "bold", "pioneering", "disruptive",
  "trailblazing", "stellar", "top-notch", "unmatched", "exemplary", "dynamic",
]);

const NOT_A_NOUN = new Set([
  "and", "or", "but", "to", "for", "of", "in", "at", "with", "than", "as", "because", "about", "enough", "so", "too",
  "that", "which", "who", "is", "are", "was", "were", "be", "been", "it", "this", "on", "by", "from", "if", "when",
]);

// ---------------------------------------------------------------------------------------------------------------
// Generic rules
// ---------------------------------------------------------------------------------------------------------------

const emDash: TellRule = {
  id: "em-dash",
  source: "generic",
  severity: "warning",
  title: "Em dash used as a dash",
  why: "Em dashes are the best known sign of AI text. Most people type a comma, a full stop or brackets instead. With a profile loaded this rule is silent: em-dash-never flags them when the profile says never, and a profile that allows them means the person really uses them.",
  fix: "Use a comma, a full stop or brackets, or split the sentence.",
  example: "Thanks for the intro \u2014 it was really helpful.",
  check(text, ctx) {
    // A profile states the person's habit: em-dash-never handles "never", and "allowed" means they really use them.
    if (ctx.profile) return [];
    return dashHits(text)
      .slice(0, MAX_HITS_PER_RULE)
      .map((h) => ({ ...h, message: `Dash used as an em dash: "${around(text, h.index, h.length)}"` }));
  },
};

const HOPE_RE = re(
  `${L}(?:i\\s+)?(?:hope|hoping|trust|trusting)\\s+(?:that\\s+)?(?:this|my|the|your|our)\\s+(?:(?:e-?mail|message|note|letter|dm|text|week|day|weekend|morning|update)\\s+)?finds\\s+you${R}`,
);
const hopeThisFinds: TellRule = {
  id: "hope-this-finds-you-well",
  source: "generic",
  severity: "error",
  title: "\"I hope this email finds you well\"",
  why: "The stock opener of template and AI email. Nobody says it out loud.",
  fix: "Cut it, or say something real like \"Hope you're well!\" or nothing at all.",
  example: "I hope this email finds you well.",
  watchFor: ["I hope this email finds you well", "hope this message finds you", "trust this finds you well"],
  check: (text) => hitsOf(HOPE_RE, text),
};

const STRONG_VOCAB: RegExp[] = [
  re(`${L}delv(?:e|es|ed|ing)${R}`),
  re(`${L}tapestr(?:y|ies)${R}`),
  re(`${L}testament\\s+to${R}`),
  re(`${L}ever[-\\s]evolving${R}`),
  re(`${L}in\\s+today${AP}s\\s+(?:fast[-\\s]paced|rapidly[-\\s][a-z]+|ever[-\\s][a-z]+|digital|competitive)${R}`),
  re(`${L}navigat(?:e|es|ed|ing)\\s+the\\s+(?:complexities|intricacies|(?:[\\p{L}-]+\\s+){0,2}landscape)${R}`),
];
const aiVocabStrong: TellRule = {
  id: "ai-vocabulary-strong",
  source: "generic",
  severity: "error",
  title: "Stock AI vocabulary",
  why: "Words like delve, tapestry and testament to are rare in real messages and common in AI text.",
  fix: "Say the plain thing: \"look at\", \"mix\", \"shows\", \"changing\".",
  example: "Your work is a testament to the team's dedication.",
  watchFor: ["delve", "tapestry", "testament to", "ever-evolving", "in today's fast-paced (world)", "navigate the complexities", "navigate the ... landscape"],
  check(text) {
    return STRONG_VOCAB.flatMap((r) => hitsOf(r, text, (m) => `"${quoteLine(m)}" is stock AI vocabulary`));
  },
};

const VOCAB: RegExp[] = [
  re(`${L}game[-\\s]?chang(?:er|ers|ing)${R}`),
  re(`${L}seamless(?:ly)?${R}`),
  re(`${L}elevat(?:e|es|ing)${R}`),
  re(`${L}unlock(?:s|ed|ing)?\\s+(?:the\\s+|your\\s+|their\\s+|its\\s+|our\\s+)?(?:full\\s+|true\\s+)?potential${R}`),
  re(`${L}synerg(?:y|ies|istic)${R}`),
  re(`${L}robust${R}`),
  re(`${L}pivotal${R}`),
  re(`${L}embark(?:s|ed|ing)?${R}`),
  re(`${L}realms?${R}`),
  re(`${L}resonat(?:e|es|ed|ing)\\s+(?:deeply\\s+|strongly\\s+|so\\s+much\\s+|a\\s+lot\\s+)?with\\s+me${R}`),
  re(`${L}(?:really|truly|deeply)\\s+resonat(?:e|es|ed)${R}`),
  re(`${L}cutting[-\\s]edge${R}`),
  re(`${L}transformative${R}`),
  re(`${L}holistic(?:ally)?${R}`),
  re(`${L}unwavering${R}`),
  re(`${L}meticulous(?:ly)?${R}`),
  re(`${L}spearhead(?:s|ed|ing)?${R}`),
  re(`${L}harness(?:es|ed|ing)?\\s+the\\s+power${R}`),
];
const LEVERAGE_RE = re(`${L}leverag(?:e|es|ed|ing)${R}`);
const LEVERAGE_BEFORE = new Set([
  "to", "can", "could", "will", "would", "should", "must", "might", "may", "we", "i", "you", "they", "and", "help",
  "better", "fully", "also", "then", "just", "effectively", "i'll", "we'll", "you'll", "let's", "us", "best",
]);
const LEVERAGE_AFTER = new Set([
  "our", "your", "my", "their", "its", "the", "this", "these", "that", "existing", "ai", "data", "his", "her", "it",
  "them", "technology", "tools", "insights", "partnerships",
]);
const FOSTER_RE = re(`${L}foster(?:s|ed|ing)?${R}`);
const FOSTER_NOUNS = /^\s+(?:care|carer|carers|parent|parents|home|homes|family|families|child|children|kid|kids|dog|dogs|cat|cats|kitten|kittens|mum|dad|mother|father)(?![\p{L}])/iu;

function prevWord(s: string, index: number): string {
  let e = index;
  while (e > 0 && /\s/.test(s[e - 1] as string)) e--;
  let b = e;
  while (b > 0 && /[\p{L}'\u2019]/u.test(s[b - 1] as string) && e - b < 30) b--;
  return s.slice(b, e).toLowerCase().replace(/\u2019/g, "'");
}
function nextWord(s: string, index: number): string {
  let b = index;
  while (b < s.length && /\s/.test(s[b] as string) && b - index < 30) b++;
  let e = b;
  while (e < s.length && /[\p{L}'\u2019]/u.test(s[e] as string) && e - b < 30) e++;
  return s.slice(b, e).toLowerCase().replace(/\u2019/g, "'");
}

const aiVocab: TellRule = {
  id: "ai-vocabulary",
  source: "generic",
  severity: "warning",
  title: "AI-flavoured vocabulary",
  why: "Words like seamless, robust, leverage and elevate are corporate filler that AI reaches for.",
  fix: "Use the everyday word: \"smooth\", \"solid\", \"use\", \"improve\", or cut it.",
  example: "We can leverage our robust platform to elevate your workflow.",
  watchFor: ["game-changer", "seamless(ly)", "elevate", "unlock the (full) potential", "leverage (as a verb)", "synergy", "robust", "pivotal", "foster", "embark", "realm", "resonates with me", "cutting-edge", "transformative", "holistic", "unwavering", "meticulous", "spearhead", "harness the power"],
  check(text) {
    const msg = (m: string): string => `"${quoteLine(m)}" is AI-flavoured vocabulary`;
    const hits = VOCAB.flatMap((r) => hitsOf(r, text, msg));
    const masked = prepare(text).masked;
    for (const m of findAll(LEVERAGE_RE, masked)) {
      const lower = m.text.toLowerCase();
      const after = nextWord(text, m.index + m.length);
      let verb: boolean;
      if (lower === "leveraging" || lower === "leverages") verb = true;
      else if (lower === "leveraged") verb = !/^(?:buyout|buyouts|loan|loans|finance|position|positions|etf|etfs)$/.test(after);
      else verb = LEVERAGE_BEFORE.has(prevWord(text, m.index)) || LEVERAGE_AFTER.has(after);
      if (verb) hits.push({ index: m.index, length: m.length, message: msg(m.text) });
    }
    for (const m of findAll(FOSTER_RE, masked)) {
      if (FOSTER_NOUNS.test(text.slice(m.index + m.length, m.index + m.length + 20))) continue;
      if (/^F/.test(m.text) && !isSentenceInitial(text, m.index)) continue; // a surname, e.g. Norman Foster
      hits.push({ index: m.index, length: m.length, message: msg(m.text) });
    }
    return hits;
  },
};

const QUICK_ONE_RE = re(`${L}(?:just\\s+a\\s+quick\\s+(?:one|note|message|email|line)${R}|quick\\s+one\\s*[:\\-])`);
const justAQuickOne: TellRule = {
  id: "just-a-quick-one",
  source: "generic",
  severity: "warning",
  title: "\"Just a quick one\"",
  why: "A stock softener that adds nothing. It reads as filler, and as AI imitating casual email.",
  fix: "Start with the actual point.",
  example: "Just a quick one: did you get my CV?",
  watchFor: ["just a quick one", "just a quick note", "quick one:"],
  check: (text) => hitsOf(QUICK_ONE_RE, text),
};

const NAG_RE = re(`${L}sorry\\s+(?:to|for)\\s+(?:nag|nagging|chase|chasing|pester|pestering|keep\\s+chasing|be\\s+a\\s+pain)${R}`);
const sorryToNag: TellRule = {
  id: "sorry-to-nag",
  source: "generic",
  severity: "warning",
  title: "\"Sorry to nag\"",
  why: "A stock apology for following up. It sounds scripted and makes the message weaker.",
  fix: "Just ask again, warmly, without apologising.",
  example: "Sorry to nag, but did you see my last email?",
  watchFor: ["sorry to nag", "sorry to chase", "sorry to pester", "sorry for chasing"],
  check: (text) => hitsOf(NAG_RE, text),
};

const CHECKING_IN_RE = re(
  `${L}(?:(?:just\\s+)?circling\\s+back|just\\s+checking\\s+in|touching\\s+base|just\\s+wanted\\s+to\\s+check\\s+in|bumping\\s+this(?:\\s+up)?(?:\\s+to\\s+the\\s+top)?)${R}`,
);
const justCheckingIn: TellRule = {
  id: "just-checking-in",
  source: "generic",
  severity: "warning",
  title: "\"Just circling back\" and other follow-up filler",
  why: "Circling back, checking in and touching base are template follow-up phrases.",
  fix: "Say what you want: \"Did you get a chance to look at this?\"",
  example: "Just circling back on my last email.",
  watchFor: ["(just) circling back", "just checking in", "touching base", "just wanted to check in", "bumping this"],
  check: (text) => hitsOf(CHECKING_IN_RE, text),
};

const NOT_JUST_RES: RegExp[] = [
  re(`${L}not\\s+(?:just|only|merely|simply)\\s+[^.!?\\n]{1,80}?\\s+but${R}`),
  re(`${L}not\\s+about\\s+[^.!?\\n]{1,60}?\\s+but\\s+about${R}`),
  re(
    `(?:${L}(?:isn${AP}t|wasn${AP}t|aren${AP}t|is\\s+not|was\\s+not|are\\s+not)|(?<=\\p{L})${AP}s\\s+not)\\s+[^.!?\\n]{1,60}?(?:[,;:]|\\s[\\u2014\\u2013-]|\\u2014)\\s*(?:it|this|that|they|we|you)(?:${AP}s|\\s+is|\\s+was|${AP}re|\\s+are)${R}`,
  ),
];
const notJustXButY: TellRule = {
  id: "not-just-x-but-y",
  source: "generic",
  severity: "warning",
  title: "\"Not just X, but Y\" contrast",
  why: "Setting up a contrast to knock it down is one of the most common AI sentence shapes.",
  fix: "Say the Y part directly.",
  example: "It's not just a job, it's a mission.",
  check: (text) => NOT_JUST_RES.flatMap((r) => hitsOf(r, text)),
};

function isItemWord(w: string): boolean {
  return /^[\p{L}][\p{L}'\u2019-]*$/u.test(w);
}
function itemWords(seg: string): string[] | null {
  const ws = seg.trim().split(/\s+/).filter((w) => w.length > 0);
  if (ws.length < 1 || ws.length > 2 || !ws.every(isItemWord)) return null;
  return ws;
}
function isAbstract(ws: string[]): boolean {
  return ws.some((w) => ABSTRACT.has(w.toLowerCase().replace(/\u2019/g, "'")));
}
const TRAILING = new Set([".", "!", "?", '"', "'", "\u2019", "\u201d", ")", "]", " ", "\n", "\t", "\u2026"]);

const TRIPLET_SEPARATORS = [" and ", " or "];

/** Whether everything in s from index on is closing punctuation or space. Stops at the first other character. */
function trailingOnly(s: string, from: number): boolean {
  for (let i = from; i < s.length; i++) if (!TRAILING.has(s[i] as string)) return false;
  return true;
}

/**
 * Finds "a, b and c" lists of short items. At the end of a sentence two of the three items must be abstract;
 * in the middle of a sentence all three must be. Each " and " is examined in a bounded window, so this is linear.
 */
function triplets(sentence: string): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  const lower = sentence.toLowerCase();
  for (const sep of TRIPLET_SEPARATORS) {
    let at = lower.indexOf(sep);
    while (at !== -1) {
      const found = tripletAt(sentence, at, sep.length);
      if (found) out.push(found);
      at = lower.indexOf(sep, at + 1);
    }
  }
  return out;
}

function tripletAt(sentence: string, at: number, sepLen: number): { start: number; end: number } | null {
  const afterStart = at + sepLen;
  const tail = sentence.slice(afterStart, afterStart + 60);
  const tailWords = Array.from(tail.matchAll(/[\p{L}][\p{L}'\u2019-]*/gu)).slice(0, 2);
  const w1 = tailWords[0];
  if (!w1 || w1.index !== 0) return null;
  let third: string[] = [w1[0]];
  let end = afterStart + w1[0].length;
  let atEnd = trailingOnly(sentence, end);
  const w2 = tailWords[1];
  if (!atEnd && w2 && /^ $/.test(tail.slice(w1[0].length, w2.index)) && trailingOnly(sentence, afterStart + (w2.index ?? 0) + w2[0].length)) {
    third = [w1[0], w2[0]];
    end = afterStart + (w2.index ?? 0) + w2[0].length;
    atEnd = true;
  }
  const windowStart = Math.max(0, at - 100);
  let before = sentence.slice(windowStart, at);
  if (before.endsWith(",")) before = before.slice(0, -1);
  const c2 = before.lastIndexOf(",");
  if (c2 < 0) return null;
  const second = itemWords(before.slice(c2 + 1));
  if (!second) return null;
  const prior = before.slice(0, c2);
  const c1 = prior.lastIndexOf(",");
  if (c1 >= 0 && itemWords(prior.slice(c1 + 1))) return null; // a list of four or more, not a triplet
  const trimmedPrior = prior.trimEnd();
  const priorWords = trimmedPrior.split(/\s+/);
  const last = priorWords[priorWords.length - 1] ?? "";
  if (!isItemWord(last)) return null;
  const items = [[last], second, third];
  const abstractCount = items.filter(isAbstract).length;
  if (abstractCount < (atEnd ? 2 : 3)) return null;
  return { start: windowStart + trimmedPrior.length - last.length, end };
}

const rhetoricalTriplet: TellRule = {
  id: "rhetorical-triplet",
  source: "generic",
  severity: "warning",
  title: "Rhetorical list of three abstract words",
  why: "Ending on three neat abstract words (clarity, focus and momentum) is a slogan rhythm AI loves.",
  fix: "Keep the one that matters and say it concretely, or give a real example.",
  example: "The new process brings clarity, focus and momentum.",
  check(text) {
    const p = prepare(text);
    const hits: RuleHit[] = [];
    for (const sp of p.sentences) {
      for (const t of triplets(p.masked.slice(sp.start, sp.end))) hits.push({ index: sp.start + t.start, length: t.end - t.start });
    }
    return hits;
  },
};

// Scene-setting opener ----------------------------------------------------------------------------------------

const PERSONAL = new Set([
  ...FIRST_SINGULAR, ...FIRST_PLURAL, "you", "you're", "you've", "you'd", "you'll", "your", "yours", "yourself",
  "yourselves", "let's", "u", "ur", "ya", "y'all", "im", "ive",
]);
const SPECIFIC_MARKERS = new Set([
  "today", "tonight", "tomorrow", "yesterday", "now", "this", "these", "still", "again", "just", "finally", "already",
  "here", "ago", "soon", "currently", "moment", "week", "weekend", "morning", "afternoon", "evening", "lol", "haha",
  "ok", "okay", "thanks", "thank", "sorry", "was", "were", "had", "did", "will", "won't", "would", "wouldn't",
  "went", "it'll", "that'll", "there'll", "loads", "mad", "literally", "kinda", "sorta", "proper", "ugh", "tbh",
  "omg", "ngl", "mate", "yet", "attached", "below", "above", "following",
]);
const START_EXEMPT = new Set([
  "looks", "seems", "sounds", "thanks", "thank", "congrats", "congratulations", "sorry", "happy", "great", "good",
  "just", "quick", "so", "ok", "okay", "yes", "no", "yeah", "yep", "nope", "lol", "haha", "re", "following",
  "attached", "please", "hope", "loved", "love", "glad", "nice", "lovely", "cheers", "fyi", "btw", "also", "and",
  "but", "apparently", "honestly", "basically", "funny", "weird", "shame", "the", "a", "an", "it", "it's", "its",
  "this", "that", "these", "those", "he", "she", "they", "his", "her", "their", "them", "here", "one", "someone",
  "somebody", "what", "when", "where", "who", "why", "how", "which", "is", "are", "do", "does", "can", "could",
  "would", "will", "should", "did", "have", "has", "if", "as", "after", "before", "since", "while", "because",
  "once", "not", "only", "well", "oh", "ah", "wow", "welcome", "big", "huge", "massive", "today", "tonight",
]);
const QUANTIFIERS = new Set([
  "most", "many", "every", "all", "few", "some", "nobody", "everyone", "everybody", "nothing", "everything", "people",
  "anyone", "anybody", "modern", "today's", "too", "more", "fewer", "less",
]);
const MASS_NOUNS = new Set([
  "automation", "hiring", "retail", "software", "life", "work", "time", "money", "culture", "growth", "change", "data",
  "trust", "success", "failure", "leadership", "marketing", "sales", "technology", "innovation", "healthcare",
  "education", "fertility", "recruitment", "recruiting", "fundraising", "logistics", "hospitality", "manufacturing",
  "infrastructure", "research", "design", "engineering", "productivity", "talent", "progress", "distribution",
  "commerce", "finance", "insurance", "energy", "climate", "community", "content", "attention", "speed", "quality",
]);
const VERB_BASES = [
  "run", "need", "make", "have", "do", "rely", "depend", "struggle", "spend", "lose", "face", "want", "work", "take",
  "get", "tend", "fail", "win", "care", "matter", "come", "go", "sit", "live", "change", "grow", "move", "reach",
  "hire", "buy", "sell", "pay", "use", "know", "think", "feel", "look", "seem", "operate", "lack", "require", "start",
  "end", "build", "ship", "love", "hate", "ignore", "miss", "deserve", "thrive", "survive", "compete", "mean",
  "become", "remain", "drive", "shape", "define", "power", "rest", "hinge", "stand", "deal", "rely", "struggle",
  "burn", "churn", "scale", "decide", "determine", "account", "involve", "create", "offer", "promise", "chase",
  "waste", "juggle", "drown", "leave", "stay", "keep", "fall", "rise", "break", "hold", "carry", "cost", "save",
  "help", "hurt", "learn", "say", "talk", "agree", "underestimate", "overlook", "outperform", "beat",
];
const PRESENT_VERBS = new Set<string>([
  "is", "are", "isn't", "aren't", "has", "hasn't", "haven't", "doesn't", "don't", "can", "can't", "cannot", "must",
  "should", "often", "rarely", "always", "never", "usually",
]);
for (const v of VERB_BASES) {
  PRESENT_VERBS.add(v);
  if (/(?:s|sh|ch|x|z|o)$/.test(v)) PRESENT_VERBS.add(v + "es");
  else if (/[^aeiou]y$/.test(v)) PRESENT_VERBS.add(v.slice(0, -1) + "ies");
  else PRESENT_VERBS.add(v + "s");
}

function looksGenericSubject(subject: WordToken[]): boolean {
  const first = subject[0];
  const last = subject[subject.length - 1];
  if (!first || !last) return false;
  if (QUANTIFIERS.has(first.lower)) return true;
  if (MASS_NOUNS.has(last.lower)) return true;
  const w = last.lower;
  if (w.length >= 4 && w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us") && !w.endsWith("is") && !w.endsWith("'s")) return true;
  if (w.length >= 5 && w.endsWith("ing")) return true;
  return false;
}

/** Returns why the first body sentence is a scene-setting opener, or null. */
export function sceneSetting(p: Prepared): Span | null {
  const start = bodyStart(p.text);
  const sp = p.sentences.find((s) => s.start >= start);
  if (!sp) return null;
  const trimmed = sp.text.trimEnd();
  if (trimmed.endsWith("?") || trimmed.endsWith("!")) return null;
  if (p.placeholders.some((ph) => ph.start < sp.end && ph.end > sp.start)) return null;
  if (/[\d\u00a3$\u20ac]/.test(sp.text)) return null;
  const ws = sentenceWords(p, sp);
  if (ws.length < 6) return null;
  for (let i = 0; i < ws.length; i++) {
    const w = ws[i] as WordToken;
    if (PERSONAL.has(w.lower) || SPECIFIC_MARKERS.has(w.lower)) return null;
    // A capital letter after the first word means a name, a place or a product: specific, not a general truth.
    if (i > 0 && /^\p{Lu}/u.test(p.text.slice(w.start, w.end))) return null;
  }
  const first = ws[0] as WordToken;
  if (START_EXEMPT.has(first.lower)) return null;
  let v = -1;
  for (let i = 1; i < Math.min(ws.length, 6); i++) {
    if (PRESENT_VERBS.has((ws[i] as WordToken).lower)) {
      v = i;
      break;
    }
  }
  if (v < 1) return null;
  if (!looksGenericSubject(ws.slice(0, v))) return null;
  return sp;
}

const sceneSettingOpener: TellRule = {
  id: "scene-setting-opener",
  source: "generic",
  severity: "warning",
  title: "Opens with a general truth about the world",
  why: "AI often opens by setting the scene with an impersonal statement. People open with themselves or the reader.",
  fix: "Start with why you are writing, in the first person.",
  example: "Grocery stores run on thin margins and shifts that are hard to fill.",
  check(text) {
    const sp = sceneSetting(prepare(text));
    return sp ? [{ index: sp.start, length: sp.end - sp.start }] : [];
  },
};

// "is how it actually happens" ----------------------------------------------------------------------------------

const IS_HOW_RE = re(`${L}(?:(is|are)|(that${AP}s|that\\s+is|which\\s+is))\\s+how${R}`);
const INTENSIFIERS = new Set(["actually", "really", "truly"]);
const OUTCOME_VERBS = new Set([
  "happens", "happen", "gets", "get", "works", "work", "wins", "win", "scales", "scale", "grows", "grow", "changes",
  "change", "starts", "start", "lands", "land", "moves", "move", "reaches", "reach", "compounds", "sticks", "spreads",
  "ships", "matters", "builds", "build", "succeeds", "succeed", "breaks", "break",
]);
const DEICTIC = new Set(["this", "that", "here", "which", "it", "what", "there", "thats", "that's"]);

const isHowItActuallyHappens: TellRule = {
  id: "is-how-it-actually-happens",
  source: "generic",
  severity: "warning",
  title: "\"X is how it actually happens\"",
  why: "Turning a noun into \"how it actually gets done\" is a grand AI framing for a simple point.",
  fix: "Say plainly what the thing does.",
  example: "Small pilots are how change actually happens.",
  check(text) {
    const hits: RuleHit[] = [];
    for (const m of findAll(IS_HOW_RE, prepare(text).masked)) {
      const after = m.index + m.length;
      let stop = after;
      while (stop < text.length && stop - after < 100 && !/[.!?\n]/.test(text[stop] as string)) stop++;
      const tail = text.slice(after, stop);
      const tokens = Array.from(tail.matchAll(/[\p{L}'\u2019]+/gu)).slice(0, 8);
      const isAre = m.groups[0] !== undefined;
      let hitEnd = -1;
      for (const t of tokens) {
        const w = t[0].toLowerCase();
        if (INTENSIFIERS.has(w)) {
          hitEnd = after + (t.index ?? 0) + t[0].length;
          // Extend to the verb after the intensifier, if there is one.
          const nextTok = tokens[tokens.indexOf(t) + 1];
          if (nextTok) hitEnd = after + (nextTok.index ?? 0) + nextTok[0].length;
          break;
        }
      }
      if (hitEnd < 0 && isAre && !DEICTIC.has(prevWord(text, m.index))) {
        for (const t of tokens.slice(0, 6)) {
          if (OUTCOME_VERBS.has(t[0].toLowerCase())) {
            hitEnd = after + (t.index ?? 0) + t[0].length;
            break;
          }
        }
      }
      if (hitEnd > 0) hits.push({ index: m.index, length: hitEnd - m.index });
    }
    return hits;
  },
};

// "I love that" ---------------------------------------------------------------------------------------------------

const LOVE_RE = re(`${L}(what\\s+)?i\\s+(?:really\\s+|just\\s+|absolutely\\s+|especially\\s+|also\\s+|truly\\s+)?love\\s+(that|how|the\\s+way|about|is)${R}`);
const CLAUSE_STARTERS = new Set([
  "it", "it's", "its", "you", "you're", "you've", "they", "they're", "we", "we're", "the", "this", "your", "their",
  "our", "there", "there's", "he", "she", "his", "her", "so", "a", "an", "people", "everyone", "someone", "each",
  "every", "all", "most", "i", "i'm", "i'd", "i'll", "i've", "these", "those", "nobody", "anyone",
]);
const iLoveThat: TellRule = {
  id: "i-love-that",
  source: "generic",
  severity: "warning",
  title: "\"I love that...\"",
  why: "\"I love that\" and \"What I love about\" are stock AI enthusiasm in cover notes and replies.",
  fix: "Say what you want to do or why it matters to you, in plain words.",
  example: "I love that your team puts customers first.",
  check(text) {
    const hits: RuleHit[] = [];
    for (const m of findAll(LOVE_RE, prepare(text).masked)) {
      const what = m.groups[0] !== undefined;
      const kind = (m.groups[1] ?? "").toLowerCase().replace(/\s+/g, " ");
      if ((kind === "about" || kind === "is") && !what) continue;
      if ((kind === "that" || kind === "the way") && !CLAUSE_STARTERS.has(nextWord(text, m.index + m.length))) continue;
      hits.push({ index: m.index, length: m.length });
    }
    return hits;
  },
};

// Colon reveal --------------------------------------------------------------------------------------------------

const REVEAL_LEAD =
  `(?:(?:and|but|so)\\s+)?(?:` +
  `(?:the|my|our|one)\\s+(?:real\\s+|best\\s+|biggest\\s+|only\\s+|short\\s+|simple\\s+|hard\\s+|good\\s+|bad\\s+|other\\s+|big\\s+|key\\s+|honest\\s+)?` +
  `(?:result|results|kicker|catch|part|twist|truth|reality|secret|key|bottom\\s+line|upshot|takeaway|lesson|problem|answer|outcome|payoff|punchline|irony|difference|question|version|news|win|verdict|magic|trick|insight|bet|ask|thing\\s+is)` +
  `|here${AP}s\\s+(?:the\\s+(?:thing|kicker|catch|deal|twist|truth|problem|secret|key|point|best\\s+part)|why|what\\s+(?:happened|matters|works|changed))` +
  `|here\\s+is\\s+the\\s+(?:thing|kicker|catch)` +
  `|spoiler(?:\\s+alert)?|plot\\s+twist|bottom\\s+line|short\\s+version|translation|result|verdict|takeaway|kicker|real\\s+talk|hot\\s+take` +
  `)`;
const REVEAL_COLON_RE = new RegExp(`^${REVEAL_LEAD}\\s*:(?=\\s+\\S)`, "iu");
const REVEAL_QUESTION_RE = new RegExp(`^${REVEAL_LEAD}\\s*\\?$`, "iu");

const colonReveal: TellRule = {
  id: "colon-reveal",
  source: "generic",
  severity: "warning",
  title: "Colon or question reveal (\"The result: ...\")",
  why: "A short teaser then a colon or question mark, then the point, is a copywriting trick AI overuses.",
  fix: "Write it as one plain sentence: \"It cut costs by half.\"",
  example: "The best part? It's completely free.",
  watchFor: ["The result:", "The kicker:", "The catch:", "The truth:", "The best part?", "Here's the thing:", "Here's why:", "Spoiler:", "Plot twist:", "Bottom line:"],
  check(text) {
    const p = prepare(text);
    const hits: RuleHit[] = [];
    p.sentences.forEach((sp, i) => {
      const t = p.masked.slice(sp.start, sp.end);
      const colon = REVEAL_COLON_RE.exec(t);
      if (colon) {
        hits.push({ index: sp.start, length: colon[0].length });
        return;
      }
      if (i < p.sentences.length - 1 && t.length <= 40 && REVEAL_QUESTION_RE.test(t)) hits.push({ index: sp.start, length: t.length });
    });
    return hits;
  },
};

const stackedAdjectives: TellRule = {
  id: "stacked-adjectives",
  source: "generic",
  severity: "warning",
  title: "Stacked praise adjectives",
  why: "Piling up praise words before one noun (incredible, innovative, mission-driven) reads as flattery from a template.",
  fix: "Keep one adjective, or replace them with one specific fact.",
  example: "You've built an incredible, innovative, mission-driven team.",
  check(text) {
    const p = prepare(text);
    const hits: RuleHit[] = [];
    for (const sp of p.sentences) {
      const ws = sentenceWords(p, sp);
      let i = 0;
      while (i < ws.length) {
        if (!EVAL_ADJ.has((ws[i] as WordToken).lower)) {
          i++;
          continue;
        }
        let j = i;
        const seen = new Set([(ws[i] as WordToken).lower]);
        while (j + 1 < ws.length) {
          const a = ws[j] as WordToken;
          // "innovative and dynamic": step over the "and".
          const step = (ws[j + 1] as WordToken).lower === "and" ? 2 : 1;
          const b = ws[j + step];
          if (!b) break;
          const gap = p.masked.slice(a.end, b.start);
          if (gap.length > 8 || !/^,?\s+(?:and\s+)?$/.test(gap) || !EVAL_ADJ.has(b.lower)) break;
          seen.add(b.lower);
          j += step;
        }
        const noun = ws[j + 1];
        const last = ws[j] as WordToken;
        if (seen.size >= 2 && noun && /^\s+$/.test(p.masked.slice(last.end, noun.start)) && !NOT_A_NOUN.has(noun.lower)) {
          hits.push({ index: (ws[i] as WordToken).start, length: noun.end - (ws[i] as WordToken).start });
        }
        i = j + 1;
      }
    }
    return hits;
  },
};

const HEDGING_RE = re(
  `${L}(?:` +
    [
      `i\\s+(?:just\\s+)?wanted\\s+to\\s+reach\\s+out`,
      `i${AP}?m\\s+reaching\\s+out`,
      `i\\s+am\\s+reaching\\s+out`,
      `it${AP}s\\s+worth\\s+noting`,
      `it\\s+is\\s+worth\\s+noting`,
      `worth\\s+noting\\s+that`,
      `needless\\s+to\\s+say`,
      `at\\s+the\\s+end\\s+of\\s+the\\s+day`,
      `i${AP}d\\s+be\\s+remiss`,
      `i\\s+would\\s+be\\s+remiss`,
      `(?:please\\s+)?(?:don${AP}t|do\\s+not)\\s+hesitate\\s+to`,
      `feel\\s+free\\s+to\\s+reach\\s+out`,
      `i${AP}?m\\s+(?:so\\s+|really\\s+|very\\s+)?excited\\s+to`,
      `i\\s+am\\s+(?:so\\s+|really\\s+|very\\s+)?excited\\s+to`,
      `i${AP}?m\\s+(?:so\\s+|really\\s+)?thrilled`,
      `i\\s+am\\s+(?:so\\s+|really\\s+)?thrilled`,
      `i${AP}?m\\s+(?:deeply\\s+|truly\\s+|really\\s+)?passionate\\s+about`,
      `i\\s+am\\s+(?:deeply\\s+|truly\\s+|really\\s+)?passionate\\s+about`,
    ].join("|") +
    `)${R}`,
);
const hedgingFiller: TellRule = {
  id: "hedging-filler",
  source: "generic",
  severity: "warning",
  title: "Hedging or template filler",
  why: "Phrases like \"I wanted to reach out\" and \"don't hesitate to\" are padding from email templates.",
  fix: "Cut the phrase and start with the point.",
  example: "I wanted to reach out because I'm passionate about climate tech.",
  watchFor: ["I (just) wanted to reach out", "I'm reaching out", "it's worth noting", "needless to say", "at the end of the day", "I'd be remiss", "(please) don't hesitate to", "feel free to reach out", "I'm excited to", "I'm thrilled", "I'm passionate about"],
  check: (text) => hitsOf(HEDGING_RE, text, (m) => `Filler: "${quoteLine(m)}"`),
};

const exclamationOverload: TellRule = {
  id: "exclamation-overload",
  source: "generic",
  severity: "info",
  title: "Too many exclamation marks",
  why: "A few exclamation marks are warm. A lot of them, or \"!!\", reads as forced enthusiasm.",
  fix: "Keep one or two where you would really raise your voice.",
  example: "Thanks so much!! Can't wait!! See you soon!",
  channels: ["email", "linkedin-note", "linkedin-dm", "post", "application-answer", "cover-note"],
  check(text, ctx) {
    if (ctx.profile?.punctuation.exclamation_marks === "never") return []; // exclamation-never covers it
    const hits: RuleHit[] = [];
    const marks: number[] = [];
    let i = 0;
    while (i < text.length) {
      if (text[i] !== "!") {
        i++;
        continue;
      }
      let j = i;
      while (j < text.length && text[j] === "!") j++;
      for (let k = i; k < j; k++) marks.push(k);
      if (j - i >= 2) hits.push({ index: i, length: j - i, message: `"${"!".repeat(Math.min(j - i, 5))}" reads as forced` });
      i = j;
    }
    const words = prepare(text).words.length;
    const allowed = words <= 150 ? 2 : Math.max(2, Math.floor(words / 50));
    const over = marks[allowed];
    if (over !== undefined) {
      hits.push({ index: over, length: 1, message: `${marks.length} exclamation marks in ${words} words` });
    }
    return hits;
  },
};

/** Every generic rule, in catalogue order. */
export const RULES: TellRule[] = [
  hopeThisFinds,
  aiVocabStrong,
  emDash,
  aiVocab,
  sceneSettingOpener,
  isHowItActuallyHappens,
  iLoveThat,
  notJustXButY,
  rhetoricalTriplet,
  colonReveal,
  stackedAdjectives,
  hedgingFiller,
  justAQuickOne,
  sorryToNag,
  justCheckingIn,
  exclamationOverload,
];

// ---------------------------------------------------------------------------------------------------------------
// Profile rules
// ---------------------------------------------------------------------------------------------------------------

export const PROFILE_RULE_INFO: ProfileRuleInfo[] = [
  {
    id: "banned-phrase",
    severity: "error",
    title: "Phrase this person never uses",
    why: "The person has said they never write this.",
    fix: "Cut it or say it the way they would.",
    example: "Just a quick one before the weekend.",
    field: "banned_phrases",
  },
  {
    id: "em-dash-never",
    severity: "error",
    title: "Em dash, and this person never uses them",
    why: "Their profile says they never use em dashes, so one is a giveaway.",
    fix: "Use a comma, a full stop or brackets.",
    example: "Happy to help \u2014 send it over.",
    field: "punctuation.em_dashes: never",
  },
  {
    id: "exclamation-never",
    severity: "warning",
    title: "Exclamation mark, and this person never uses them",
    why: "Their profile says they never use exclamation marks.",
    fix: "Use a full stop.",
    example: "Great to hear from you!",
    field: "punctuation.exclamation_marks: never",
  },
  {
    id: "semicolon-never",
    severity: "warning",
    title: "Semicolon, and this person never uses them",
    why: "Their profile says they never use semicolons.",
    fix: "Use a full stop or a comma.",
    example: "It went well; we start Monday.",
    field: "punctuation.semicolons: never",
  },
  {
    id: "emoji-never",
    severity: "warning",
    title: "Emoji, and this person never uses them",
    why: "Their profile says they never use emoji.",
    fix: "Remove the emoji.",
    example: "See you there \u{1F44B}",
    field: "punctuation.emoji: never",
  },
  {
    id: "spelling",
    severity: "warning",
    title: "Spelling from the other side of the Atlantic",
    why: "The person writes British (or American) spelling. The other variety gives the draft away.",
    fix: "Use the suggested spelling.",
    example: "My favorite color is gray. (for a British writer)",
    field: "spelling",
  },
  {
    id: "sentence-too-long",
    severity: "warning",
    title: "Sentence longer than this person usually writes",
    why: "Most of their sentences are no longer than the profile's max_words (a built profile sets it so nine in ten are), so a longer one stands out. They do write the odd longer one, so this is a warning, not an error.",
    fix: "Split it into two short sentences.",
    example: "A 45-word sentence for someone whose max_words is 30.",
    field: "sentences.max_words",
  },
  {
    id: "we-for-i",
    severity: "warning",
    title: "\"We\" where this person says \"I\"",
    why: "They write as themselves, so a draft that only says we and our sounds like a company.",
    fix: "Write in the first person singular: I, me, my.",
    example: "We would love to join and our experience fits well. (for someone who writes as I)",
    field: "person: first",
  },
  {
    id: "third-person-self",
    severity: "error",
    title: "The person talks about themselves by name",
    why: "People do not write \"Sam is\" about themselves in a message. It reads as a bio written by someone else.",
    fix: "Use \"I\".",
    example: "Sam has three years of experience in growth.",
    field: "name",
  },
  {
    id: "lowercase-channel",
    severity: "info",
    title: "Capital letter in a channel where this person writes in lower case",
    why: "They write this channel in lower case, so capitals look formal.",
    fix: "Lower-case the start of the sentence.",
    example: "Sounds good, see you at 7 (in a lower-case DM)",
    field: "lowercase_channels",
  },
  {
    id: "channel-too-long",
    severity: "warning",
    title: "Longer than this person's limit for the channel",
    why: "The channel has a word or character limit in the profile (a LinkedIn note has a hard 300 character cap).",
    fix: "Cut it to the limit. Drop the least important sentence first.",
    example: "A 400 character LinkedIn note.",
    field: "channels.<channel>.max_words, max_chars",
  },
  {
    id: "greeting",
    severity: "info",
    title: "Greeting differs from this person's usual one",
    why: "They usually open this channel a set way.",
    fix: "Use their usual greeting, unless the situation needs something else.",
    example: "Dear Max, (for someone who always writes Hey Max,)",
    field: "channels.<channel>.greeting",
  },
  {
    id: "sign-off",
    severity: "info",
    title: "Sign-off differs from this person's usual one",
    why: "They usually sign off this channel a set way.",
    fix: "Use their usual sign-off.",
    example: "Best regards, Sam (for someone who signs off Thanks, Sam)",
    field: "channels.<channel>.sign_off",
  },
];

function info(id: string): ProfileRuleInfo {
  const found = PROFILE_RULE_INFO.find((r) => r.id === id);
  if (!found) throw new Error(`unknown profile rule ${id}`);
  return found;
}

function profileRule(id: string, check: Rule["check"]): TellRule {
  const i = info(id);
  return { id: i.id, source: "profile", severity: i.severity, title: i.title, why: i.why, fix: i.fix, example: i.example, check };
}

const EMOJI_RE = /\p{Regional_Indicator}{2}|\p{Extended_Pictographic}(?:\ufe0f|\p{Emoji_Modifier})*(?:\u200d\p{Extended_Pictographic}(?:\ufe0f|\p{Emoji_Modifier})*)*/gu;
const NOT_EMOJI = new Set(["\u00a9", "\u00ae", "\u2122"]);

const NAME_VERBS = [
  "is", "was", "has", "had", "will", "would", "can", "could", "brings", "believes", "thinks", "loves", "wants", "led",
  "built", "works", "worked", "knows", "founded", "studied", "graduated", "joined", "holds", "helped", "managed",
  "ran", "runs", "grew", "made", "did", "does", "enjoys", "speaks", "lives", "comes", "offers", "combines",
  "understands", "excels", "thrives", "launched", "created", "designed", "specialises", "specializes", "focuses",
  "cares", "values", "sees", "hopes", "feels", "would", "is", "has",
];

function normaliseForCompare(s: string): string {
  return s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

function lastNonEmptyLine(text: string): { start: number; text: string } | null {
  let end = text.length;
  while (end > 0) {
    const nl = text.lastIndexOf("\n", end - 1);
    const line = text.slice(nl + 1, end);
    if (line.trim().length > 0) {
      const lead = line.length - line.trimStart().length;
      return { start: nl + 1 + lead, text: line.trim() };
    }
    if (nl < 0) break;
    end = nl;
  }
  return null;
}

/** The rules derived from one profile. Only the rules that the profile switches on are returned. */
export function profileRules(profile: VoiceProfile): TellRule[] {
  const rules: TellRule[] = [];

  const banned = profile.banned_phrases.map((ph) => ({ phrase: ph, regex: phraseRegex(ph) }));
  if (banned.length > 0) {
    rules.push(
      profileRule("banned-phrase", (text) =>
        banned.flatMap(({ phrase, regex }) => hitsOf(regex, text, () => `Banned phrase for this person: "${quoteLine(phrase)}"`)),
      ),
    );
  }

  if (profile.punctuation.em_dashes === "never") {
    rules.push(
      profileRule("em-dash-never", (text) =>
        dashHits(text)
          .slice(0, MAX_HITS_PER_RULE)
          .map((h) => ({ ...h, message: `Em dash, and this person never uses them: "${around(text, h.index, h.length)}"` })),
      ),
    );
  }

  if (profile.punctuation.exclamation_marks === "never") {
    rules.push(
      profileRule("exclamation-never", (text) => {
        const hits: RuleHit[] = [];
        let i = 0;
        while (i < text.length && hits.length < MAX_HITS_PER_RULE) {
          if (text[i] !== "!") {
            i++;
            continue;
          }
          let j = i;
          while (j < text.length && text[j] === "!") j++;
          hits.push({ index: i, length: j - i, message: `Exclamation mark, and this person never uses them: "${around(text, i, j - i)}"` });
          i = j;
        }
        return hits;
      }),
    );
  }

  if (profile.punctuation.semicolons === "never") {
    rules.push(
      profileRule("semicolon-never", (text) => {
        const p = prepare(text);
        const hits: RuleHit[] = [];
        for (let i = 0; i < p.masked.length && hits.length < MAX_HITS_PER_RULE; i++) {
          if (p.masked[i] !== ";") continue;
          if (/^[-']?[)(PpDd]/.test(p.masked.slice(i + 1, i + 3))) continue; // a winking emoticon ;) ;-)
          hits.push({ index: i, length: 1, message: `Semicolon, and this person never uses them: "${around(text, i, 1)}"` });
        }
        return hits;
      }),
    );
  }

  if (profile.punctuation.emoji === "never") {
    rules.push(
      profileRule("emoji-never", (text) =>
        findAll(EMOJI_RE, text)
          .filter((m) => !NOT_EMOJI.has(m.text))
          .slice(0, MAX_HITS_PER_RULE)
          .map((m) => ({ index: m.index, length: m.length, message: `Emoji, and this person never uses them: "${m.text}"` })),
      ),
    );
  }

  const spellMap = profile.spelling === "british" ? FOR_BRITISH : FOR_AMERICAN;
  const variety = profile.spelling === "british" ? "British" : "American";
  rules.push(
    profileRule("spelling", (text) => {
      const p = prepare(text);
      const hits: RuleHit[] = [];
      for (const w of p.words) {
        const key = w.lower.replace(/'s$/, "");
        const want = spellMap.get(key);
        if (!want) continue;
        if (/^\p{Lu}/u.test(w.text) && !isSentenceInitial(p.masked, w.start)) continue; // a proper noun
        hits.push({ index: w.start, length: key.length, message: `${variety} spelling: "${want}", not "${key}"` });
      }
      return hits;
    }),
  );

  const maxWords = profile.sentences.max_words;
  rules.push(
    profileRule("sentence-too-long", (text) => {
      const p = prepare(text);
      const hits: RuleHit[] = [];
      for (const sp of p.sentences) {
        // Counted exactly as the profile builder counts the samples that set max_words.
        const n = countWords(sp.text);
        if (n > maxWords) {
          hits.push({
            index: sp.start,
            length: sp.end - sp.start,
            message: `Sentence has ${n} words, longer than this person usually writes (about ${maxWords} words at most)`,
          });
        }
      }
      return hits;
    }),
  );

  if (profile.person === "first") {
    rules.push(
      profileRule("we-for-i", (text) => {
        const p = prepare(text);
        let singular = 0;
        const plural: WordToken[] = [];
        for (const w of p.words) {
          if (FIRST_SINGULAR.has(w.lower)) singular++;
          else if (FIRST_PLURAL.has(w.lower) && !(w.lower === "us" && w.text === "US")) plural.push(w);
        }
        const firstPlural = plural[0];
        if (singular > 0 || plural.length < 2 || !firstPlural) return [];
        return [{ index: firstPlural.start, length: firstPlural.end - firstPlural.start, message: `Says "we" or "our" ${plural.length} times and never "I"` }];
      }),
    );
  }

  const nameRe = new RegExp(
    `(?<![\\p{L}\\p{N}_])${escapeRegex(profile.name)}(?:${AP}s\\s+(?:been|got)|\\s+(?:${[...new Set(NAME_VERBS)].join("|")}))(?![\\p{L}\\p{N}_])`,
    "gu",
  );
  const nameLineRe = new RegExp(`^[\\s\\p{P}]*${escapeRegex(profile.name)}[\\s\\p{P}]*$`, "u");
  rules.push(
    profileRule("third-person-self", (text) => {
      // A signature block starts at the last line that is just the name; anything after it is not the message.
      let sigStart = text.length;
      const lines = text.split("\n");
      let offset = 0;
      for (const line of lines) {
        if (nameLineRe.test(line)) sigStart = offset;
        offset += line.length + 1;
      }
      return hitsOf(nameRe, text, (m) => `Talks about themselves in the third person: "${quoteLine(m)}"`).filter((h) => h.index < sigStart);
    }),
  );

  if (profile.lowercase_channels.length > 0) {
    rules.push(
      profileRule("lowercase-channel", (text, ctx) => {
        if (!ctx.channel || !profile.lowercase_channels.includes(ctx.channel)) return [];
        const p = prepare(text);
        const hits: RuleHit[] = [];
        for (const sp of p.sentences) {
          const w = sentenceWords(p, sp)[0];
          if (!w) continue;
          if (p.placeholders.some((ph) => ph.start <= w.start && ph.end > w.start)) continue;
          const original = text.slice(w.start, w.end);
          if (original === "I" || /^I['\u2019]/.test(original)) continue;
          if (/^\p{Lu}\p{Ll}/u.test(original) || /^\p{Lu}$/u.test(original)) hits.push({ index: w.start, length: w.end - w.start });
        }
        return hits;
      }),
    );
  }

  const channelStyle = (ctx: RuleContext) => (ctx.channel ? profile.channels[ctx.channel] : undefined);

  rules.push(
    profileRule("channel-too-long", (text, ctx) => {
      const style = channelStyle(ctx);
      if (!style) return [];
      // One finding that names every limit broken, placed where the first limit is passed.
      const p = prepare(text);
      const over: { at: number; message: string }[] = [];
      if (style.max_words !== undefined && p.words.length > style.max_words) {
        const w = p.words[style.max_words] as WordToken;
        over.push({ at: w.start, message: `${p.words.length} words (limit ${style.max_words})` });
      }
      if (style.max_chars !== undefined) {
        const trimmed = text.trim();
        const lead = text.length - text.trimStart().length;
        const cps = Array.from(trimmed);
        if (cps.length > style.max_chars) {
          over.push({ at: lead + cps.slice(0, style.max_chars).join("").length, message: `${cps.length} characters (limit ${style.max_chars})` });
        }
      }
      if (over.length === 0) return [];
      const at = Math.min(...over.map((o) => o.at));
      const end = text.trimEnd().length;
      const hits: RuleHit[] = [
        { index: at, length: Math.max(0, end - at), message: `Too long for ${ctx.channel}: ${over.map((o) => o.message).join(", ")}` },
      ];
      return hits;
    }),
  );

  rules.push(
    profileRule("greeting", (text, ctx) => {
      const style = channelStyle(ctx);
      const greeting = style?.greeting;
      if (!greeting || greeting === "none" || greeting.trim().startsWith("{")) return [];
      const want = /^[\p{L}']+/u.exec(greeting.trim())?.[0]?.toLowerCase();
      const start = text.length - text.trimStart().length;
      const got = /^[\p{L}']+/u.exec(text.slice(start))?.[0];
      if (!want || got?.toLowerCase() === want) return [];
      return [{ index: start, length: got?.length ?? 0, message: `Greeting differs from this person's usual one for ${ctx.channel}: "${quoteLine(greeting)}"` }];
    }),
  );

  rules.push(
    profileRule("sign-off", (text, ctx) => {
      const signOff = channelStyle(ctx)?.sign_off;
      if (!signOff || signOff === "none") return [];
      if (normaliseForCompare(text).endsWith(normaliseForCompare(signOff))) return [];
      const last = lastNonEmptyLine(text);
      if (!last) return [];
      return [{ index: last.start, length: last.text.length, message: `Sign-off differs from this person's usual one for ${ctx.channel}: "${quoteLine(signOff)}"` }];
    }),
  );

  return rules;
}
