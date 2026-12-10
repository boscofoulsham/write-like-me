// Word tables for payment and money wording (the request warning and the money warning in sources.ts, which documents
// both). Entries are regex source for anyOf (a space outside a character class is a gap), matched case-insensitively
// unless said otherwise.
import { anyOf } from "./regex.ts";

/** Moving money: "transfer", "transferred". */
const TRANSFER = "transfer(?:s|red|ring)?";

/** Account details: "sort code", "account number", "IBAN", "acct", "a/c". */
const ACCOUNT_DETAILS: readonly string[] = ["sort[ \\t-]?codes?", "account (?:number|no\\b)", "iban", "acct", "a\\/c"];

/** A new place to pay: "new payee", "new bank account". */
const NEW_ACCOUNT = "new (?:payee|(?:bank )?account)";

/** What changed details are called after "bank", "account" ...: "bank details", "payment info", "account change". */
const DETAILS = "(?:details|info|information|account|change[sd]?)";

/** Paying: "invoice", "pay", "settle", "remit". */
const PAYING: readonly string[] = [
  "invoices?", "pay", "paid", "paying", "payments?", "payable", "settle[sd]?", "settlement", "settling", "remit(?:s|ted|ting|tance)?",
];

/** Who gets paid, and money held or sent back: "beneficiary", "payee", "deposit", "refund". */
const PAYEES: readonly string[] = ["beneficiar(?:y|ies)", "payees?", "deposit(?:s|ed)?", "refund(?:s|ed|ing)?"];

/** Payment and agreement wording in a request's own words (requestMentionsPayment). */
export const PAYMENT_WORDS: readonly string[] = [
  // Agreements and money moving.
  "as (?:previously |already )?agreed", TRANSFER, "wir(?:e|es|ed|ing)",
  // Accounts and details.
  ...ACCOUNT_DETAILS, `(?:bank(?:ing)?|account|payment) ${DETAILS}`, NEW_ACCOUNT,
  // Paying and payees.
  ...PAYING, "balance", "funds", ...PAYEES,
  // Approvals.
  "I (?:approve|agree to|confirm|accept)", "signed", "go ahead", "approved",
];

/**
 * Money and bank wording in a message someone else wrote (mentionsMoney): PAYMENT_WORDS without the approvals, which
 * a thread uses for its own news ("the budget was approved"), and with crypto wallets.
 */
export const MONEY_WORDS: readonly string[] = [
  // Money moving: "wire" only with what is wired ("wire the funds", "wire it over").
  TRANSFER, "wir(?:e|es|ed|ing) (?:the|it|them|this|that|money|funds|payment|transfer|to|over|us|me)",
  // Accounts and details.
  ...ACCOUNT_DETAILS, `(?:bank(?:ing)?|account|payment|payee) ${DETAILS}`, NEW_ACCOUNT,
  // Paying and what is owed: "the balance", "balance due", not "work-life balance".
  ...PAYING, "outstanding balance", "balance (?:of|due|owed|owing|outstanding)", "(?:the|your|our|remaining) balance", "funds",
  ...PAYEES,
  // Crypto.
  "bitcoin", "crypto(?:currency)?", "wallet address",
];

/** Payment apps and money transfer services ("PayPal me the 50", "Zelle me", "Western Union"). */
export const PAYMENT_APPS: readonly string[] = [
  "pay[ \\t]?pal", "venmo", "zelle", "revolut", "monzo", "cash[ \\t]?app", "western union", "moneygram", "bitcoins?", "btc",
  "usdt", "ethereum", "crypto(?:currency|currencies)?",
];

/** Brands that sell gift cards bought to pay someone ("Apple gift cards", "Steam vouchers"). */
const GIFT_CARD_BRANDS: readonly string[] = ["itunes", "apple", "google play", "amazon", "steam", "ebay", "visa", "prepaid"];

/** More money wording in a message someone else wrote (mentionsMoney), after the payment apps. */
export const MONEY_EXTRA_WORDS: readonly string[] = [
  // Gift cards, vouchers and their codes.
  "gift[ \\t-]?cards?", `${anyOf(GIFT_CARD_BRANDS)} (?:gift )?(?:cards?|vouchers?|codes?)`, "vouchers?",
  "(?:gift|voucher|redemption|claim|scratch) codes?",
  // New or changed payment details: "use our updated details", "the details below".
  "(?:updated|new|revised|attached|below|changed) (?:bank(?:ing)? |payment |account |remittance )?details", "details (?:below|attached)",
  // A change of bank: "we have changed banks", "our new bank", "please update your records".
  "chang(?:ed|ing) (?:(?:our|my|their|its) )?banks?", "new bank(?! holiday)", "update (?:your|our) records",
  "updat(?:e|ed|ing) (?:your|our|the|my|their) (?:bank(?:ing)?|payment) details",
  // What is owed, and who handles it.
  "outstanding (?:amount|sum|invoice|fees?|payment|balance)", "banking (?:partner|provider)", "remittance",
];

/** Words just before a capitalised "Wise" that make it the service ("via Wise"), and just after it ("a Wise transfer"). Case as written. */
export const WISE_BEFORE: readonly string[] = ["via", "through", "using", "with", "on", "by", "over"];
export const WISE_AFTER: readonly string[] = ["transfer", "account", "payment", "app", "card", "details"];

/** Payment verbs before a bare figure ("send the 4,850", "pay 1200 today"). */
export const FIGURE_VERBS: readonly string[] = [
  "send", "sending", "sent", "transfer", "transferring", "process", "processing", "cover", "covering", "pay", "paying",
  "wire", "wiring", "remit", "forward",
];

/** Words allowed between the verb and the figure ("send me the remaining 4,850"). */
export const FIGURE_FILLERS: readonly string[] = [
  "the", "me", "us", "him", "her", "them", "over", "across", "back", "in", "on", "a", "an", "another", "remaining", "full",
  "total", "outstanding",
];

/** Words after a bare figure that leave it a sum, not a count of something ("transfer 1200 today", not "send 100 invites"). */
export const FIGURE_FOLLOWERS: readonly string[] = [
  "to", "by", "via", "today", "tonight", "tomorrow", "now", "asap", "before", "into", "from", "over", "across", "for", "on",
  "in", "please", "instead", "first", "urgently", "immediately", "straight",
];

/** Currency codes and words after an amount ("4850 GBP", "500 euros"). */
export const CURRENCY_WORDS: readonly string[] = ["gbp", "usd", "eur", "aud", "cad", "jpy", "nzd", "pounds?", "quid", "dollars?", "euros?", "sterling"];
