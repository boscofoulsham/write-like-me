// STUB (owned by the tells builder). Signatures are a contract.
import type { CheckResult } from "../types.ts";

export interface FileResult {
  file: string;
  result: CheckResult;
}

export function formatText(_results: FileResult[]): string {
  throw new Error("not implemented");
}
export function formatJson(_results: FileResult[]): string {
  throw new Error("not implemented");
}
/** SARIF 2.1.0. */
export function formatSarif(_results: FileResult[]): string {
  throw new Error("not implemented");
}
