// The one list of British and American spelling pairs, shared by the profile builder (which counts them to guess a
// person's spelling) and the tell checker (which flags the other variety). Curated for precision: a word is only
// listed when one spelling is clearly wrong for the other variety. Words that are right in both in some sense
// (program for software, license as a verb, practice as a noun, meter as a device, tire as a verb, judgment in a
// British court) are listed one way only, and words used in both (dialogue, analyses as a plural) count for neither.

/** "both": flag either way. "us-only": only flag the British form for an American writer. "uk-only": the reverse. */
type Direction = "both" | "us-only" | "uk-only";
type Pair = readonly [british: string, american: string, direction?: Direction];

const ISE_STEMS = [
  "organ", "real", "recogn", "apolog", "priorit", "summar", "emphas", "special", "optim", "custom", "final", "minim",
  "maxim", "critic", "categor", "memor", "personal", "standard", "author", "visual", "util", "mobil", "stabil",
  "modern", "normal", "character", "symbol", "monet", "sympath", "familiar", "legal", "central", "local", "global",
  "general", "hospital", "capital", "fertil", "steril", "synthes", "harmon", "patron", "scrutin", "subsid",
  "agon", "energ", "fantas", "galvan", "human", "ideal", "jeopard", "material", "neutral", "rational", "revital",
  "sanit", "theor", "trivial", "vapor", "vandal",
];
const ISE_SUFFIXES = [
  ["ise", "ize"], ["ised", "ized"], ["ises", "izes"], ["ising", "izing"], ["isation", "ization"],
  ["isations", "izations"], ["iser", "izer"], ["isers", "izers"],
] as const;

const OUR_WORDS = [
  "colour", "favour", "flavour", "honour", "humour", "labour", "neighbour", "behaviour", "rumour", "harbour", "savour",
  "endeavour", "vapour", "odour", "armour", "parlour", "valour", "vigour", "clamour", "rigour", "saviour", "tumour",
  "splendour", "ardour",
];
const OUR_SUFFIXES = ["", "s", "ed", "ing", "ful", "fully", "able", "ably", "ite", "ites", "er", "ers", "less", "hood", "hoods", "ism"];

const EXPLICIT: Pair[] = [
  // -re / -er
  ["centre", "center"], ["centres", "centers"], ["centred", "centered"], ["centring", "centering"],
  ["theatre", "theater"], ["theatres", "theaters"], ["fibre", "fiber"], ["fibres", "fibers"], ["litre", "liter"],
  ["litres", "liters"], ["calibre", "caliber"], ["spectre", "specter"], ["sombre", "somber"], ["lustre", "luster"],
  ["sabre", "saber"], ["meagre", "meager"], ["manoeuvre", "maneuver"], ["manoeuvres", "maneuvers"],
  ["manoeuvred", "maneuvered"], ["manoeuvring", "maneuvering"],
  ["metre", "meter", "us-only"], ["metres", "meters", "us-only"],
  // -yse / -yze
  ["analyse", "analyze"], ["analysed", "analyzed"], ["analysing", "analyzing"], ["analyser", "analyzer"],
  ["analyses", "analyzes", "uk-only"], ["paralyse", "paralyze"], ["paralysed", "paralyzed"],
  ["paralysing", "paralyzing"], ["catalyse", "catalyze"], ["catalysed", "catalyzed"],
  // doubled l
  ["travelling", "traveling"], ["travelled", "traveled"], ["traveller", "traveler"], ["travellers", "travelers"],
  ["cancelled", "canceled"], ["cancelling", "canceling"], ["labelled", "labeled"], ["labelling", "labeling"],
  ["modelled", "modeled"], ["modelling", "modeling"], ["fuelled", "fueled"], ["fuelling", "fueling"],
  ["counsellor", "counselor"], ["counsellors", "counselors"], ["counselling", "counseling"],
  ["jewellery", "jewelry"], ["signalled", "signaled"], ["signalling", "signaling"], ["levelled", "leveled"],
  ["levelling", "leveling"], ["marvellous", "marvelous"], ["totalled", "totaled"], ["dialled", "dialed"],
  ["dialling", "dialing"], ["channelled", "channeled"], ["channelling", "channeling"], ["enrolment", "enrollment"],
  ["enrolments", "enrollments"], ["fulfil", "fulfill"], ["fulfils", "fulfills"], ["fulfilment", "fulfillment"],
  ["skilful", "skillful"], ["skilfully", "skillfully"], ["instalment", "installment"],
  ["instalments", "installments"], ["wilful", "willful"], ["enrol", "enroll"], ["enrols", "enrolls"],
  ["woollen", "woolen"], ["jewellers", "jewelers"], ["quarrelled", "quarreled"],
  // -ce / -se
  ["defence", "defense"], ["defences", "defenses"], ["offence", "offense"], ["offences", "offenses"],
  ["pretence", "pretense"], ["licence", "license", "us-only"], ["licences", "licenses", "us-only"],
  ["practise", "practice", "us-only"], ["practised", "practiced"], ["practising", "practicing"],
  // -ogue / -og and other single words
  ["catalogue", "catalog"], ["catalogues", "catalogs"], ["analogue", "analog"], ["programme", "program", "us-only"],
  ["programmes", "programs", "us-only"], ["cheque", "check", "us-only"], ["cheques", "checks", "us-only"],
  ["tyre", "tire", "us-only"], ["tyres", "tires", "us-only"], ["kerb", "curb", "us-only"],
  ["grey", "gray"], ["greys", "grays"], ["greyish", "grayish"], ["ageing", "aging"], ["aluminium", "aluminum"],
  ["mum", "mom"], ["mums", "moms"], ["maths", "math"], ["sceptical", "skeptical"], ["sceptic", "skeptic"],
  ["scepticism", "skepticism"], ["paediatric", "pediatric"], ["paediatrician", "pediatrician"],
  ["anaesthetic", "anesthetic"], ["oestrogen", "estrogen"], ["haemoglobin", "hemoglobin"], ["pyjamas", "pajamas"],
  ["moustache", "mustache"], ["cosy", "cozy"], ["mould", "mold"], ["mouldy", "moldy"], ["plough", "plow"],
  ["aeroplane", "airplane"], ["aeroplanes", "airplanes"],
  ["storey", "story", "us-only"], ["draught", "draft", "us-only"], ["whilst", "while", "us-only"],
  ["amongst", "among", "us-only"], ["learnt", "learned", "us-only"], ["spelt", "spelled", "us-only"],
  // From the profile builder's old list: the British form is British evidence, the American one is also common in
  // British writing (a court's judgment, a museum artifact, a medical specialty), so it is never flagged.
  ["judgement", "judgment", "us-only"], ["acknowledgement", "acknowledgment", "us-only"],
  ["sulphur", "sulfur", "us-only"], ["artefact", "artifact", "us-only"], ["artefacts", "artifacts", "us-only"],
  ["speciality", "specialty", "us-only"],
];

function buildPairs(): Pair[] {
  const out: Pair[] = [...EXPLICIT];
  for (const stem of ISE_STEMS) for (const [b, a] of ISE_SUFFIXES) out.push([stem + b, stem + a]);
  for (const w of OUR_WORDS) {
    const am = w.replace(/our$/, "or");
    for (const suf of OUR_SUFFIXES) out.push([w + suf, am + suf]);
  }
  return out;
}

/** The pairs as written, for docs and tests. */
export const SPELLING_PAIRS: readonly Pair[] = buildPairs();

/** For a British writer: American spelling (lower case) to the British one. */
export const FOR_BRITISH = new Map<string, string>();
/** For an American writer: British spelling (lower case) to the American one. */
export const FOR_AMERICAN = new Map<string, string>();

for (const [british, american, direction = "both"] of SPELLING_PAIRS) {
  if (direction !== "us-only") FOR_BRITISH.set(american, british);
  if (direction !== "uk-only") FOR_AMERICAN.set(british, american);
}

/**
 * Counts British and American spellings in a text (whole words, case-insensitive). A word counts as British only
 * when the checker would flag it for an American writer, and as American only when it would flag it for a British
 * one, so the spelling a profile guesses is the spelling its checker enforces.
 */
export function countSpelling(text: string): { british: number; american: number } {
  let british = 0;
  let american = 0;
  for (const m of text.toLowerCase().matchAll(/(?<![\p{L}\p{N}])[\p{L}]+(?![\p{L}\p{N}])/gu)) {
    const w = m[0];
    if (FOR_AMERICAN.has(w)) british++;
    else if (FOR_BRITISH.has(w)) american++;
  }
  return { british, american };
}
