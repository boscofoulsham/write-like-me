// Sensitive-topic classifier. A sample that touches health, money, government ID or credentials is dropped whole,
// never redacted: these details hide in context that a redactor cannot see. It errs on the side of dropping.
// All patterns are alternations of literals or have bounded quantifiers, so matching is linear.
import type { DroppedSample } from "../types.ts";
import { removeInvisible } from "./strip.ts";

export type SensitiveReason = Extract<DroppedSample["reason"], "health" | "finance" | "government-id" | "credentials">;

const CREDENTIALS: RegExp[] = [
  /\b(?:passwords?|passcodes?|passphrases?|pass word|login details|log-?in details|credentials|api[ _-]?keys?|secret[ _-]?keys?|access[ _-]?tokens?|auth(?:entication)?[ _-]?tokens?|bearer tokens?|private[ _-]?keys?|ssh[ _-]?keys?|recovery (?:codes?|phrase)|seed phrase|one[ -]time (?:codes?|passwords?|passcodes?)|verification codes?|security codes?|2fa codes?|mfa codes?|otp|pin (?:number|code)|login codes?|sign-?in codes?)\b/i,
  /\bPIN\b/,
  /\b(?:sk-[A-Za-z0-9_-]{16}|sk_(?:live|test)_[A-Za-z0-9]{10}|rk_(?:live|test)_[A-Za-z0-9]{10}|gh[pousr]_[A-Za-z0-9]{20}|github_pat_[A-Za-z0-9_]{20}|AKIA[0-9A-Z]{16}|ASIA[0-9A-Z]{16}|xox[abprs]-[A-Za-z0-9-]{10}|AIza[0-9A-Za-z_-]{30}|glpat-[A-Za-z0-9_-]{20}|npm_[A-Za-z0-9]{30})/,
  /-----BEGIN [A-Z ]{0,30}PRIVATE KEY-----/,
  /\beyJ[A-Za-z0-9_-]{20}/,
  /\b(?:code|otp|pin)\b[^\n\d]{0,20}\b\d{4,8}\b/i,
];

const GOVERNMENT_ID: RegExp[] = [
  /\b(?:passports?|national insurance|ni (?:number|no)|nino|driving licen[cs]es?|driver'?s licen[cs]es?|licen[cs]e number|visas?|biometric residence|brp|residence permit|right to work|immigration|ssn|social security|date of birth|d\.o\.b|dob|birth certificate|id card|identity card|national id|tax (?:id|code|reference)|utr|nhs number|share code)\b/i,
  /\b[A-CEGHJ-PR-TW-Z]{2} ?\d{2} ?\d{2} ?\d{2} ?[A-D]\b/,
  /\b\d{3}-\d{2}-\d{4}\b/,
];

const FINANCE: RegExp[] = [
  /\b(?:salary|salaries|pay ?rise|pay ?slips?|p60|p45|bank accounts?|bank details|bank statements?|bank transfer|banking details|my bank|sort codes?|account (?:number|no)|acc(?:ount)? no|iban|swift code|bic|routing number|mortgages?|credit cards?|debit cards?|card (?:number|details)|cvv|cvc|debts?|in debt|loans?|overdraft|arrears|bankrupt(?:cy)?|insolven(?:t|cy)|tax returns?|self[ -]assessment|hmrc|irs|pensions?|isa|credit score|credit rating|net worth|savings|inheritance|universal credit|benefits claim|invoices?|remuneration|compensation package|(?:my|annual|year-end|cash|signing) bonus|wage|wages|rent arrears|payday loan|paypal|venmo|revolut|monzo|bitcoin|crypto wallet)\b/i,
  /\b(?:\d[ -]?){12,18}\d\b/,
  /\b\d{2}-\d{2}-\d{2}\b/,
  /\b[A-Z]{2}\d{2} ?(?:[A-Z0-9]{4} ?){3,7}[A-Z0-9]{0,4}\b/,
];

const MEDICATIONS =
  "sertraline|citalopram|escitalopram|fluoxetine|prozac|zoloft|paroxetine|venlafaxine|mirtazapine|amitriptyline|" +
  "adderall|ritalin|methylphenidate|elvanse|lisdexamfetamine|propranolol|diazepam|valium|xanax|alprazolam|lorazepam|" +
  "codeine|tramadol|morphine|oxycodone|gabapentin|pregabalin|insulin|metformin|statins?|atorvastatin|antibiotics?|" +
  "amoxicillin|paracetamol|ibuprofen|naproxen|clomid|clomiphene|letrozole|finasteride|minoxidil|testosterone|hrt|" +
  "contraceptive pill|ozempic|wegovy|mounjaro|semaglutide|melatonin|antidepressants?|antihistamines?|inhaler|epipen|" +
  "lithium|quetiapine|olanzapine|levothyroxine|omeprazole|lansoprazole|steroids?|prednisolone";

const HEALTH: RegExp[] = [
  /\b(?:diagnos(?:is|es|ed)|prescri(?:ption|ptions|bed)|symptoms?|therap(?:y|ies|ist|ists)|counsell?(?:ing|or|ors)|psychiatrists?|psychologists?|ivf|iui|icsi|sperm|semen|fertility (?:tests?|results?|clinic|treatment|issues?|problems?|journey)|infertil(?:e|ity)|egg freezing|trying to conceive|miscarriage|miscarried|pregnan(?:t|cy)|hospitals?|a&e|nhs|gp|g\.p\.|doctors?|surgery|surgeon|clinic|consultant appointment|medical|medications?|meds|medicine|mental health|depress(?:ion|ed)|anxiety|panic attacks?|adhd|autis(?:m|tic)|ocd|ptsd|bipolar|eating disorder|anorexi(?:a|c)|bulimi(?:a|c)|cancer|tumou?rs?|chemo(?:therapy)?|radiotherapy|diabet(?:es|ic)|asthma|epilep(?:sy|tic)|had a stroke|heart attack|blood tests?|test results|scan results|mri|ct scan|x-?rays?|ultrasound|biopsy|illness|ill health|off sick|sick (?:note|leave|day|days)|feeling (?:sick|ill|unwell)|unwell|injur(?:y|ies|ed)|physio(?:therapy)?|covid|hiv|sti|std|stis|vaccin(?:e|es|ation)|allerg(?:y|ies|ic)|migraines?|insomnia|painkillers?|back pain|chest pain|in pain|rehab|addiction|alcoholi(?:c|sm)|suicid(?:e|al)|self[ -]harm|disabilit(?:y|ies)|disabled|wheelchair|hearing aid|blood pressure|cholesterol|bmi|hormones?|menopaus(?:e|al)|period pain|contracepti(?:on|ve)|smear test|sexual health|erectile|biopsies|appointment with (?:my|the) (?:gp|doctor|consultant|nurse)|nurse)\b/i,
  new RegExp(`\\b(?:${MEDICATIONS})\\b`, "i"),
];

const CATEGORIES: [SensitiveReason, RegExp[]][] = [
  ["credentials", CREDENTIALS],
  ["government-id", GOVERNMENT_ID],
  ["finance", FINANCE],
  ["health", HEALTH],
];

/**
 * The reason a sample must be dropped, or null if it can be kept. Checks credentials, then government ID, then
 * finance, then health. Folds full-width and styled letters first so full-width spellings of keywords are still caught.
 */
export function classify(text: string): SensitiveReason | null {
  const t = removeInvisible(text).normalize("NFKC");
  for (const [reason, patterns] of CATEGORIES) {
    for (const p of patterns) if (p.test(t)) return reason;
  }
  return null;
}
