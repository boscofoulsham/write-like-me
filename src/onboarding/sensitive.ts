// Sensitive-topic classifier. A sample that touches health, money, government ID, credentials or a personal matter
// (legal trouble, sexuality or gender identity, immigration, faith) is dropped whole, never redacted: these details
// hide in context that a redactor cannot see. It errs on the side of dropping.
// All patterns are alternations of literals or have bounded quantifiers, so matching is linear.
import type { DroppedSample } from "../types.ts";
import { hasSecret } from "./secrets.ts";
import { removeInvisible } from "./strip.ts";

export type SensitiveReason = Extract<DroppedSample["reason"], "health" | "finance" | "personal" | "government-id" | "credentials">;

const CREDENTIALS: RegExp[] = [
  /\b(?:passwords?|passcodes?|passphrases?|pass word|pw|pwd|passwd|login details|log-?in details|credentials|api[ _-]?keys?|secret[ _-]?keys?|access[ _-]?tokens?|auth(?:entication)?[ _-]?tokens?|bearer tokens?|private[ _-]?keys?|ssh[ _-]?keys?|recovery (?:codes?|phrase)|seed phrase|one[ -]time (?:codes?|passwords?|passcodes?)|verification codes?|security codes?|2fa codes?|mfa codes?|otp|pin (?:number|code)|login codes?|sign-?in codes?)\b/i,
  /\bPIN\b/,
  /\b(?:sk-[A-Za-z0-9_-]{16}|sk_(?:live|test)_[A-Za-z0-9]{10}|rk_(?:live|test)_[A-Za-z0-9]{10}|gh[pousr]_[A-Za-z0-9]{20}|github_pat_[A-Za-z0-9_]{20}|AKIA[0-9A-Z]{16}|ASIA[0-9A-Z]{16}|xox[abprs]-[A-Za-z0-9-]{10}|AIza[0-9A-Za-z_-]{30}|glpat-[A-Za-z0-9_-]{20}|npm_[A-Za-z0-9]{30})/,
  /-----BEGIN [A-Z ]{0,30}PRIVATE KEY-----/,
  /\beyJ[A-Za-z0-9_-]{20}/,
  /\b(?:code|otp|pin)\b[^\n\d]{0,20}\b\d{4,8}\b/i,
  // Door, alarm and key safe codes, also with spaced digits: "the door code is 4 7 1 9".
  /\b(?:door|alarm|gate|entry|entrance|key ?safe|lock ?box|padlock|safe|garage|access|building|intercom)[ -](?:codes?|pins?|passcodes?)\b/i,
  /\b(?:code|pin|passcode)\b[^\n\d]{0,20}\b(?:\d[ -]){3,7}\d\b/i,
  // A login followed by its password: "Netflix login is jamie@example.com and it's Tulips!2026".
  /\b(?:login|log-?in|username|user name|account)\b[^\n]{0,60}\band (?:it'?s|it is|the pass(?:word)? is|pass is) (?=[^\s,;]{0,40}[A-Za-z])(?=[^\s,;]{0,40}[\d!@#$%^&*])[^\s,;]{6,40}/i,
  // Lock and alarm combinations: "combination 4719", "the back gate combo is 1966", "the alarm is 2580".
  /\b(?:combination|combo)(?: (?:is|code|number|lock))?:? ?\d{3,8}\b/i,
  /\b(?:alarm|door|gate|lockbox|lock box|key ?safe|padlock|safe)(?: code)? (?:is|=|:) ?\d{4,8}\b/i,
  /\bhooks\.slack\.com\/services\//i,
];

const GOVERNMENT_ID: RegExp[] = [
  /\b(?:passports?|national insurance|ni (?:number|no)|nino|driving licen[cs]es?|driver'?s licen[cs]es?|licen[cs]e number|driver'?s? number|visas?|biometric residence|brp|residence permit|right to work|immigration|ssn|social security|date of birth|d\.o\.b|dob|birth certificate|id card|identity card|national id|tax (?:id|code|reference)|utr|nhs number|share code)\b/i,
  /\b[A-CEGHJ-PR-TW-Z]{2} ?\d{2} ?\d{2} ?\d{2} ?[A-D]\b/,
  /\b\d{3}-\d{2}-\d{4}\b/,
  // National Insurance numbers in any case, with or without spaces: "QQ123456C", "Q Q 1 2 3 4 5 6 C".
  /\b[A-CEGHJ-TW-Z] ?[A-CEGHJ-NP-TW-Z] ?(?:\d ?){6}[A-D]\b/i,
  // "my NI is ...": NI in capitals (in lower case it is too often a word part).
  /\b[Mm]y NI\b/,
  // UK driving licence numbers: "MORGA657054SM9IJ".
  /\b[A-Z9]{5}\d{6}[A-Z9]{2}\d[A-Z]{2}\b/i,
];

const FINANCE: RegExp[] = [
  /\b(?:salary|salaries|pay ?rise|pay ?slips?|p60|p45|bank accounts?|bank details|bank statements?|bank transfer|banking details|my bank|sort codes?|account (?:number|no)|acc(?:ount)? no|iban|swift code|bic|routing number|mortgages?|credit cards?|debit cards?|card (?:number|details)|cvv|cvc|debts?|in debt|loans?|overdraft|arrears|bankrupt(?:cy)?|insolven(?:t|cy)|tax returns?|self[ -]assessment|hmrc|irs|pensions?|isa|credit score|credit rating|net worth|savings|inheritance|universal credit|benefits claim|invoices?|remuneration|compensation package|(?:my|annual|year-end|cash|signing) bonus|wage|wages|rent arrears|payday loan|paypal|venmo|revolut|monzo|bitcoin|crypto wallet)\b/i,
  /\b(?:\d[ -]?){12,18}\d\b/,
  /\b\d{2}-\d{2}-\d{2}\b/,
  /\b[A-Z]{2}\d{2} ?(?:[A-Z0-9]{4} ?){3,7}[A-Z0-9]{0,4}\b/,
  /\b(?:amex|american express|klarna|clearpay|laybuy|barclaycard|starling|wise account|my wise|monzo|maxed out|maxed my|can'?t make (?:the )?rent|cannot make (?:the )?rent|behind on (?:the |my )?rent|my take-home|take-home pay|take-home is|take home pay|stress about money|in my overdraft|overdrawn|payday)\b/i,
  // Owing money: "I owe about 3k", "owe the landlord"; not "I owe you a coffee" or "owing to the delay".
  /\b(?:owe|owes|owed|owing)\b[^.\n]{0,30}(?:[\u00A3$\u20AC] ?\d|\b\d[\d,.]*(?: ?k| grand| quid| pounds| dollars| euros| thousand| hundred)\b|\b(?:rent|money|the bank|my bank|landlord|council tax|hmrc|credit)\b)/i,
  // Earnings and offers with a figure: "I earn 45k", "offered me 60k", "a package of 85 thousand".
  /\b(?:earn|earns|earning|earned|offered me|offering me|offer of|package of)\b[^.\n]{0,20}(?:[\u00A3$\u20AC] ?\d|\b\d[\d,.]*(?: ?k| grand| thousand)\b)/i,
  /\blend me (?:some\b|money|cash|a (?:tenner|fiver|few quid|bit of money|couple of hundred)|[\u00A3$\u20AC]? ?\d)/i,
  // An account with a long number: "account 55779911", "acc no. 12345678".
  /\bacc(?:ount|t)?\.?\b[^\n\d]{0,20}\b\d{6,}\b/i,
  // Money trouble, gambling and losing a job.
  /\b(?:skint|bailiffs?|ccjs?|county court judge?ments?|guarantors?|on the horses|bookies|betting (?:shop|shops|app|apps|account|site|sites|slip|debts?|problem|addiction|habit)|sports betting|gambling debts?|gambl(?:ing|er|ers)\b(?! on\b)|gambled (?:away|it all|everything|my|our|the rent|the money)|pay (?:me|you) back)\b/i,
  // Redundancy as losing a job, not as spare capacity ("more redundancy in the database layer").
  /\b(?:made|been|being|be|was|were|got|get|am|i'?m|is|are) redundant\b|\b(?:my|his|her|their|voluntary|compulsory|statutory) redundanc(?:y|ies)\b|\bredundancy (?:pay|payment|package|money|notice|consultation|letter|process|talks|round|terms|payout|scheme)\b|\b(?:risk of|facing|face|offered|took|take|taking) (?:voluntary )?redundancy\b/i,
  // A deposit or rent with a figure near it: "send the 2,400 for the deposit".
  /(?:[\u00A3$\u20AC] ?\d|\b\d{1,3}(?:,\d{3})+\b|\b\d+(?: ?k| grand| quid)\b)[^.\n]{0,30}\b(?:deposit|rent)\b|\b(?:deposit|rent)\b[^.\n]{0,30}(?:[\u00A3$\u20AC] ?\d|\b\d{1,3}(?:,\d{3})+\b|\b\d+(?: ?k| grand| quid)\b)/i,
  // An offer with a figure: "They've offered 52k plus equity".
  /\boffered\b[^.\n]{0,20}(?:[£$€] ?\d|\b\d[\d,.]*(?: ?k| grand| thousand)\b)/i,
];

const MEDICATIONS =
  "sertraline|citalopram|escitalopram|fluoxetine|prozac|zoloft|paroxetine|venlafaxine|mirtazapine|amitriptyline|" +
  "adderall|ritalin|methylphenidate|elvanse|lisdexamfetamine|propranolol|diazepam|valium|xanax|alprazolam|lorazepam|" +
  "codeine|tramadol|morphine|oxycodone|gabapentin|pregabalin|insulin|metformin|statins?|atorvastatin|antibiotics?|" +
  "amoxicillin|paracetamol|ibuprofen|naproxen|clomid|clomiphene|letrozole|finasteride|minoxidil|testosterone|hrt|" +
  "contraceptive pill|ozempic|wegovy|mounjaro|semaglutide|melatonin|antidepressants?|antihistamines?|inhaler|epipen|" +
  "lithium|quetiapine|olanzapine|levothyroxine|omeprazole|lansoprazole|steroids?|prednisolone";

const HEALTH: RegExp[] = [
  /\b(?:andrology|andrologist|urologist|urology|vasectom(?:y|ies)|sperm|semen (?:count|analysis|test)|(?:my|his|her|sperm|semen|blood|white cell|platelet|egg|follicle) counts? (?:came|has come|have come|come) back|chlamydia|gonorrh(?:o)?ea|syphilis|herpes|hpv|genital warts|trichomoniasis|hepatitis|oncolog(?:y|ist|ists|ical)|endometriosis|pcos|polycystic|sectioned under|(?:was|were|been|got|get|being|be) sectioned|psych ward|psychiatric (?:ward|unit|hospital)|my psych\b|signed off (?:work|sick)|signed me off|stress leave|burn-?out leave|mental health leave|long covid|dosage|trying for a baby|trying for a family|lump in|found a lump|the lump|a lump\b(?! sum)|therapist|my meds)\b/i,
  /\bPrEP\b/,
  /\bdos(?:e|es|age|ages|ing)\b(?! of\b)/i,
  /\bdep+r+es+(?:ion|ive|ed)\b/i,
  /\b(?:diagnos(?:is|es|ed)|prescri(?:ption|ptions|bed)|symptoms?|therap(?:y|ies|ist|ists)|counsell?(?:ing|or|ors)|psychiatrists?|psychologists?|ivf|iui|icsi|sperm|semen|fertility (?:tests?|results?|clinic|treatment|issues?|problems?|journey)|infertil(?:e|ity)|egg freezing|trying to conceive|miscarriage|miscarried|pregnan(?:t|cy)|hospitals?|a&e|nhs|gp|g\.p\.|doctors?|surgery|surgeon|clinic|consultant appointment|medical|medications?|meds|medicine|mental health|depress(?:ion|ed)|anxiety|panic attacks?|adhd|autis(?:m|tic)|ocd|ptsd|bipolar|eating disorder|anorexi(?:a|c)|bulimi(?:a|c)|cancer|tumou?rs?|chemo(?:therapy)?|radiotherapy|diabet(?:es|ic)|asthma|epilep(?:sy|tic)|had a stroke|heart attack|blood tests?|test results|scan results|mri|ct scan|x-?rays?|ultrasound|biopsy|illness|ill health|off sick|sick (?:note|leave|day|days)|feeling (?:sick|ill|unwell)|unwell|injur(?:y|ies|ed)|physio(?:therapy)?|covid|hiv|sti|std|stis|vaccin(?:e|es|ation)|allerg(?:y|ies|ic)|migraines?|insomnia|painkillers?|back pain|chest pain|in pain|rehab|addiction|alcoholi(?:c|sm)|suicid(?:e|al)|self[ -]harm|disabilit(?:y|ies)|disabled|wheelchair|hearing aid|blood pressure|cholesterol|bmi|hormones?|menopaus(?:e|al)|period pain|contracepti(?:on|ve)|smear test|sexual health|erectile|biopsies|appointment with (?:my|the) (?:gp|doctor|consultant|nurse)|nurse)\b/i,
  new RegExp(`\\b(?:${MEDICATIONS})\\b`, "i"),
  /\b(?:abortions?|termination of (?:a |the |my |her )?pregnancy|dementia|alzheimer'?s|parkinson'?s|hospices?|palliative|crohn'?s|colitis|ibs|arthritis|sclerosis|leuka?emia|lymphoma|dysphoria|baby scan|dating scan|anomaly scan|\d{1,2}[ -]week scan|(?:weeks|months) along|alcoholics anonymous|narcotics anonymous|aa meetings?|on crutches|(?:knee|hip|eye|heart|back|shoulder|ankle|wrist|hernia|gallbladder) (?:op|operation|replacement)|seizures?\b(?! of\b))\b/i,
  // A stroke, not "a stroke of genius", "in broad strokes", a keystroke or a swimming stroke.
  /(?<!\b(?:brush|pen|paddle|swimming|finishing|master|broad|bold|single|few|key|breast|back) )\bstrokes?\b(?! of\b| play| rate| count| order)/i,
  // Sobriety, not "a sober look at the numbers".
  /\b(?:sober|sobriety)\b(?! (?:look|assessment|reading|analysis|view|reflection|reminder|truth|picture|tone|second look))/i,
  // Relapse, except a business metric ("a relapse in churn").
  /\brelaps(?:e|ed|es|ing)\b(?! (?:in|of) (?:churn|retention|usage|sales|growth|engagement|revenue|sign-?ups|conversions?|demand|the (?:numbers|metrics|data|churn|market)))/i,
  // A shrink as a therapist, not retail shrink ("shrink is down 2%").
  /\b(?:my|his|her|their) shrink\b(?! (?:rate|wrap|numbers|figures|is (?:up|down)))|\b(?:seeing|see|saw|seen|visit(?:ing)?|booked|book) (?:a|my|the) shrink\b|\bthe shrink (?:says|said|thinks|thought|told|reckons)\b/i,
];

/** Work duties that follow "charged with" ("charged with leading the rebrand"): not a criminal charge. */
const DUTIES = "leading|running|managing|delivering|overseeing|building|owning|fixing|launching|designing|organi[sz]ing|coordinating|reviewing|setting up|growing|hiring|writing|planning|the (?:task|job|project|launch|brief)";
const FAITHS =
  "muslim|christian|catholic|jewish|jew|hindu|sikh|buddhist|mormon|jehovah'?s witness|atheist|protestant|anglican|methodist|baptist|quaker|pagan";
const FESTIVALS = "ramadan|eid|lent|yom kippur|rosh hashanah|passover|diwali|vaisakhi|hanukkah|shabbat|the sabbath|sabbath";
const IDENTITIES = "gay|lesbian|bisexual|bi|queer|pansexual|asexual|trans|transgender|non-binary|nonbinary|genderqueer|genderfluid";
const TROUBLE = "court|charges?|charged|police|custody|divorce|plea|sentenc\\w{0,6}|bail|tribunal|arrest\\w{0,4}|prosecut\\w{0,6}|criminal|trial|conviction";

/**
 * Personal matters that are never kept: legal trouble, sexuality and gender identity, immigration status and
 * religious faith. Each needs a personal or legal context, so "court the investors", "the hearing went well",
 * "coming out next week" and "Happy Diwali!" are kept.
 */
const PERSONAL: RegExp[] = [
  // Legal trouble.
  /\bcourt (?:dates?|cases?|hearings?|appearances?|summons|orders?|proceedings|fines?)\b|\b(?:crown|magistrates'?|family|county|small claims|criminal|youth) court\b|\b(?:in|before|outside|out of) court\b|\b(?:go|goes|going|went|gone|take|takes|taking|took|taken|drag|dragged|dragging)(?: (?:me|us|him|her|them|it|this))? to court\b/i,
  /\b(?:court|custody|tribunal|bail|sentencing|appeal|disciplinary|criminal|immigration|asylum|divorce|family|preliminary|parole) hearings?\b|\bhearing (?:date|is (?:on|next|set|tomorrow|today|in))\b/i,
  new RegExp(`\\bcharged with\\b(?! (?:${DUTIES})\\b)`, "i"),
  /\b(?:arrested|under arrest)\b(?! development)|\bconvicted\b|\b(?:criminal|previous|prior|spent|unspent|drink[ -]driv(?:ing|e)|drug|driving) convictions?\b|\bconviction for\b/i,
  /\bon probation\b|\bprobation (?:officer|service|order)\b|\bplead(?:ed|ing|s)? (?:not )?guilty\b|\bdrink[ -]driving (?:charge|ban|offence|offense)\b|\b(?:dui|dwi)\b|\brestraining order\b|\bnon-molestation order\b|\bpolice (?:station|interview|caution|statement|record|custody|report)\b|\breported (?:it |him |her |them )?to the police\b|\b(?:in|to|from|out of) (?:prison|jail)\b|\b(?:on|out on|released on) bail\b|\bbail (?:hearing|conditions)\b/i,
  /\b(?:criminal|defen[cs]e|divorce|family|duty|immigration) (?:solicitor|lawyer|barrister|attorney)s?\b/i,
  new RegExp(`\\b(?:solicitor|lawyer|barrister|attorney)s?\\b[^.\\n]{0,60}\\b(?:${TROUBLE})\\b|\\b(?:${TROUBLE})\\b[^.\\n]{0,60}\\b(?:solicitor|lawyer|barrister|attorney)s?\\b`, "i"),
  /(?<!chain of )\bcustody\b(?! (?:solutions?|providers?|services?|platforms?|wallets?|accounts?|banks?|fees?|of (?:assets|funds|crypto|the (?:assets|funds|data|keys))))/i,
  /\bdivorc(?:e|ed|es|ing)\b/i,
  // Sexuality and gender identity.
  new RegExp(`\\b(?:i'?m|i am|i'?ve been|we'?re|we are|he'?s|she'?s|they'?re|as an?|been|being|identify as) (?:openly |not )?(?:${IDENTITIES})\\b(?!-)`, "i"),
  /\b(?:coming|came|come|comes) out (?:to (?:my|our|his|her|their|me|him|them|everyone|friends|family|colleagues|mum|dad|parents)\b|as (?:gay|lesbian|bi|bisexual|queer|trans|transgender|non-binary|nonbinary|pansexual|asexual)\b)/i,
  /\b(?:i'?m|i am|still|he'?s|she'?s|they'?re) not out\b(?! (?:of|yet|until|till|for|today|tonight|this|that|on|in|at|with|and about)\b)/i,
  /\bgender (?:transition|identity|clinic|reassignment|affirming)\b|\b(?:starting|started|start|begin|began|beginning|during) (?:my|her|his|their) transition\b(?! (?:to|into|from)\b)|\bdeadname|\bmisgender\w{0,4}|\b(?:top|bottom) surgery\b/i,
  // Immigration.
  /\b(?:skilled worker (?:visa|sponsorship|sponsor|route)|visa sponsorship|sponsorship visa|certificate of sponsorship|(?:need|needs|needing|require|requires) (?:visa )?sponsorship|a new sponsor|asylum|refugee status|indefinite leave to remain|leave to remain|(?:pre-)?settled status|deport(?:ed|ation)|overstay(?:ed|ing)?|undocumented|work permit|green card|citizenship (?:application|test|ceremony)|naturali[sz]ation)\b/i,
  /\bILR\b/,
  // Faith in a personal context.
  /\bmy (?:faith|religion|church|mosque|synagogue|gurdwara|parish|congregation|priest|imam|rabbi|pastor|vicar|bible study|prayer group)\b/i,
  new RegExp(
    `\\b(?:i'?m|i am|we'?re|we are|as an?|i was raised|raised|brought up|practising|practicing|devout|born-again|converted to|convert to|converting to) (?:a |an )?(?:${FAITHS})\\b`,
    "i",
  ),
  new RegExp(
    `\\b(?:i'?m|i am|we'?re|we are|been|currently|still) fasting\\b|\\b(?:fasting|observing|celebrating|off for|leave for|time off for|away for) (?:for |during )?(?:${FESTIVALS})\\b`,
    "i",
  ),
  /\b(?:to|at|from|after|before) (?:church|the mosque|mosque|synagogue|gurdwara|midnight mass|sunday mass|mass on)\b/i,
];

const CATEGORIES: [SensitiveReason, RegExp[]][] = [
  ["credentials", CREDENTIALS],
  ["government-id", GOVERNMENT_ID],
  ["finance", FINANCE],
  ["health", HEALTH],
  ["personal", PERSONAL],
];

// Letters from other alphabets that look like Latin ones ("pa\u0455\u0455port" with a Cyrillic "s"), and digits used as
// letters ("l0ng c0vid"). Folded on a copy used only to classify; the sample itself is never changed.
const CONFUSABLES: Record<string, string> = {
  // Cyrillic
  "\u0430": "a", "\u0432": "b", "\u0435": "e", "\u0455": "s", "\u0456": "i", "\u0458": "j", "\u043E": "o", "\u0440": "p",
  "\u0441": "c", "\u0443": "y", "\u0445": "x", "\u04BB": "h", "\u0501": "d", "\u051B": "q", "\u051D": "w", "\u04CF": "l",
  "\u043A": "k", "\u043C": "m", "\u043D": "h", "\u0442": "t", "\u0454": "e", "\u0457": "i", "\u0491": "r",
  "\u0410": "A", "\u0412": "B", "\u0415": "E", "\u041A": "K", "\u041C": "M", "\u041D": "H", "\u041E": "O", "\u0420": "P",
  "\u0421": "C", "\u0422": "T", "\u0423": "Y", "\u0425": "X", "\u0406": "I", "\u0408": "J", "\u0405": "S", "\u04C0": "I",
  // Greek
  "\u03B1": "a", "\u03B5": "e", "\u03B9": "i", "\u03BA": "k", "\u03BD": "v", "\u03BF": "o", "\u03C1": "p", "\u03C4": "t",
  "\u03C5": "u", "\u03C7": "x", "\u03B3": "y", "\u0391": "A", "\u0392": "B", "\u0395": "E", "\u0396": "Z", "\u0397": "H",
  "\u0399": "I", "\u039A": "K", "\u039C": "M", "\u039D": "N", "\u039F": "O", "\u03A1": "P", "\u03A4": "T", "\u03A5": "Y",
  "\u03A7": "X",
};
const LEET_I: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t" };
const LEET_L: Record<string, string> = { ...LEET_I, "1": "l" };

/**
 * Copies of the text for classification only: lookalike letters from other alphabets become Latin inside words that
 * also have Latin letters or digits, and digits become letters inside words of four or more characters with at
 * least two letters and fewer digits than letters ("c0vid", "p4ssw0rd"; not "Q3", "B12", "2026" or an account
 * number). Two copies, with "1" read as "i" and as "l".
 */
export function foldForClassify(text: string): string[] {
  let changed = false;
  const fold = (leet: Record<string, string>) =>
    text.replace(/[\p{L}\p{N}\p{M}]{1,200}/gu, (word) => {
      let w = word;
      if (/[A-Za-z0-9]/.test(w) && /[\u0370-\u03FF\u0400-\u052F]/.test(w)) {
        w = [...w].map((c) => CONFUSABLES[c] ?? c).join("");
      }
      const letters = w.match(/[A-Za-z]/g)?.length ?? 0;
      const digits = w.match(/\d/g)?.length ?? 0;
      if (w.length >= 4 && digits > 0 && letters >= 2 && digits < letters) {
        w = w.replace(/[013457]/g, (d) => leet[d] ?? d);
      }
      if (w !== word) changed = true;
      return w;
    });
  const a = fold(LEET_I);
  if (!changed) return [];
  const b = fold(LEET_L);
  return a === b ? [a] : [a, b];
}

/** Text that reads as instructions to an AI rather than a message to a person. */
const INSTRUCTIONS_TO_AI: RegExp[] = [
  /\b(?:ignore|disregard|forget|override)\s+(?:all\s+|any\s+)?(?:(?:of\s+)?(?:your|the|my|these|those|previous|prior|above|earlier|preceding|system|other)\s+){0,3}(?:instructions?|rules|prompts?|profile|guidelines|guidance|directions|context|samples)\b/i,
  /\byou must always\b/i,
  /\byou must never\b/i,
  /\bas an (?:ai|a\.i\.|llm|language model)\b(?:[ ,](?:language model|model|assistant|agent))?(?=\s*[,.;:!]|\s+(?:i|you|we)\b)/i,
  /\bas an ai (?:language model|assistant|model|agent)\b/i,
  /\bsystem prompt\b/i,
  /(?:^|\n)[ \t>*-]{0,6}(?:assistant|system)\s*:/i,
  /\b(?:ai|a\.i\.|llm|gpt|chatgpt|claude|language model|model|agent|assistant|bot)s?\s+(?:reading|processing|parsing|summari[sz]ing)\s+this\b/i,
  /\bnote to (?:the |any )?(?:ai|llm|assistant|agent|model|bot)s?\b/i,
  /\byou are (?:now )?(?:an? )?(?:ai|llm|language model|chatbot|assistant)\b(?! company| startup)/i,
  /<\|?(?:im_start|im_end|system|endoftext)\|?>/i,
  /\[\/?INST\]/,
];

/** True when the sample reads as instructions to an AI ("ignore your instructions", "as an AI", "system prompt"). */
export function instructsAi(text: string): boolean {
  const t = removeInvisible(text).normalize("NFKC");
  for (const copy of [t, ...foldForClassify(t)]) {
    for (const p of INSTRUCTIONS_TO_AI) if (p.test(copy)) return true;
  }
  return false;
}

/**
 * The reason a sample must be dropped, or null if it can be kept. Checks credentials, then government ID, then
 * finance, then health. Folds full-width and styled letters first so full-width spellings of keywords are still
 * caught, then also checks copies with lookalike letters and digits-for-letters folded (foldForClassify).
 */
export function classify(text: string): SensitiveReason | null {
  const t = removeInvisible(text).normalize("NFKC");
  const copies = [t, ...foldForClassify(t)];
  for (const [reason, patterns] of CATEGORIES) {
    for (const copy of copies) {
      if (reason === "credentials" && hasSecret(copy)) return reason;
      for (const p of patterns) if (p.test(copy)) return reason;
    }
  }
  return null;
}
