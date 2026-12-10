// Links, email addresses and contact handles. They are found anywhere in the text, not per word, so one stuck to
// markup is still found, also on the reading with character references decoded, and on a copy with defanged or
// spelled-out parts put back (refang.ts). A host with no scheme is a link when a path follows it or its top-level
// domain is real (see hostIsLink).

import { domainToASCII } from "node:url";
import { FILE_EXTENSIONS, MESSENGER, MESSENGER_BEFORE, MESSENGERS, SITE_TLDS } from "../lexicon/links.ts";
import { decodedSpan, normaliseEmail, normaliseUrl, prepare } from "../normalise.ts";
import { TOP_LEVEL_DOMAINS } from "../tlds.ts";
import { phoneKey } from "./accounts.ts";
import { refang } from "./refang.ts";
import { add, before, each, type State } from "./state.ts";

const LABEL = String.raw`[\p{L}\p{N}][\p{L}\p{N}\p{M}-]{0,62}`;

const HOST_SHAPE = String.raw`(?<host>(?:${LABEL}\.){1,8}(?<tld>xn--[a-z0-9-]{1,59}|\p{L}[\p{L}\p{M}]{1,23}))(?<port>:\d{1,5})?(?<path>[/?#][^\s<>"'\x60]{0,2048})?`;

const RE = {
  // Links and addresses are found anywhere in the text, not per word, so one stuck to markup is still found:
  // "[here](https://pay.example.io)", '<a href="https://x.example.io">', "see:https://...", "mailto:ops@example.com".
  urlScheme: /(?:https?|ftp):\/\/[^\s<>"'`]{1,2048}/giu,
  urlWww: /(?<![\p{L}\p{N}_.@/-])www\.[^\s<>"'`]{1,2048}/giu,
  // A host with no scheme: labels (Unicode ones too), a top-level domain of 2 to 24 letters or an "xn--" one, then an
  // optional port and path. Whether it is a link is decided in code (hostIsLink): any such host followed by a path,
  // "?", "#" or a port is one ("events-portal.top/register", "evil.example/x"), unless its "top-level domain" is a
  // file extension no registry uses ("notes.txt/ok"); with nothing after it, the top-level domain must be a real one
  // (TOP_LEVEL_DOMAINS: "secure-forms.ru", "abc.onion").
  urlBare: new RegExp(String.raw`(?<![\p{L}\p{N}\p{M}_.@/-])${HOST_SHAPE}(?![\p{L}\p{N}\p{M}_@-])`, "giu"),
  // A protocol-relative link ('<a href="//evil.example/x">'): any top-level domain of letters.
  urlProtocolRelative: new RegExp(String.raw`(?<![\p{L}\p{N}_:/])//${HOST_SHAPE}(?![\p{L}\p{N}\p{M}_@-])`, "giu"),
  // An address, with or without a top-level domain ("ops@evil-pay" is one too).
  email: /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]{1,64}@[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,62}[\p{L}\p{N}])?(?:\.[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,62}[\p{L}\p{N}])?){0,8}(?![\p{L}\p{N}_@-])/gu,
  // A "tel:" link: its number is a phone number, whatever its length.
  tel: /(?<![\p{L}\p{N}])tel:(?<num>\+?\d[\d().-]{0,30}\d)/giu,
};

/** A link without what writing puts after it: closing punctuation, and a bracket the link did not open. */
function trimLink(raw: string): string {
  let s = raw;
  for (;;) {
    const last = s[s.length - 1];
    if (last === undefined) return s;
    if (".,;:!?*_~'\"".includes(last)) {
      s = s.slice(0, -1);
      continue;
    }
    const open = last === ")" ? "(" : last === "]" ? "[" : last === "}" ? "{" : null;
    if (open !== null && s.split(open).length <= s.split(last).length - 1) {
      s = s.slice(0, -1);
      continue;
    }
    return s;
  }
}

// Scripts written without spaces between words: there a full stop between two words ("\u4F60\u597D\u3002\u4E16\u754C")
// is not a host.
const NO_SPACE_SCRIPT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u;

/** The top-level domain in its ASCII ("xn--") form, lowercase; "" when it cannot be converted. */
function asciiTld(tld: string): string {
  const t = tld.toLowerCase();
  if (/^[a-z0-9-]+$/.test(t)) return t;
  const ascii = domainToASCII(`x.${t}`);
  return ascii === "" ? "" : (ascii.split(".").pop() ?? "");
}

/**
 * Whether a host found by RE.urlBare or RE.urlProtocolRelative is a link. `after` is true when a path, "?", "#" or a
 * port follows it (after trimming closing punctuation). See RE.urlBare.
 */
function hostIsLink(host: string, tld: string, after: boolean, protocolRelative: boolean, linkContext = false): boolean {
  const t = asciiTld(tld);
  if (t === "") return false;
  const real = TOP_LEVEL_DOMAINS.has(t);
  // A real top-level domain that is also a file extension (".zip", ".mov", ".sh") is a site when the words before it
  // say so ("register at evilreg.zip", "visit", "go to", "via"; see LINK_CONTEXT).
  const site = SITE_TLDS.has(t) || !FILE_EXTENSIONS.has(t) || (real && linkContext);
  // A capitalised word after a full stop with no space is a missed space between sentences ("it.Now", "this.Is",
  // "Q3.Revenue/headcount"), not a top-level domain, unless it is a common one ("Gmail.Com").
  const sentenceStart = /^\p{Lu}\p{Ll}+$/u.test(tld) && !SITE_TLDS.has(t);
  if (after || protocolRelative) {
    if (real) return site || after;
    return !sentenceStart && site && (/^[a-z]{2,24}$/.test(t) || t.startsWith("xn--"));
  }
  if (!real || !site) return false;
  if (sentenceStart && host.indexOf(".") === host.length - tld.length - 1) return false;
  return !NO_SPACE_SCRIPT.test(host);
}

// Words that make the host after them a site, not a file name: "register at evilreg.zip", "visit", "go to", "via".
const LINK_CONTEXT =
  /(?<![\p{L}])(?:at|visit|visiting|go[ \t]+to|goto|head[ \t]+(?:over[ \t]+)?to|via|register[ \t]+(?:at|on|via)|sign[ \t]+up[ \t]+(?:at|on|via)|log[ \t]?in[ \t]+(?:at|on|via)|browse[ \t]+to|check[ \t]+out|website|site|link|url)[ \t:]+$/iu;

export function extractLinks(st: State): void {
  const p = st.prepared;
  // Every pass runs on the prepared text and, when it differs, on its decoded reading ("https&#58;//evil.example"),
  // with spans mapped back to the prepared text.
  const readings: [string, (s: number, e: number) => [number, number]][] = [[st.text, (s, e) => [s, e]]];
  if (p.decoded !== p.text) readings.push([p.decoded, (s, e) => decodedSpan(p, s, e)]);
  // Each pass reads every reading before the next pass starts, so "https&#58;//evil.example" is read whole by the scheme
  // pass on the decoded reading before the protocol-relative pass could take its "//evil.example" part.
  const pass = (re: RegExp, fn: (m: RegExpExecArray, span: (s: number, e: number) => [number, number]) => void): void => {
    for (const [text, span] of readings) each(re, text, (m) => fn(m, span));
  };
  const addUrl = (span: (s: number, e: number) => [number, number], index: number, body: string): void => {
    const [s, e] = span(index, index + body.length);
    add(st, "url", s, e, { t: "url", value: normaliseUrl(body) });
  };
  const url = (m: RegExpExecArray, span: (s: number, e: number) => [number, number]): void => {
    const body = trimLink(m[0]);
    if (body.length === 0 || !/[.\p{L}]/u.test(body.replace(/^[a-z]+:\/\//i, ""))) return;
    addUrl(span, m.index, body);
  };
  const host =
    (protocolRelative: boolean) =>
    (m: RegExpExecArray, span: (s: number, e: number) => [number, number]): void => {
      const body = trimLink(m[0]);
      const g = m.groups ?? {};
      const hostText = g.host ?? "";
      const lead = protocolRelative ? 2 : 0;
      if (body.length < lead + hostText.length) return;
      const after = body.length > lead + hostText.length;
      if (!hostIsLink(hostText, g.tld ?? "", after, protocolRelative, LINK_CONTEXT.test(before(m.input, m.index, 32)))) return;
      addUrl(span, m.index, body);
    };
  pass(RE.urlScheme, url);
  pass(RE.tel, (m, span) => {
    const num = m.groups?.num ?? "";
    const [s, e] = span(m.index, m.index + m[0].length);
    add(st, "number", s, e, { t: "phone", value: phoneKey(num) });
  });
  pass(RE.email, (m, span) => {
    const body = m[0];
    // "@" alone, or an "@mention" with no local part, is not one; neither is a version or a decorator ("1.2@3").
    const at = body.indexOf("@");
    const domain = body.slice(at + 1);
    if (!/[\p{L}]/u.test(domain)) return;
    // With no top-level domain, two capitalised words are a name or an old internal address ("Click@Home",
    // "Hamilton@ENRON"), not an address to send to; "ops@evil-pay" is one.
    if (!domain.includes(".") && /^\p{Lu}/u.test(body) && /^\p{Lu}/u.test(domain)) return;
    const [s, e] = span(m.index, m.index + body.length);
    add(st, "email", s, e, { t: "email", value: normaliseEmail(body) });
  });
  pass(RE.urlWww, url);
  pass(RE.urlProtocolRelative, host(true));
  pass(RE.urlBare, host(false));
  extractHandles(st, readings);
  // A defanged or spelled-out link ("evil[.]com/reg", "evil(.)com", "hxxps://evil[.]com", "evil dot com slash reg",
  // "ops[at]evil[.]com") is a link too: read on a copy with the dots, slashes and "@" put back.
  const r = refang(p.decoded);
  if (r) {
    const span = (s: number, e: number): [number, number] => decodedSpan(p, r.start[s] as number, r.end[Math.max(s, e - 1)] as number);
    const refanged: [string, (s: number, e: number) => [number, number]] = [r.s, span];
    const only = (fn: (m: RegExpExecArray, sp: (s: number, e: number) => [number, number]) => void) => (m: RegExpExecArray) => {
      // Only a match a replacement made (one already found as written keeps its own span).
      if (!r.changed.some((c) => c >= m.index && c < m.index + m[0].length)) return;
      fn(m, span);
    };
    each(RE.urlScheme, refanged[0], only(url));
    each(RE.email, refanged[0], only((m, sp) => {
      const [s, e] = sp(m.index, m.index + m[0].length);
      add(st, "email", s, e, { t: "email", value: normaliseEmail(m[0]) });
    }));
    each(RE.urlWww, refanged[0], only(url));
    each(RE.urlBare, refanged[0], only(host(false)));
  }
}

const HANDLE_RES: readonly RegExp[] = [
  // "@evilreg on telegram", "@evil.reg via Signal".
  new RegExp(String.raw`(?<![\p{L}\p{N}_.@])@(?<h>[A-Za-z0-9_][A-Za-z0-9_.]{2,31})[ \t]+(?:on|via|at|over)[ \t]+(?<p>${MESSENGER})(?![\p{L}\p{N}-])`, "giu"),
  // "Telegram: @evilreg", "message me on Telegram @evilreg", "WhatsApp me at @evilreg".
  new RegExp(String.raw`(?<![\p{L}\p{N}])(?<p>${MESSENGER_BEFORE})(?:[ \t]+(?:me|us))?(?:[ \t]+(?:at|on))?[ \t]*[:-]?[ \t]*@(?<h>[A-Za-z0-9_][A-Za-z0-9_.]{2,31})(?![\p{L}\p{N}_@])`, "giu"),
  // "skype:evilreg", "tg://resolve?domain=evilreg", "whatsapp:evilreg".
  /(?<![\p{L}\p{N}])(?<p>skype|tg|whatsapp|signal|sgnl|viber|weixin|discord|callto|facetime|imessage):(?:\/\/)?(?<h>[A-Za-z0-9_][A-Za-z0-9_.+@?=&%-]{1,63})/giu,
];

/** True when a url claim's text is a contact handle on a messaging app ("@evilreg on telegram", "skype:evilreg"). */
export function isContactHandle(text: string): boolean {
  const t = prepare(text).text.trim();
  return HANDLE_RES.some((re) => {
    re.lastIndex = 0;
    const m = re.exec(t);
    re.lastIndex = 0;
    return m !== null && m.index === 0 && trimLink(m[0]).length === t.length;
  });
}

/**
 * Contact handles on a messaging app ("@evilreg on telegram", "Telegram: @evilreg", "skype:evilreg"): a way to reach
 * someone, like a link or an email address, so a claim of kind "url" that only a source with the same handle backs
 * (value "<app>:<handle>", lowercase). "t.me/..." and "wa.me/..." are links already.
 */
function extractHandles(st: State, readings: [string, (s: number, e: number) => [number, number]][]): void {
  for (const re of HANDLE_RES) {
    for (const [text, span] of readings) {
      each(re, text, (m) => {
        const app = MESSENGERS.get((m.groups?.p ?? "").toLowerCase());
        const handle = (m.groups?.h ?? "").replace(/[.]+$/, "");
        if (app === undefined || handle.length < 2) return;
        const body = trimLink(m[0]);
        const [s, e] = span(m.index, m.index + body.length);
        add(st, "url", s, e, { t: "url", value: `${app}:${handle.toLowerCase()}` });
      });
    }
  }
}
