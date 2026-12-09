// STUB (owned by the onboarding builder). Signatures are a contract. Every reader treats its input as untrusted data.
import type { RawSample } from "../../types.ts";

/** JSON array of {id, from, to, date, subject, body} as an agent saves it from a Gmail MCP. Keeps only messages from `me`. */
export function readGmailJson(_json: string, _me: string[]): RawSample[] {
  throw new Error("not implemented");
}
/** An mbox file (Google Takeout "Sent" label). Keeps only messages from `me`. */
export function readMbox(_mbox: string, _me: string[]): RawSample[] {
  throw new Error("not implemented");
}
/** LinkedIn data export folder files: messages.csv (FROM == meName) and Shares.csv (posts). Pass file contents, not paths. */
export function readLinkedInExport(_files: { messagesCsv?: string; sharesCsv?: string }, _meName: string): RawSample[] {
  throw new Error("not implemented");
}
/** mcp-commonplace style memory Markdown: approved texts quoted in [stated] lines. */
export function readMemory(_markdown: string, _sourceName: string): RawSample[] {
  throw new Error("not implemented");
}
/** Pasted samples separated by lines of three or more dashes; an optional first line "channel: <channel>". */
export function readPaste(_text: string): RawSample[] {
  throw new Error("not implemented");
}
