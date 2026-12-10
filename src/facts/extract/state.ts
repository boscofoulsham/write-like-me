// The extraction state every extractor shares: the prepared text, which characters a claim already holds, and the
// claims found so far. Extractors run in a fixed priority order, and each marks the characters it claims (add), so
// a later one never re-reads them.

import type { ClaimKind } from "../../types.ts";
import type { Prepared } from "../normalise.ts";
import type { Detailed, Mode, Norm } from "./types.ts";

export interface State {
  prepared: Prepared;
  text: string;
  occupied: Uint8Array;
  items: Detailed[];
  mode: Mode;
}

export function isFree(st: State, start: number, end: number): boolean {
  for (let i = start; i < end; i++) if (st.occupied[i]) return false;
  return true;
}

export function occupy(st: State, start: number, end: number): void {
  st.occupied.fill(1, start, end);
}

/** Adds a claim when its span is free, and marks the span taken. */
export function add(st: State, kind: ClaimKind, start: number, end: number, norm: Norm): boolean {
  if (end <= start || !isFree(st, start, end)) return false;
  occupy(st, start, end);
  st.items.push({ kind, start, end, norm });
  return true;
}

export function each(re: RegExp, text: string, fn: (m: RegExpExecArray) => void): void {
  re.lastIndex = 0;
  for (const m of text.matchAll(re)) fn(m as RegExpExecArray);
}

export function before(text: string, index: number, n = 24): string {
  return text.slice(Math.max(0, index - n), index);
}
