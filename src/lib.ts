// The library entry point (package.json "exports"): the tell checker, the fact checker and the profile loader, for
// code that wants them without the CLI. Everything here is plain TypeScript run by Node's type stripping, so import it
// from inside a clone with Node 22.18+ (Node does not strip types under node_modules, so as an installed dependency it
// needs a loader such as tsx, or vitest).
export { activeRules, checkText } from "./tells/check.ts";
export { formatJson, formatSarif, formatText } from "./tells/report.ts";
export type { FileResult } from "./tells/report.ts";
export {
  AGREES_WARNING,
  agreesWarning,
  checkFacts,
  hiddenCharactersWarning,
  personalDetailsWarning,
  riskyThreadOnly,
  threadOnlyMessage,
  unsupportedMessage,
  untrustedHiddenWarning,
  untrustedMoneyWarning,
  verifyDraft,
} from "./facts/check.ts";
export { hiddenCharacters } from "./facts/hidden.ts";
export type { HiddenLine } from "./facts/hidden.ts";
export type { DraftVerdict, OfferGap, VerifyOptions } from "./facts/check.ts";
export { requestOnlyClaims, requestOnlyMessage } from "./facts/request-only.ts";
export { pastedMessageWarning } from "./facts/sources.ts";
export { profileFactSource } from "./facts/profile-source.ts";
export { loadProfile, parseProfile } from "./profile/load.ts";
export type { ParsedProfile } from "./profile/load.ts";
export type { VoiceProfile } from "./profile/schema.ts";
export type { CheckResult, Claim, FactCheckResult, FactSource, Finding, Rule, RuleContext } from "./types.ts";
