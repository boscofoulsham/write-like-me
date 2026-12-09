// HTML to plain text with a single linear scan (no regex over tags), and an HTML entity decoder.

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  rsquo: "\u2019",
  lsquo: "\u2018",
  ldquo: "\u201C",
  rdquo: "\u201D",
  hellip: "\u2026",
  mdash: "\u2014",
  ndash: "\u2013",
  pound: "\u00A3",
  euro: "\u20AC",
  copy: "\u00A9",
  reg: "\u00AE",
  trade: "\u2122",
  bull: "\u2022",
  middot: "\u00B7",
  eacute: "\u00E9",
  egrave: "\u00E8",
  aacute: "\u00E1",
  agrave: "\u00E0",
  ouml: "\u00F6",
  uuml: "\u00FC",
  auml: "\u00E4",
  ccedil: "\u00E7",
  zwj: "",
  zwnj: "",
  shy: "",
};

const ENTITY = /&(#[xX][0-9a-fA-F]{1,6}|#[0-9]{1,7}|[A-Za-z][A-Za-z0-9]{1,9});/g;

/** Decode HTML entities once. Unknown named entities are left as they are; invalid code points are removed. */
export function decodeEntities(s: string): string {
  if (!s.includes("&")) return s;
  return s.replace(ENTITY, (whole, body: string) => {
    if (body.startsWith("#")) {
      const hex = body[1] === "x" || body[1] === "X";
      const code = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return "";
      return String.fromCodePoint(code);
    }
    const named = NAMED_ENTITIES[body.toLowerCase()];
    return named ?? whole;
  });
}

const LOOKS_HTML = /<(?:html|body|div|p|br|span|table|td|tr|a|b|i|u|strong|em|ul|ol|li|font|blockquote|h[1-6])[\s>/]/i;

export function looksLikeHtml(s: string): boolean {
  return LOOKS_HTML.test(s);
}

const BLOCK_TAGS = new Set([
  "br", "p", "div", "li", "tr", "ul", "ol", "table", "h1", "h2", "h3", "h4", "h5", "h6", "hr", "section", "article",
]);
const SKIP_CONTENT_TAGS = new Set(["script", "style", "head", "title", "noscript", "template", "svg"]);
// Markers that start a quoted reply or signature in mail clients' HTML: everything after is dropped.
const QUOTE_MARKERS = [
  "gmail_quote",
  "gmail_signature",
  "moz-cite-prefix",
  "divrplyfwdmsg",
  "appendonsend",
  "yahoo_quoted",
  "outlookmessageheader",
  "x_divrplyfwdmsg",
];

function isNameChar(c: number): boolean {
  return (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 45 || c === 58;
}

/** Index of the "<" of the next "</name" (case-insensitive) at or after `from`, or -1. Linear in the distance scanned. */
function findClosingTag(html: string, name: string, from: number): number {
  let pos = from;
  for (;;) {
    const lt = html.indexOf("</", pos);
    if (lt < 0) return -1;
    if (html.slice(lt + 2, lt + 2 + name.length).toLowerCase() === name) return lt;
    pos = lt + 2;
  }
}

/** Convert HTML to plain text. Drops scripts, styles, comments, quoted replies and anything after a quote marker. */
export function htmlToText(html: string): string {
  const out: string[] = [];
  const n = html.length;
  let i = 0;
  while (i < n) {
    const lt = html.indexOf("<", i);
    if (lt < 0) {
      out.push(html.slice(i));
      break;
    }
    out.push(html.slice(i, lt));
    if (html.startsWith("<!--", lt)) {
      const end = html.indexOf("-->", lt + 4);
      i = end < 0 ? n : end + 3;
      continue;
    }
    const gt = html.indexOf(">", lt + 1);
    if (gt < 0) break; // unterminated tag: drop the rest
    let p = lt + 1;
    const closing = html[p] === "/";
    if (closing) p++;
    const nameStart = p;
    while (p < gt && isNameChar(html.charCodeAt(p))) p++;
    const name = html.slice(nameStart, p).toLowerCase();
    if (!closing) {
      if (name === "blockquote") break;
      const attrs = html.slice(p, gt).toLowerCase();
      if (QUOTE_MARKERS.some((m) => attrs.includes(m))) break;
      if (SKIP_CONTENT_TAGS.has(name)) {
        const end = findClosingTag(html, name, gt + 1);
        if (end < 0) break;
        const endGt = html.indexOf(">", end);
        i = endGt < 0 ? n : endGt + 1;
        continue;
      }
    }
    if (BLOCK_TAGS.has(name)) out.push("\n");
    i = gt + 1;
  }
  return decodeEntities(out.join(""));
}
