// Anonymiser: replaces personal details with placeholders. Conservative by design: a false redaction costs a word of
// style, a leak costs someone's privacy. Every pattern is either a linear scan or a regex whose quantifiers are
// bounded, so the run time is linear in the input. Originals are never stored or returned.
import type { Redaction } from "../types.ts";
import { redactSecrets } from "./secrets.ts";
import { removeInvisible } from "./strip.ts";
import {
  ACRONYMS,
  COMMON_WORDS,
  COMPANY_SUFFIXES,
  COMPANY_SUFFIX_LOWER,
  COMPANY_TRIGGERS,
  GREETING_STOP,
  NAME_TRIGGERS,
  PLATFORM_WORDS,
  SENTENCE_START_WORDS,
} from "./wordlists.ts";

export interface AnonymiseOptions {
  /**
   * People and companies to always redact, matched case-insensitively as whole words. Prefix an entry with
   * "company:" (or end it with a company word such as Ltd or Labs) to have it replaced with {company}.
   */
  knownNames?: string[];
  /** The person's own names. Kept as they are. */
  selfNames?: string[];
  /** Proper nouns seen elsewhere (see collectProperNouns), matched case-sensitively, so they are caught at sentence starts too. */
  properNouns?: string[];
  /**
   * Private words such as the person's surname or the name part of their email address. Replaced wherever they
   * appear as a whole word ({name}), and, when at least five letters long, inside any longer token such as a
   * username or a repository path ({handle}). Case does not matter.
   */
  privateTerms?: string[];
}

export interface AnonymiseResult {
  text: string;
  redactions: Redaction[];
}

export const PLACEHOLDERS: Record<Redaction["kind"], string> = {
  name: "{name}",
  company: "{company}",
  email: "{email}",
  phone: "{phone}",
  url: "{link}",
  number: "{number}",
  handle: "{handle}",
  address: "{address}",
};

const KINDS = Object.keys(PLACEHOLDERS) as Redaction["kind"][];

function countOccurrences(text: string, needle: string): number {
  let n = 0;
  let pos = text.indexOf(needle);
  while (pos >= 0) {
    n++;
    pos = text.indexOf(needle, pos + needle.length);
  }
  return n;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const isLetterOrDigit = (ch: string | undefined) => ch !== undefined && /[\p{L}\p{N}]/u.test(ch);
const isDigit = (ch: string | undefined) => ch !== undefined && ch >= "0" && ch <= "9";
const isUpper = (ch: string | undefined) => ch !== undefined && /\p{Lu}/u.test(ch);

// -------------------------------------------------------------------------------------------------------------
// 1. Emails, links and handles: whole whitespace-separated tokens.
// -------------------------------------------------------------------------------------------------------------

const LEAD_PUNCT = new Set(['"', "'", "(", "[", "<", "*", "_", "\u201C", "\u2018", "\u00AB", ",", ";", ":"]);
const TRAIL_PUNCT = new Set(['"', "'", ")", "]", ">", "*", "_", ".", ",", ";", ":", "!", "?", "\u201D", "\u2019", "\u00BB"]);

function isDomainLike(piece: string): boolean {
  const host = piece.replace(/\.+$/, "");
  if (!host.includes(".")) return false;
  const labels = host.split(".");
  if (labels.length < 2) return false;
  for (const label of labels) {
    if (label === "" || !/^[A-Za-z0-9-]{1,63}$/.test(label)) return false;
  }
  const tld = labels[labels.length - 1] ?? "";
  return /^[A-Za-z]{2,24}$/.test(tld);
}

/** An IPv4 address, with or without a port: "192.168.1.20", "10.0.0.5:8080". */
const IP_ADDRESS = /(?:^|[^\d.])(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?(?![\d.]*\d)/;
/** ".com/jamie-rowe" after a space ("calendly .com/jamie-rowe"). */
const DETACHED_TLD = /^\.(?:com|co|uk|org|net|io|ai|me|app|dev|so|xyz|info|biz|eu|de|fr|us)(?:\.[a-z]{2})?(?:\/|$)/i;

function looksLikeLink(core: string): boolean {
  const lower = core.toLowerCase();
  if (lower.includes("://") || lower.startsWith("www.") || lower.startsWith("mailto:")) return true;
  // Query strings ("reset?token=..."), local servers and IP addresses.
  if (core.includes("?") && core.includes("=")) return true;
  if (lower.includes("localhost:") || IP_ADDRESS.test(core) || DETACHED_TLD.test(core)) return true;
  // Any piece between separators that looks like a domain ("site:example.com", "example.com/path").
  for (const piece of core.split(/[^A-Za-z0-9.-]/)) {
    if (piece.length <= 253 && isDomainLike(piece)) return true;
  }
  return false;
}

/**
 * Usernames: words joined by underscores ("jamierowe_ops"), and dotted tokens with a word part of four or more
 * letters and a number part ("jamie.rowe.99"). Not version numbers ("v1.2.3") or abbreviations ("No.1").
 */
function looksLikeHandle(core: string): boolean {
  if (core.length > 100) return false;
  if (/^[\p{L}\p{N}]+(?:_[\p{L}\p{N}]+)+$/u.test(core)) return true;
  if (/^[\p{L}\p{N}]+(?:\.[\p{L}\p{N}]+)+$/u.test(core)) {
    const parts = core.split(".");
    return parts.some((p) => /^\p{L}{4,}$/u.test(p)) && parts.some((p) => /^\p{N}+$/u.test(p));
  }
  return false;
}

// Obfuscated emails: "max(at)example(dot)com", "max [at] example [dot] com", "max at example dot com",
// "max @ example.com". Bounded quantifiers only.
const LOCAL = "[\\p{L}\\p{N}._%+-]{1,64}";
const LABEL = "[\\p{L}\\p{N}-]{1,63}";
const TLD_WORDS = "com|co|uk|org|net|io|ai|me|app|dev|edu|gov|biz|info|eu|de|fr|us|ie";
const BRACKET_AT = "\\s?[\\[({<]\\s?at\\s?[\\])}>]\\s?";
const BRACKET_DOT = "\\s?[\\[({<]\\s?dot\\s?[\\])}>]\\s?";
const OBFUSCATED_EMAILS: RegExp[] = [
  new RegExp(`(?<![\\p{L}\\p{N}._%+-])${LOCAL}${BRACKET_AT}${LABEL}(?:(?:${BRACKET_DOT}|\\.)${LABEL}){1,4}`, "giu"),
  new RegExp(
    `(?<![\\p{L}\\p{N}._%+-])${LOCAL}(?: dot ${LABEL}){0,3} at ${LABEL}(?: dot ${LABEL}){0,3} dot (?:${TLD_WORDS})(?![\\p{L}\\p{N}])`,
    "giu",
  ),
  new RegExp(`(?<![\\p{L}\\p{N}._%+-])${LOCAL} ?@ ${LABEL}(?:\\.${LABEL}){1,4}`, "giu"),
  new RegExp(`(?<![\\p{L}\\p{N}._%+-])${LOCAL} @ ?${LABEL}(?:\\.${LABEL}){1,4}`, "giu"),
];

function redactObfuscatedEmails(text: string): string {
  let t = text;
  for (const re of OBFUSCATED_EMAILS) t = t.replace(re, PLACEHOLDERS.email);
  return t;
}

function redactTokens(text: string): string {
  return text.replace(/\S+/g, (token) => {
    let start = 0;
    let end = token.length;
    while (start < end && LEAD_PUNCT.has(token[start] ?? "")) start++;
    while (end > start && TRAIL_PUNCT.has(token[end - 1] ?? "")) end--;
    let core = token.slice(start, end);
    // Possessive "'s" after an address or domain.
    let tail = "";
    const poss = core.match(/['\u2019]s$/);
    if (poss && core.length > 2) {
      tail = core.slice(-2);
      core = core.slice(0, -2);
    }
    if (core === "" || /^\{[a-z_ ]+\}$/.test(core)) return token;
    let placeholder: string | null = null;
    const at = core.indexOf("@");
    if (at === 0) {
      if (/^@[\p{L}\p{N}_]/u.test(core)) placeholder = core.includes(".", 1) && isDomainLike(core.slice(1)) ? PLACEHOLDERS.url : PLACEHOLDERS.handle;
    } else if (at > 0 && at < core.length - 1) {
      placeholder = PLACEHOLDERS.email;
    } else if (looksLikeLink(core)) {
      placeholder = PLACEHOLDERS.url;
    } else if (looksLikeHandle(core)) {
      placeholder = PLACEHOLDERS.handle;
    }
    if (!placeholder) return token;
    return token.slice(0, start) + placeholder + tail + token.slice(end);
  });
}

// -------------------------------------------------------------------------------------------------------------
// 2. Addresses: UK postcodes, street addresses, flats and units.
// -------------------------------------------------------------------------------------------------------------

const STREET_WORDS =
  "Street|St|Road|Rd|Lane|Ln|Avenue|Ave|Close|Drive|Dr|Way|Place|Pl|Square|Sq|Gardens|Gdns|Crescent|Cres|Court|Ct|" +
  "Terrace|Mews|Hill|Row|Walk|Grove|Park|Parade|Boulevard|Blvd|Embankment|Wharf|Yard|Green|Rise|View";
const NAMED_STREET_WORDS = "Street|Road|Lane|Avenue|Close|Drive|Square|Gardens|Crescent|Terrace|Mews|Boulevard|Parade|Embankment";
const CAP_WORD = "[\\p{Lu}][\\p{L}'\u2019-]{0,30}";

const POSTCODE = /(?<![\p{L}\p{N}])[A-Za-z]{1,2}\d[A-Za-z\d]? ?\d[A-Za-z]{2}(?![\p{L}\p{N}])/gu;
const NUMBERED_STREET = new RegExp(
  `(?<![\\p{L}\\p{N}])\\d{1,4}[A-Za-z]?,? (?:${CAP_WORD} ){1,3}(?:${STREET_WORDS})(?![\\p{L}\\p{N}])\\.?`,
  "gu",
);
const NAMED_STREET = new RegExp(`(?<![\\p{L}\\p{N}])(?:${CAP_WORD} ){1,2}(?:${NAMED_STREET_WORDS})(?![\\p{L}\\p{N}])`, "gu");
const UNIT = /(?<![\p{L}\p{N}])(?:Flat|Apartment|Apt|Unit|Suite)\.? \d{1,5}[A-Za-z]?(?![\p{L}\p{N}])/gu;

/** The letters that start a UK postcode (postcode areas). */
const POSTCODE_AREAS =
  "AB|AL|BA|BB|BD|BH|BL|BN|BR|BS|BT|CA|CB|CF|CH|CM|CO|CR|CT|CV|CW|DA|DD|DE|DG|DH|DL|DN|DT|DY|EC|EH|EN|EX|FK|FY|GL|GU|" +
  "GY|HA|HD|HG|HP|HR|HS|HU|HX|IG|IM|IP|IV|JE|KA|KT|KW|KY|LA|LD|LE|LL|LN|LS|LU|ME|MK|ML|NE|NG|NN|NP|NR|NW|OL|OX|PA|" +
  "PE|PH|PL|PO|PR|RG|RH|RM|SA|SE|SG|SK|SL|SM|SN|SO|SP|SR|SS|ST|SW|SY|TA|TD|TF|TN|TQ|TR|TS|TW|UB|WA|WC|WD|WF|WN|WR|" +
  "WS|WV|YO|ZE|B|E|G|L|M|N|S|W";
/** The first half of a postcode on its own: "SW1A", "NW1", "CV6". Upper case only, so "cv6" in a word is left alone. */
const OUTWARD_CODE = new RegExp(`(?<![\\p{L}\\p{N}_@{/.-])(?:${POSTCODE_AREAS})\\d[A-Z\\d]?(?![\\p{L}\\p{N}_])`, "gu");
/** Any-case outward code next to the word "postcode": "cv6 postcode", "postcode NW1". */
const OUTWARD_NEAR_WORD = /(?<![\p{L}\p{N}])(?:[A-Za-z]{1,2}\d[A-Za-z\d]?(?= (?:postcode|post code|area|district)(?![\p{L}]))|(?<=(?:postcode|post code):? )[A-Za-z]{1,2}\d[A-Za-z\d]?)(?![\p{L}\p{N}])/giu;
/** Codes that look like an outward postcode but are everyday terms. */
const NOT_POSTCODES = new Set(["B2B", "B2C", "B2G", "E2E", "P2P", "CO2", "SO2", "NO2", "S3", "EC2", "G7", "G8", "G20", "M2M"]);
/** A house number left in front of an address placeholder: "71-{address}", "12, {address}", "4a {address}". */
const HOUSE_NUMBER = /(?<![\p{L}\p{N}])\d{1,4}[A-Za-z]?(?:[-\u2013/]\d{1,4}[A-Za-z]?)?(?: ?[-\u2013,/] ?| )\{address\}/gu;

/** Street words matched in any case after a house number ("14 acacia avenue"): the full words only. */
const LOWER_STREET_WORDS =
  "street|road|lane|avenue|close|drive|crescent|terrace|mews|gardens|grove|boulevard|parade|embankment|square|walk";
const NUMBERED_STREET_ANY_CASE = new RegExp(
  `(?<![\\p{L}\\p{N}])\\d{1,4}[A-Za-z]?,? ((?:[\\p{L}'\u2019-]{1,30} ){1,3})(?:${LOWER_STREET_WORDS})(?![\\p{L}\\p{N}])\\.?`,
  "giu",
);
/** Words between a number and a street word that show it is not an address ("a 3 hour drive", "5 miles down the road"). */
const NOT_STREET_WORDS = new Set([
  "the", "a", "an", "down", "up", "along", "to", "on", "of", "in", "at", "by", "my", "our", "your", "his", "her",
  "their", "this", "that", "across", "over", "from", "for", "and", "or", "into", "off", "per", "more", "less",
  "hour", "hours", "hr", "hrs", "minute", "minutes", "min", "mins", "mile", "miles", "km", "day", "days", "week",
  "weeks", "month", "months", "year", "years", "second", "seconds", "people", "times", "metres", "meters", "feet",
  "steps", "yards", "stops", "doors", "houses", "blocks", "car", "cars",
]);
/**
 * Foreign street words after a number: "12 rue de la Paix", "4 calle Mayor", "22 Kerkweg". Not "via": "sent 3 via
 * Slack" is far more common than a number before "via" (Italian addresses put it after: "Via Roma 12").
 */
const FOREIGN_STREET_AFTER_NUMBER = new RegExp(
  `(?<![\\p{L}\\p{N}])\\d{1,4}[A-Za-z]?,? (?:(?:rue|calle|avenida|rua|carrer|viale|corso|piazza|plaza|strasse|stra\u00DFe|laan|weg|gasse|platz)` +
    `(?: (?:de|del|della|delle|dei|di|da|do|dos|das|la|le|les|du|des|van|der|den|het|von|y|e|el|los|las|[\\p{Lu}][\\p{L}'\u2019-]{0,30})){1,4}` +
    `|[\\p{Lu}][\\p{L}-]{0,30}(?:stra\u00DFe|strasse|weg|laan|gasse|platz|allee|straat|gade|vej|v\u00E4gen|gatan))(?![\\p{L}\\p{N}])`,
  "gu",
);
/** Foreign street names with the number after: "Via Roma 12", "Hauptstra\u00DFe 5", "Kerkweg 3". */
const FOREIGN_STREET_BEFORE_NUMBER = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:(?:Rue|Via|Calle|Avenida|Rua|Carrer|Viale|Corso|Piazza|Plaza)(?: (?:de|del|della|di|da|do|la|le|du|des|el|[\\p{Lu}][\\p{L}'\u2019-]{0,30})){1,4}` +
    `|[\\p{Lu}][\\p{L}-]{0,30}(?:stra\u00DFe|strasse|str\\.|weg|laan|gasse|platz|allee|straat|gade|vej|v\u00E4gen|gatan))(?: \\d{1,4}[a-z]?)(?![\\p{L}\\p{N}])`,
  "gu",
);

function redactAddresses(text: string): string {
  return text
    .replace(NUMBERED_STREET_ANY_CASE, (whole, words: string) => {
      const parts = words.trim().split(" ");
      return parts.some((w) => NOT_STREET_WORDS.has(lookupKey(w))) ? whole : PLACEHOLDERS.address;
    })
    .replace(FOREIGN_STREET_AFTER_NUMBER, PLACEHOLDERS.address)
    .replace(FOREIGN_STREET_BEFORE_NUMBER, PLACEHOLDERS.address)
    .replace(NUMBERED_STREET, PLACEHOLDERS.address)
    .replace(UNIT, PLACEHOLDERS.address)
    .replace(POSTCODE, (m) => (/\d/.test(m) && /[A-Za-z]{2}$/.test(m) ? PLACEHOLDERS.address : m))
    .replace(NAMED_STREET, (m) => {
      const first = m.split(" ")[0]?.toLowerCase() ?? "";
      return COMMON_WORDS.has(first) && m.split(" ").length === 2 ? m : PLACEHOLDERS.address;
    })
    .replace(OUTWARD_NEAR_WORD, PLACEHOLDERS.address)
    .replace(OUTWARD_CODE, (m: string, offset: number, all: string) => {
      if (NOT_POSTCODES.has(m) || ACRONYMS.has(m)) return m;
      // "vitamin B12", "vitamins B6 and B12".
      if (/vitamins?\b/i.test(all.slice(Math.max(0, offset - 20), offset))) return m;
      return PLACEHOLDERS.address;
    })
    .replace(HOUSE_NUMBER, PLACEHOLDERS.address);
}

// -------------------------------------------------------------------------------------------------------------
// 3. Phone numbers and figures: a single left-to-right scan.
// -------------------------------------------------------------------------------------------------------------

const ADJACENT_SUFFIXES = ["bn", "mn", "k", "m", "b", "K", "M", "B", "BN", "MN"];
const WORD_SUFFIXES = ["million", "billion", "thousand", "grand", "quid", "pounds", "dollars", "euros", "percent", "per cent"];
const CURRENCY = new Set(["\u00A3", "$", "\u20AC", "\u00A5"]);

interface Figure {
  start: number;
  end: number;
  kind: "phone" | "number" | null;
}

function scanFigure(text: string, i: number): Figure | null {
  const n = text.length;
  const c = text[i];
  let start = i;
  let j = i;
  let currency = false;
  let plus = false;
  let paren = false;
  if (c !== undefined && CURRENCY.has(c)) {
    j = i + 1;
    if (text[j] === " ") j++;
    if (!isDigit(text[j])) return null;
    currency = true;
  } else if (c === "+") {
    j = i + 1;
    if (text[j] === " ") j++;
    if (!isDigit(text[j]) && !(text[j] === "(" && isDigit(text[j + 1]))) return null;
    plus = true;
  } else if (c === "(") {
    if (!isDigit(text[i + 1])) return null;
    paren = true;
    j = i + 1;
  } else if (!isDigit(c)) {
    return null;
  }
  const prevLetter = !currency && !plus && !paren && /\p{L}/u.test(text[i - 1] ?? "");
  let digits = 0;
  let commas = false;
  let slash = false;
  let decimal = false;
  let first = "";
  for (;;) {
    if (text[j] === "(") j++;
    const runStart = j;
    while (j < n && isDigit(text[j])) j++;
    if (j === runStart) break;
    if (first === "") first = text[runStart] ?? "";
    digits += j - runStart;
    // Separator of at most two characters, followed by a digit.
    let k = j;
    let spaces = 0;
    while (k < n && k - j < 2 && " -./(),\u2010\u2011\u2012\u2013".includes(text[k] ?? "x")) {
      if (text[k] === " ") spaces++;
      k++;
    }
    if (k === j || spaces > 1 || !(isDigit(text[k]) || (text[k] === "(" && isDigit(text[k + 1])))) break;
    const sep = text.slice(j, k);
    if (sep === ", ") break; // a list "1, 2, 3", not a figure
    if (sep === ",") commas = true;
    if (sep === "/") slash = true;
    if (sep === ".") decimal = true;
    j = k;
  }
  if (digits === 0) return null;
  let end = j;
  if (text[end] === ")" && paren) end++;
  // Suffixes: %, k/m/bn, or a money word.
  let suffix = false;
  if (text[end] === "%") {
    end++;
    suffix = true;
  } else if (!prevLetter) {
    for (const s of ADJACENT_SUFFIXES) {
      if (text.startsWith(s, end) && !/\p{L}/u.test(text[end + s.length] ?? "")) {
        end += s.length;
        suffix = true;
        break;
      }
    }
    if (!suffix) {
      const after = text.slice(end, end + 12).toLowerCase();
      for (const w of WORD_SUFFIXES) {
        const spaced = " " + w;
        if (after.startsWith(spaced) && !/\p{L}/u.test(text[end + spaced.length] ?? "")) {
          end += spaced.length;
          suffix = true;
          break;
        }
      }
    }
  }
  let kind: Figure["kind"] = null;
  const phoneShaped = !commas && !slash && !currency && !suffix;
  if (phoneShaped && digits >= 7 && (plus || paren || first === "0")) kind = "phone";
  else if (phoneShaped && digits >= 10 && !decimal) kind = "phone";
  else if (digits >= 3 || currency || suffix) kind = "number";
  if (kind !== "phone" && paren) start = i + 1;
  return { start, end, kind };
}

/**
 * All-caps codes of six or more characters that mix letters and digits: booking references ("XK7P9Q"), staff ids
 * ("E1234567"), VAT and licence numbers. Matched whole, before figures, so no part of the code is left.
 */
const CAPS_CODE = /(?<![\p{L}\p{N}_{])[A-Z0-9]{6,40}(?![\p{L}\p{N}_}])/gu;
/** UK number plates in the current format, with a space or a hyphen or without: "LB07 SEO", "lb07-seo", "LB07SEO". */
const NUMBER_PLATE = /(?<![\p{L}\p{N}_{@./-])[A-Za-z]{2}\d{2}[ -]?[A-Za-z]{3}(?![\p{L}\p{N}_}])/gu;

function redactCodes(text: string): string {
  return text
    .replace(NUMBER_PLATE, PLACEHOLDERS.number)
    .replace(CAPS_CODE, (m) => (/[A-Z]/.test(m) && /\d/.test(m) && !ACRONYMS.has(m) ? PLACEHOLDERS.number : m));
}

/** Every Unicode decimal digit (Arabic-Indic, Devanagari, full-width...) as an ASCII digit, so figures are caught. */
const ND = /\p{Nd}/gu;
const digitCache = new Map<string, string>();
export function asciiDigits(text: string): string {
  return text.replace(ND, (d) => {
    if (d >= "0" && d <= "9") return d;
    let ascii = digitCache.get(d);
    if (ascii === undefined) {
      // Decimal digits come in runs of ten (some runs are back to back): count back to the start of the run.
      const cp = d.codePointAt(0) ?? 0;
      let start = cp;
      while (start > 0 && cp - start < 60 && /\p{Nd}/u.test(String.fromCodePoint(start - 1))) start--;
      ascii = String((cp - start) % 10);
      digitCache.set(d, ascii);
    }
    return ascii;
  });
}

function redactFigures(text: string): string {
  let out = "";
  let last = 0;
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (!(isDigit(c) || c === "+" || c === "(" || (c !== undefined && CURRENCY.has(c)))) {
      i++;
      continue;
    }
    const fig = scanFigure(text, i);
    if (!fig) {
      i++;
      continue;
    }
    if (fig.kind) {
      out += text.slice(last, fig.start) + (fig.kind === "phone" ? PLACEHOLDERS.phone : PLACEHOLDERS.number);
      last = fig.end;
    }
    i = Math.max(fig.end, i + 1);
  }
  return last === 0 ? text : out + text.slice(last);
}

const NUMBER_WORDS =
  "a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|" +
  "seventy|eighty|ninety|several|a few|few|half a|a couple of|hundreds of";
const SPELLED_MONEY = new RegExp(
  `(?<![\\p{L}])(?:${NUMBER_WORDS})[ -](?:hundred|thousand|million|billion|grand)(?:[ -](?:pounds|quid|dollars|euros))?(?![\\p{L}])`,
  "giu",
);

/**
 * Words with digits inside them, such as "Shopname2U" or "seller4you": shop names and usernames. Short codes such
 * as B2B, Q3 or MP3 are left alone (they have fewer than five letters).
 */
const GLUED = /(?<![\p{L}\p{N}_@{/.-])\p{L}{1,30}\d{1,6}\p{L}[\p{L}\p{N}]{0,30}(?![\p{L}\p{N}_])/gu;

function redactGlued(text: string, self: Set<string>): string {
  return text.replace(GLUED, (m) => {
    const letters = m.replace(/[^\p{L}]/gu, "");
    if (letters.length < 5 || ACRONYMS.has(m) || self.has(m.toLowerCase())) return m;
    return isUpper(m[0]) ? PLACEHOLDERS.company : PLACEHOLDERS.handle;
  });
}

/** Lower-case private terms, at least three letters, without common words. */
function privateTermList(terms: string[] | undefined, self: Set<string>): string[] {
  const out = new Set<string>();
  for (const raw of terms ?? []) {
    if (typeof raw !== "string") continue;
    const term = removeInvisible(raw).trim().toLowerCase();
    if (term.length < 3 || term.length > 100 || /\s/.test(term) || self.has(term)) continue;
    if (COMMON_WORDS.has(term) || PLATFORM_WORDS.has(term)) continue;
    out.add(term);
  }
  return [...out].sort((a, b) => b.length - a.length);
}

function redactPrivateTerms(text: string, terms: string[]): string {
  if (terms.length === 0) return text;
  // A longer term inside a token ("user/repo", "name123") takes the whole token, so no part of it is left.
  const inside = terms.filter((term) => term.length >= 5);
  let t = text;
  if (inside.length > 0) {
    t = t.replace(/\S+/g, (token) => {
      const lower = token.toLowerCase();
      if (!inside.some((term) => lower.includes(term))) return token;
      const m = /^([("'[\u201C\u2018`]*)(.*?)((?:['\u2019]s)?[)"'\].,;:!?\u201D\u2019`]*)$/su.exec(token);
      const core = (m?.[2] ?? token).toLowerCase();
      const placeholder = inside.includes(core) ? PLACEHOLDERS.name : PLACEHOLDERS.handle;
      return m ? `${m[1] ?? ""}${placeholder}${m[3] ?? ""}` : placeholder;
    });
  }
  const whole = new RegExp(`(?<![\\p{L}\\p{N}{])(?:${terms.map(escapeRegExp).join("|")})(?![\\p{L}\\p{N}}])`, "giu");
  return t.replace(whole, PLACEHOLDERS.name);
}

// -------------------------------------------------------------------------------------------------------------
// 4. Companies and names.
// -------------------------------------------------------------------------------------------------------------

const CO_WORD = "[\\p{Lu}][\\p{L}\\p{N}&'\u2019-]{0,30}";
const COMPANY_SUFFIX_RE = new RegExp(
  `(?<![\\p{L}\\p{N}])((?:${CO_WORD} (?:(?:&|and|of|de) )?){1,3})(${COMPANY_SUFFIXES.map(escapeRegExp).join("|")})(?![\\p{L}\\p{N}])`,
  "gu",
);

/** Lower case with curly apostrophes made straight, for word-list lookups. */
function lookupKey(word: string): string {
  return word.toLowerCase().replace(/\u2019/g, "'");
}

function isCommon(word: string): boolean {
  const lower = lookupKey(word);
  return COMMON_WORDS.has(lower) || PLATFORM_WORDS.has(lower);
}

function redactCompanySuffix(text: string, self: Set<string>): string {
  return text.replace(COMPANY_SUFFIX_RE, (whole, words: string) => {
    const parts = words.split(" ").filter((w) => w !== "");
    let k = 0;
    const skippable = (w: string) => isCommon(w) || ACRONYMS.has(w) || self.has(w.toLowerCase()) || /^(?:&|and|of|de)$/.test(w);
    while (k < parts.length && skippable(parts[k] ?? "")) k++;
    if (k >= parts.length) return whole;
    const kept = parts.slice(0, k).join(" ");
    return (kept ? kept + " " : "") + PLACEHOLDERS.company;
  });
}

interface Known {
  insensitive: string[];
  sensitive: string[];
}

function splitKnown(knownNames: string[], self: Set<string>): { people: Known; companies: Known } {
  const people: Known = { insensitive: [], sensitive: [] };
  const companies: Known = { insensitive: [], sensitive: [] };
  for (const rawEntry of knownNames) {
    if (typeof rawEntry !== "string") continue;
    let entry = removeInvisible(rawEntry).trim().replace(/\s+/g, " ");
    let isCompany = false;
    if (/^company:/i.test(entry)) {
      isCompany = true;
      entry = entry.slice(8).trim();
    }
    if (/^person:/i.test(entry)) entry = entry.slice(7).trim();
    if (entry.length < 2 || entry.length > 100) continue;
    const words = entry.split(" ");
    if (COMPANY_SUFFIX_LOWER.has((words[words.length - 1] ?? "").toLowerCase()) && words.length > 1) isCompany = true;
    const target = isCompany ? companies : people;
    if (!self.has(entry.toLowerCase())) target.insensitive.push(entry);
    if (words.length > 1) {
      for (const w of words) {
        const lower = w.toLowerCase();
        if (w.length < 2 || self.has(lower) || COMPANY_SUFFIX_LOWER.has(lower) || /^(?:&|and|of|de)$/i.test(w)) continue;
        if (isCommon(w)) target.sensitive.push(w[0]?.toUpperCase() + w.slice(1));
        else target.insensitive.push(w);
      }
    }
  }
  return { people, companies };
}

function knownRegex(words: string[], flags: string): RegExp | null {
  const unique = [...new Set(words)].sort((a, b) => b.length - a.length);
  if (unique.length === 0) return null;
  const alt = unique.map((w) => escapeRegExp(w).replace(/ /g, "\\s+")).join("|");
  return new RegExp(`(?<![\\p{L}\\p{N}{])(?:${alt})(?![\\p{L}\\p{N}}])`, flags);
}

function redactKnown(text: string, known: Known, placeholder: string): string {
  let t = text;
  const ins = knownRegex(known.insensitive, "giu");
  if (ins) t = t.replace(ins, placeholder);
  const sen = knownRegex(known.sensitive, "gu");
  if (sen) t = t.replace(sen, placeholder);
  return t;
}

const GREETING = new RegExp(
  "^([ \\t]*(?:hi|hey|hello|hiya|heya|dear|morning|afternoon|evening|good morning|good afternoon|good evening|yo|howdy|greetings)[ \\t,]{1,4})" +
    "((?:(?:mr|mrs|ms|miss|mx|dr|prof|sir)\\.?[ \\t]{1,4})?[\\p{L}][\\p{L}'\u2019-]{0,30}(?:[ \\t]{1,4}[\\p{L}][\\p{L}'\u2019-]{0,30}){0,2})" +
    "(?=[ \\t]{0,4}(?:[,!.:;?\\n]|$))",
  "gimu",
);

function redactGreetings(text: string, self: Set<string>): string {
  return text.replace(GREETING, (whole, prefix: string, target: string) => {
    let words = target.split(/[ \t]+/);
    // "Dear Ms Smith": look past the title.
    if (words.length > 1 && TITLES.has(lookupKey(words[0] ?? "").replace(/\.$/, ""))) return prefix + PLACEHOLDERS.name;
    words = words.filter((w) => w !== "");
    const first = lookupKey(words[0] ?? "").replace(/\.$/, "");
    if (GREETING_STOP.has(first) || self.has(first)) return whole;
    // "Hey, thanks for this." is not a name; "Hi Will," probably is.
    const common = COMMON_WORDS.has(first) || PLATFORM_WORDS.has(first);
    if (common && (words.length > 1 || !isUpper(words[0]?.[0]))) return whole;
    return prefix + PLACEHOLDERS.name;
  });
}

const TITLES = new Set(["mr", "mrs", "ms", "miss", "mx", "dr", "prof"]);

const ABBREVIATIONS = ["e.g.", "i.e.", "mr.", "mrs.", "ms.", "dr.", "vs.", "st.", "prof.", "no.", "approx."];

/** The character before the word at `idx`, skipping spaces, quotes, brackets and bullets (up to 12 of them). */
function charBefore(text: string, idx: number): string | null {
  let j = idx - 1;
  let steps = 0;
  while (j >= 0 && steps < 12 && " \t\"'\u201C\u2018(*_[\u2022-".includes(text[j] ?? "")) {
    j--;
    steps++;
  }
  if (j < 0) return "";
  if (steps >= 12) return null;
  return text[j] ?? "";
}

/** True when the word at `idx` starts a sentence: start of text, a new line, or after . ! ? : (not after "e.g."). */
function isSentenceStart(text: string, idx: number): boolean {
  const ch = charBefore(text, idx);
  if (ch === null) return false;
  if (ch === "" || ch === "\n" || ch === "!" || ch === "?" || ch === ":" || ch === "\u2026") return true;
  if (ch === ".") {
    const j = text.lastIndexOf(".", idx - 1);
    const before = text.slice(Math.max(0, j - 6), j + 1).toLowerCase();
    return !ABBREVIATIONS.some((a) => before.endsWith(a) && !isLetterOrDigit(before[before.length - a.length - 1]));
  }
  return false;
}

/** True right after a colon on the same line ("Brand: Northwind"), where a capitalised word is often a name. */
function isAfterColon(text: string, idx: number): boolean {
  return charBefore(text, idx) === ":";
}

interface Token {
  word: string; // without a trailing possessive
  start: number;
  end: number; // end of `word`
}

const TOKEN = /[\p{L}][\p{L}\p{M}'\u2019-]{0,60}/gu;

function tokenise(text: string): Token[] {
  const out: Token[] = [];
  for (const m of text.matchAll(TOKEN)) {
    const start = m.index;
    const prev = text[start - 1];
    // Skip the inside of placeholders, chunks of over-long words and words glued to digits.
    if (prev === "{" || isLetterOrDigit(prev)) continue;
    // Letters glued to digits ("B2B", "Q3") are codes, handled by the figure pass.
    if (isDigit(text[start + m[0].length])) continue;
    let word = m[0];
    word = word.replace(/(?:['\u2019]s|['\u2019-])$/u, "");
    if (word === "") continue;
    out.push({ word, start, end: start + word.length });
  }
  return out;
}

type Mark = "name" | "company" | null;

function previousWord(text: string, tokens: Token[], k: number): string {
  const prev = tokens[k - 1];
  const cur = tokens[k];
  if (!prev || !cur) return "";
  const gap = text.slice(prev.end, cur.start);
  if (gap.length > 3 || !/^[ ,:]*$/.test(gap)) return "";
  return prev.word.toLowerCase();
}

function isAllCaps(word: string): boolean {
  return word.length >= 2 && word === word.toUpperCase() && /\p{Lu}/u.test(word);
}

/** "P.S.", "P.P.S.", "PS" and "PPS" (any case, with or without the dots): a postscript, never a name. */
const POSTSCRIPT = /(?<![\p{L}\p{N}.])P\.?(?:P\.?)?S(?![\p{L}\p{N}])\.?/giu;

/** Start offsets of the letters inside every postscript marker in the text. */
function postscriptLetters(text: string): Set<number> {
  const out = new Set<number>();
  for (const m of text.matchAll(POSTSCRIPT)) for (let i = 0; i < m[0].length; i++) out.add(m.index + i);
  return out;
}

/** True when the word at `idx` comes right after a postscript marker ("PS Bring the cake"): it starts a sentence. */
function afterPostscript(text: string, idx: number, postscript: Set<number>): boolean {
  let j = idx - 1;
  let steps = 0;
  while (j >= 0 && steps < 4 && " :,-".includes(text[j] ?? "")) {
    j--;
    steps++;
  }
  return steps > 0 && postscript.has(j);
}

/** Decide, for each token, whether it is a name or a company. */
function markTokens(text: string, tokens: Token[], self: Set<string>, proper: Set<string>): Mark[] {
  const marks: Mark[] = tokens.map(() => null);
  const postscript = postscriptLetters(text);
  const candidate = (t: Token | undefined): boolean => {
    if (!t || !isUpper(t.word[0]) || postscript.has(t.start)) return false;
    const lower = lookupKey(t.word);
    if (self.has(lower)) return false;
    if (isAllCaps(t.word)) return !ACRONYMS.has(t.word) && !COMMON_WORDS.has(lower);
    return !isCommon(t.word);
  };
  for (let k = 0; k < tokens.length; k++) {
    const t = tokens[k];
    if (!t || !candidate(t)) continue;
    const prevWord = previousWord(text, tokens, k);
    const kind: Mark = isAllCaps(t.word) || COMPANY_TRIGGERS.has(prevWord) ? "company" : "name";
    // After a colon ("Brand: Northwind") an unfamiliar capitalised word is treated as mid-sentence.
    const start = isSentenceStart(text, t.start) && !isAfterColon(text, t.start);
    // An ordinary English word at the start of a sentence, after a colon ("Packaging: ...") or after a postscript
    // marker ("PS Bring the cake") is not a name. Any other word after "PS" is still treated as mid-sentence, so
    // "PS Priya loved it" loses the name.
    const sentenceStart = isSentenceStart(text, t.start) || afterPostscript(text, t.start, postscript);
    if (sentenceStart && !isAllCaps(t.word) && SENTENCE_START_WORDS.has(lookupKey(t.word))) continue;
    if (proper.has(t.word) || !start || NAME_TRIGGERS.has(prevWord)) {
      marks[k] = kind;
      continue;
    }
    // Sentence start: a run of two capitalised words is a name ("Max Smith said").
    const next = tokens[k + 1];
    if (next && text.slice(t.end, next.start) === " " && candidate(next)) marks[k] = kind;
  }
  return marks;
}

function redactCapitalised(text: string, self: Set<string>, proper: Set<string>): string {
  const tokens = tokenise(text);
  const marks = markTokens(text, tokens, self, proper);
  let out = "";
  let last = 0;
  for (let k = 0; k < tokens.length; k++) {
    const mark = marks[k];
    const t = tokens[k];
    if (!mark || !t) continue;
    out += text.slice(last, t.start) + (mark === "company" ? PLACEHOLDERS.company : PLACEHOLDERS.name);
    last = t.end;
  }
  return last === 0 ? text : out + text.slice(last);
}

/** "{name} {name}" (first and last name) becomes one "{name}". */
function mergeAdjacent(text: string): string {
  return text
    .replace(/\{name\}(?:[ -]\{name\}){1,10}/g, PLACEHOLDERS.name)
    .replace(/\{company\}(?:[ -]\{company\}){1,10}/g, PLACEHOLDERS.company)
    .replace(/\{name\}[ -]\{company\}/g, PLACEHOLDERS.company);
}

function selfSet(selfNames: string[] | undefined): Set<string> {
  const out = new Set<string>();
  for (const s of selfNames ?? []) {
    if (typeof s !== "string") continue;
    for (const part of s.trim().split(/\s+/)) if (part.length >= 2) out.add(part.toLowerCase());
  }
  return out;
}

/**
 * Words that appear capitalised in the middle of a sentence in any of the texts and are not common words: almost
 * always names of people, companies or places. Pass them as `properNouns` so the same word is also caught where it
 * starts a sentence.
 */
export function collectProperNouns(texts: string[], selfNames: string[] = []): string[] {
  const self = selfSet(selfNames);
  const found = new Set<string>();
  for (const raw of texts) {
    const text = removeInvisible(raw);
    const tokens = tokenise(text);
    const marks = markTokens(text, tokens, self, new Set());
    tokens.forEach((t, k) => {
      const start = isSentenceStart(text, t.start) && !isAfterColon(text, t.start);
      if (marks[k] && !start && t.word.length >= 2) found.add(t.word);
    });
  }
  return [...found].sort();
}

/** Replace personal details with placeholders. See docs/onboarding.md for the placeholder list and known gaps. */
export function anonymise(input: string, options: AnonymiseOptions = {}): AnonymiseResult {
  const self = selfSet(options.selfNames);
  const before = new Map(KINDS.map((k) => [k, countOccurrences(input, PLACEHOLDERS[k])]));
  let t = asciiDigits(removeInvisible(input));
  // Proper nouns in this text, found before anything is replaced, so "Max said yes. Thanks Max!" loses both.
  const ownNouns = collectProperNouns([t], options.selfNames ?? []);
  t = redactObfuscatedEmails(t);
  t = redactTokens(t);
  // Second line of defence: a password, key or token the classifier missed becomes {handle}.
  t = redactSecrets(t, PLACEHOLDERS.handle);
  t = redactAddresses(t);
  t = redactPrivateTerms(t, privateTermList(options.privateTerms, self));
  t = redactCodes(t);
  t = redactFigures(t);
  t = t.replace(SPELLED_MONEY, PLACEHOLDERS.number);
  t = redactGlued(t, self);
  const { people, companies } = splitKnown(options.knownNames ?? [], self);
  t = redactKnown(t, companies, PLACEHOLDERS.company);
  t = redactCompanySuffix(t, self);
  t = redactKnown(t, people, PLACEHOLDERS.name);
  t = redactGreetings(t, self);
  const proper = new Set([...(options.properNouns ?? []), ...ownNouns].filter((p) => typeof p === "string" && !self.has(p.toLowerCase())));
  t = redactCapitalised(t, self, proper);
  t = mergeAdjacent(t);
  const redactions: Redaction[] = [];
  for (const kind of KINDS) {
    const placeholder = PLACEHOLDERS[kind];
    const count = countOccurrences(t, placeholder) - (before.get(kind) ?? 0);
    if (count > 0) redactions.push({ kind, placeholder, count });
  }
  return { text: t, redactions };
}

/** Add redaction counts together, one entry per kind, in a stable order. */
export function mergeRedactions(lists: Redaction[][]): Redaction[] {
  const totals = new Map<Redaction["kind"], number>();
  for (const list of lists) for (const r of list) totals.set(r.kind, (totals.get(r.kind) ?? 0) + r.count);
  return KINDS.filter((k) => (totals.get(k) ?? 0) > 0).map((kind) => ({ kind, placeholder: PLACEHOLDERS[kind], count: totals.get(kind) ?? 0 }));
}
