// Payment details and other identifiers, each kept whole as one claim so only a source with the same one backs it:
// crypto wallet addresses, IBANs, UK sort codes, reference codes ("PAYREF-77812") and phone numbers.

import { add, each, type State } from "./state.ts";

const RE = {
  // Crypto wallet addresses: Bitcoin bech32 ("bc1q..."), Ethereum ("0x" and 40 hex digits) and base58 ("1..." or
  // "3...", 26 to 35 characters with capitals, small letters and digits). See extractWallets.
  walletBech32: /(?<![\p{L}\p{N}_])(?:bc1|tb1)[ac-hj-np-z02-9]{11,87}(?![\p{L}\p{N}_])/giu,
  walletEth: /(?<![\p{L}\p{N}_])0x[0-9a-fA-F]{40}(?![\p{L}\p{N}_])/gu,
  walletBase58: /(?<![\p{L}\p{N}_])[13][1-9A-HJ-NP-Za-km-z]{25,34}(?![\p{L}\p{N}_])/gu,
  // An IBAN, written whole or in groups of four: "GB29 NWBK 6016 1331 9268 19". See extractIbans for the checks.
  iban: /(?<![\p{L}\p{N}_.@/-])[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){2,7}(?:[ ]?[A-Z0-9]{1,3})?(?![\p{L}\p{N}_@])/gu,
  // A reference code: capital letters and digits, in up to five parts joined by "-" or "/" ("PAYREF-77812",
  // "INV/2026/0042", "BA2490"). See extractRefCodes for the checks.
  refCode: /(?<![\p{L}\p{N}_.@/-])[A-Z0-9]{1,24}(?:[-/][A-Z0-9]{1,24}){0,4}(?![\p{L}\p{N}_@]|[-/][\p{L}\p{N}])/gu,
  // A phone number: international ("+44 ...") or national ("0...") UK forms, "(0161) 496 0000", "555-123-4567". See extractPhones.
  phone: /(?<![\p{L}\p{N}_.,/:+-])(?:\+|\(?0)[\d \t().-]{8,20}\d(?![\p{N}])/gu,
  phoneUs: /(?<![\p{L}\p{N}_.,/:+-])(?:\(\d{3}\)[ \t]?|\d{3}[.-])\d{3}[ \t.-]\d{4}(?![\p{N}])/gu,
  // A UK sort code: three pairs of digits joined by hyphens. A valid dd-mm-yy date was already taken as a date.
  sortCode: /(?<![\p{L}\p{N}_.,/:-])\d{2}-\d{2}-\d{2}(?![\p{L}\p{N}]|-\d)/gu,
};

/**
 * Crypto wallet addresses, a payment detail like an IBAN: kept whole as an identifier (value as written; a bech32
 * address lowercased), so only a source with the same address backs one. A base58 address needs capitals, small
 * letters and digits, so a long word or number is not one.
 */
export function extractWallets(st: State): void {
  each(RE.walletBech32, st.text, (m) => {
    const lower = m[0].toLowerCase();
    if (m[0] !== lower && m[0] !== m[0].toUpperCase()) return;
    add(st, "number", m.index, m.index + m[0].length, { t: "ident", value: lower });
  });
  each(RE.walletEth, st.text, (m) => {
    add(st, "number", m.index, m.index + m[0].length, { t: "ident", value: m[0].toLowerCase() });
  });
  each(RE.walletBase58, st.text, (m) => {
    const w = m[0];
    if (!/[A-Z]/.test(w) || !/[a-z]/.test(w) || !/\d/.test(w.slice(1))) return;
    add(st, "number", m.index, m.index + w.length, { t: "ident", value: w });
  });
}

/**
 * IBANs: two capital letters, two check digits, then 11 to 30 letters and digits (15 to 34 in all) with at least 8
 * digits, so a product code or a shouted word is not one. Kept whole as one claim, like a sort code; value is the
 * IBAN without spaces.
 */
export function extractIbans(st: State): void {
  each(RE.iban, st.text, (m) => {
    const compact = m[0].replace(/ /g, "");
    if (compact.length < 15 || compact.length > 34 || (compact.match(/\d/g)?.length ?? 0) < 8) return;
    add(st, "number", m.index, m.index + m[0].length, { t: "ident", value: compact });
  });
}

// Codes that mix capitals and digits but name a period or a thing everyone knows, not a reference.
const NOT_REF_CODE = /^(?:(?:FY|CY|Q[1-4]|H[12])[-/]?\d{2,4}|COVID-?19|SARS-?COV-?2)$/;

/**
 * Reference codes: 6 or more capital letters and digits, with at least one of each, written as one word or joined
 * by "-" or "/" ("PAYREF-77812", "INV-2026-0042"). Kept whole as an identifier (compared without separators), so
 * the digits are not also a number and the letters not a name. A payment reference is a detail a pasted request
 * carries (request-only.ts). Runs after dates, so "Q4/2026" or "10-DEC-2026" is not one.
 */
export function extractRefCodes(st: State): void {
  each(RE.refCode, st.text, (m) => {
    const compact = m[0].replace(/[-/]/g, "");
    if (compact.length < 6 || !/[A-Z]/.test(compact) || !/\d/.test(compact) || NOT_REF_CODE.test(m[0])) return;
    add(st, "number", m.index, m.index + m[0].length, { t: "ident", value: compact });
  });
}

/** UK sort codes ("20-45-77"), kept whole as identifiers (value: the digits). See extractNumbers. */
export function extractSortCodes(st: State): void {
  each(RE.sortCode, st.text, (m) => {
    add(st, "number", m.index, m.index + m[0].length, { t: "ident", value: m[0].replace(/\D/g, "") });
  });
}

/** Digits of a phone number, a UK "+44" (or "+44 (0)") folded to a leading "0". */
export function phoneKey(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (raw.trim().startsWith("+44")) return `0${digits.slice(digits.startsWith("440") ? 3 : 2)}`;
  return digits;
}

export function extractPhones(st: State): void {
  const take = (m: RegExpExecArray): void => {
    const raw = m[0];
    const digits = raw.replace(/\D/g, "").length;
    // Ten to fifteen digits, single separators only ("0 1 2" or a run of spaces is not a number someone wrote).
    if (digits < 10 || digits > 15 || /[ \t]{2,}|[.-]{2,}/.test(raw)) return;
    add(st, "number", m.index, m.index + raw.length, { t: "phone", value: phoneKey(raw) });
  };
  each(RE.phone, st.text, take);
  each(RE.phoneUs, st.text, take);
}
