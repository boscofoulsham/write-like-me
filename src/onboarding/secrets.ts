// Finds passwords, keys, tokens and codes written inline: "pw is sunshine", "the wifi is Netgear55", an AWS secret,
// a long random-looking token, a link that carries a token. The classifier drops any sample with one of these
// (credentials); the anonymiser replaces any that is left with {handle} as a second line of defence.
// Every pattern is a literal alternation or has bounded quantifiers, so matching is linear in the input.

export interface Span {
  start: number;
  end: number;
}

/** Keywords whose value is a secret whenever it does not read as an ordinary word. */
const STRONG_KEYS = new Set(["pw", "pwd", "pass", "passwd", "password", "passcode", "pin", "token", "secret", "apikey"]);

/**
 * "<keyword> is <value>", "<keyword>: <value>", "<keyword> = <value>", with up to 30 characters between the keyword
 * and "is" ("my pass for the admin panel is ..."), never across a sentence end.
 */
const KEY_VALUE =
  /(?<!\b(?:sort|post|postal|zip|area|dress|country|tax|discount|promo|voucher|referral|colour|color|source|dialling|dialing|airport|product|error|status|house|qr|bar|morse) )\b(pw|pwd|pass|passwd|password|passcode|login|username|user ?name|wi-?fi|router|secret|token|api ?key|key|pin|code)\b[^\n.!?]{0,30}?(?:\s(?:is|was)\s+|\s*[:=]\s*)([^\s,;]{4,80})/gi;

/** Known key and token prefixes. */
const PREFIXED =
  /(?<![A-Za-z0-9_-])(?:ya29\.[A-Za-z0-9_-]{16,}|sk-ant-[A-Za-z0-9_-]{8,}|sk-[A-Za-z0-9_-]{16,}|sk_(?:live|test)_[A-Za-z0-9]{10,}|rk_(?:live|test)_[A-Za-z0-9]{10,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[abprs]-[A-Za-z0-9-]{10,}|(?:AKIA|ASIA)[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|glpat-[A-Za-z0-9_-]{20,}|npm_[A-Za-z0-9]{30,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{4,})/g;

/** Webhook links are credentials on their own. */
const WEBHOOK = /hooks\.slack\.com\/services\/|discord(?:app)?\.com\/api\/webhooks\/|outlook\.office\.com\/webhook\//i;

/** The 40-character shape of an AWS secret access key (checked for mixed case and a digit). */
const AWS_SECRET = /(?<![A-Za-z0-9/+=])[A-Za-z0-9/+]{40}(?![A-Za-z0-9/+=])/g;

/** Runs of token characters long enough to be a key. Checked one by one with looksRandom. */
const TOKEN_RUN = /[A-Za-z0-9+/_.=-]{20,400}/g;

/** Query parameters that carry a secret: "?token=", "&pwd=", "?sig=". */
const SECRET_PARAM =
  /[?&#;](?:token|access_token|id_token|refresh_token|auth|authorization|key|api_key|apikey|secret|client_secret|password|passwd|pwd|pass|sig|signature|x-amz-signature|code|otp|session|sessionid|sid)=/i;

const hasDigit = (s: string) => /\d/.test(s);
const hasUpper = (s: string) => /[A-Z]/.test(s);
const hasLower = (s: string) => /[a-z]/.test(s);

/** A year or a short range ("2026", "2026-27"): never a secret on its own. */
const YEARISH = /^(?:19|20)\d\d(?:[-/]\d{1,4})?$/;

/** The value without quotes or brackets before it and sentence punctuation after it. */
function trimValue(raw: string): { value: string; lead: number } {
  const lead = (/^["'\u201C\u2018(<[]+/u.exec(raw)?.[0] ?? "").length;
  const value = raw.slice(lead).replace(/["'\u201D\u2019)>\].,!?:]+$/u, "");
  return { value, lead };
}

/** Keywords that only ever name a password: any value of four or more characters after them is one ("pw is sunshine"). */
const PASSWORD_KEYS = new Set(["pw", "pwd", "passwd", "password", "passcode"]);

/** True when a value after a keyword reads as a secret rather than an ordinary word. */
function secretValue(keyword: string, value: string): boolean {
  if (value.length < 4 || /^\{[a-z_]+\}$/.test(value)) return false;
  const key = keyword.toLowerCase().replace(/[\s-]/g, "");
  if (PASSWORD_KEYS.has(key)) return true;
  if (STRONG_KEYS.has(key)) {
    // "pw is Hunter22", "secret is wJalr...", "pin is 4719"; not "the token is expired".
    return hasDigit(value) || (hasUpper(value.slice(1)) && hasLower(value)) || value.length >= 16;
  }
  // login, username, wifi, router, key, code: "the wifi is Netgear55"; not "the key is to start early" or
  // "the code is on GitHub".
  if (value.length >= 6 && hasDigit(value) && !YEARISH.test(value)) return true;
  return value.length >= 12 && hasUpper(value) && hasLower(value) && /^[\x21-\x7E]+$/.test(value);
}

/** True when a run of token characters looks like a generated key rather than words, a path or a file name. */
export function looksRandom(token: string): boolean {
  if (token.length < 20) return false;
  if (!hasDigit(token) || !/[A-Za-z]/.test(token)) return false;
  // An IBAN is bank details (finance), not a key.
  if (/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(token)) return false;
  // A run of letters and digits mixed together, 10 or more long ("a0AfH6SMBx3abc..."), or mixed case with a digit
  // anywhere ("wJalrXUtnFEMI/K7MDENG/...").
  for (const run of token.split(/[^A-Za-z0-9]+/)) {
    if (run.length >= 10 && hasDigit(run) && /[A-Za-z]/.test(run)) return true;
  }
  if (hasUpper(token) && hasLower(token)) {
    for (const run of token.split(/[^A-Za-z0-9]+/)) {
      if (run.length >= 10 && hasUpper(run.slice(1)) && hasLower(run)) return true;
    }
  }
  return false;
}

/** The start of a link: "https://", "www.", or "host.tld/". Anchored at the start of a token, so it is linear. */
const LINK_START = /^[("'<[\u201C\u2018]*(?:[a-z][a-z0-9+.-]{0,20}:\/\/|www\.|[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){0,8}\.[A-Za-z]{2,24}\/)/i;

/**
 * Spans of text that hold a secret. Links are checked as a whole (a token in the query string or a webhook path
 * makes the whole link a secret) and are otherwise skipped, so ordinary document links are not flagged.
 */
export function secretSpans(text: string): Span[] {
  const spans: Span[] = [];
  // Links: secret when they carry a token, else blanked out so their ids are not read as keys.
  let rest = "";
  let last = 0;
  for (const m of text.matchAll(/\S+/g)) {
    const link = m[0];
    if (!(link.includes("://") || LINK_START.test(link))) continue;
    const start = m.index;
    if (SECRET_PARAM.test(link) || WEBHOOK.test(link)) spans.push({ start, end: start + link.length });
    rest += text.slice(last, start) + " ".repeat(link.length);
    last = start + link.length;
  }
  const t = last === 0 ? text : rest + text.slice(last);

  KEY_VALUE.lastIndex = 0;
  for (let m = KEY_VALUE.exec(t); m !== null; m = KEY_VALUE.exec(t)) {
    const keyword = m[1] ?? "";
    const raw = m[2] ?? "";
    const { value, lead } = trimValue(raw);
    if (!secretValue(keyword, value)) {
      // Look again from just after this keyword: "login is jamie and pw is Hunter22".
      KEY_VALUE.lastIndex = m.index + keyword.length;
      continue;
    }
    const start = m.index + m[0].length - raw.length + lead;
    spans.push({ start, end: start + value.length });
  }
  for (const m of t.matchAll(PREFIXED)) spans.push({ start: m.index, end: m.index + m[0].length });
  for (const m of t.matchAll(AWS_SECRET)) {
    if (hasUpper(m[0]) && hasLower(m[0]) && hasDigit(m[0])) spans.push({ start: m.index, end: m.index + m[0].length });
  }
  for (const m of t.matchAll(TOKEN_RUN)) {
    // Trim sentence punctuation from the ends of the run.
    const token = m[0].replace(/^[._=-]+/, "").replace(/[._=-]+$/, "");
    if (looksRandom(token)) {
      const start = m.index + m[0].indexOf(token);
      spans.push({ start, end: start + token.length });
    }
  }
  return mergeSpans(spans);
}

function mergeSpans(spans: Span[]): Span[] {
  const sorted = [...spans].sort((a, b) => a.start - b.start || b.end - a.end);
  const out: Span[] = [];
  for (const s of sorted) {
    const prev = out[out.length - 1];
    if (prev && s.start <= prev.end) prev.end = Math.max(prev.end, s.end);
    else out.push({ ...s });
  }
  return out;
}

/** True when the text holds a password, key, token or code written inline. */
export function hasSecret(text: string): boolean {
  return secretSpans(text).length > 0;
}

/** Replace every secret span with `placeholder`. */
export function redactSecrets(text: string, placeholder: string): string {
  const spans = secretSpans(text);
  if (spans.length === 0) return text;
  let out = "";
  let last = 0;
  for (const s of spans) {
    out += text.slice(last, s.start) + placeholder;
    last = s.end;
  }
  return out + text.slice(last);
}
