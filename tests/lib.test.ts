// The package's library entry ("exports" in package.json) loads through the package name and does real work.
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as lib from "../src/lib.ts";

const root = join(import.meta.dirname, "..");

describe("library entry", () => {
  it("imports by package name from a plain Node script", () => {
    const script = [
      'const lib = await import("write-like-me");',
      'const tells = lib.checkText("I hope this email finds you well.", {});',
      'const facts = lib.checkFacts("See you on 3 March.", [{ name: "request", text: "Say we meet on 4 March." }]);',
      "console.log(JSON.stringify({ tells: tells.findings.length > 0, unsupported: facts.unsupported.length }));",
    ].join("\n");
    const out = execFileSync(process.execPath, ["--input-type=module", "-e", script], { cwd: root, encoding: "utf8" });
    expect(JSON.parse(out)).toEqual({ tells: true, unsupported: 1 });
  });

  it("exposes the tell checker, the fact checker and the profile loader", () => {
    for (const name of ["checkText", "formatJson", "formatSarif", "checkFacts", "parseProfile", "loadProfile"] as const) {
      expect(typeof lib[name]).toBe("function");
    }
  });
});
