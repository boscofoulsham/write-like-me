// Strips everything from a string that could rewrite or confuse a terminal: ANSI escape sequences, C0 and C1
// control characters (newline and tab are kept), bidi overrides and isolates, and the bidi marks U+200E,
// U+200F and U+061C. Everything that came from a file goes through it.
/* eslint-disable no-control-regex */

const STRING_SEQUENCES = /\u001b[\]PX^_][^\u0007\u001b\u009c]*(?:\u0007|\u001b\\|\u009c)?/g;
const CSI = /(?:\u001b\[|\u009b)[0-?]*[ -/]*[@-~]?/g;
const SIMPLE_ESC = /\u001b[ -/]*[0-~]?/g;
const CONTROLS = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

export function sanitise(text: string): string {
  return text.replace(STRING_SEQUENCES, "").replace(CSI, "").replace(SIMPLE_ESC, "").replace(CONTROLS, "");
}

/** Sanitise and keep only the first line, for one-line error messages. */
export function sanitiseOneLine(text: string): string {
  const first = sanitise(text).split("\n")[0] ?? "";
  return first.trim();
}
