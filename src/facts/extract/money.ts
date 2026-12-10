// Sums of money ("£4,850", "4850 GBP", "five hundred pounds", "$2m") and percentages ("12%", "twelve per cent").

import { currencyCode, magnitude, parseDigits, parseNumberWords } from "../normalise.ts";
import { NUM, PHRASE } from "./blocks.ts";
import { add, each, type State } from "./state.ts";

const RE = {
  moneyPre: new RegExp(
    String.raw`(?<![\p{L}\p{N}_])(?<pre>US\$|AU\$|A\$|CA\$|C\$|NZ\$|[\u00A3$\u20AC\u00A5]|(?:GBP|USD|EUR|AUD|CAD|JPY|NZD)[ \t]?)(?<num>${NUM})(?:(?<magS>k|mn|m|bn|b)(?![\p{L}\p{N}])|[ \t]?(?<magW>thousand|million|billion|trillion|grand)\b)?`,
    "giu",
  ),
  moneySuf: new RegExp(
    String.raw`(?<![\p{L}\p{N}_.,\u00A3$\u20AC\u00A5])(?<num>${NUM})(?:(?<magS>k|mn|m|bn|b)|[ \t]?(?<magW>thousand|million|billion|trillion))?[ \t]?(?<cur>USD|GBP|EUR|AUD|CAD|JPY|NZD|pounds?|quid|dollars?|euros?|grand|sterling)\b`,
    "giu",
  ),
  moneyWords: new RegExp(
    String.raw`(?<![\p{L}\p{N}])(?<words>${PHRASE})[ \t]+(?<cur>pounds?|quid|dollars?|euros?|grand)\b`,
    "giu",
  ),
  pctDigits: new RegExp(
    String.raw`(?<![\p{L}\p{N}_.,])(?<num>${NUM})[ \t]?(?:%|(?:percent|per[ \t]?cent|pct)\b)`,
    "giu",
  ),
  pctWords: new RegExp(String.raw`(?<![\p{L}\p{N}])(?<words>${PHRASE})[ \t]+(?:percent|per[ \t]?cent)\b`, "giu"),
};

export function extractMoney(st: State): void {
  each(RE.moneyPre, st.text, (m) => {
    const g = m.groups ?? {};
    const pre = (g.pre ?? "").trim();
    const value = parseDigits(g.num ?? "") * magnitude(g.magS ?? g.magW);
    add(st, "money", m.index, m.index + m[0].length, { t: "money", value, currency: currencyCode(pre) });
  });
  each(RE.moneySuf, st.text, (m) => {
    const g = m.groups ?? {};
    const cur = (g.cur ?? "").toLowerCase();
    let value = parseDigits(g.num ?? "") * magnitude(g.magS ?? g.magW);
    if (cur === "grand") value *= 1000;
    add(st, "money", m.index, m.index + m[0].length, { t: "money", value, currency: currencyCode(cur) });
  });
  each(RE.moneyWords, st.text, (m) => {
    const g = m.groups ?? {};
    const cur = (g.cur ?? "").toLowerCase();
    let value = parseNumberWords(g.words ?? "");
    if (value === null) return;
    if (cur === "grand") value *= 1000;
    add(st, "money", m.index, m.index + m[0].length, { t: "money", value, currency: currencyCode(cur) });
  });
}

export function extractPercent(st: State): void {
  each(RE.pctDigits, st.text, (m) => {
    const value = parseDigits(m.groups?.num ?? "");
    add(st, "percent", m.index, m.index + m[0].length, { t: "pct", value });
  });
  each(RE.pctWords, st.text, (m) => {
    const value = parseNumberWords(m.groups?.words ?? "");
    if (value === null) return;
    add(st, "percent", m.index, m.index + m[0].length, { t: "pct", value });
  });
}
