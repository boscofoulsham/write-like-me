// `check --json` and `check --sarif` are short for --format json and --format sarif (real tell checker, no mocks).
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeTmp, run } from "./helpers.ts";

let tmp: Awaited<ReturnType<typeof makeTmp>>;
beforeEach(async () => {
  tmp = await makeTmp();
});
afterEach(async () => {
  await tmp.cleanup();
});

describe("check --json and --sarif", () => {
  it("--json prints the same report as --format json", async () => {
    const f = await tmp.file("d.txt", "I hope this email finds you well.");
    const a = await run(["check", f, "--json"]);
    const b = await run(["check", f, "--format", "json"]);
    expect(a.code).toBe(b.code);
    expect(a.out).toBe(b.out);
    expect(JSON.parse(a.out)).toHaveProperty("counts");
  });

  it("--sarif prints SARIF", async () => {
    const f = await tmp.file("d.txt", "I hope this email finds you well.");
    const r = await run(["check", f, "--sarif"]);
    expect((JSON.parse(r.out) as { version: string }).version).toBe("2.1.0");
  });

  it("refuses two formats at once", async () => {
    const f = await tmp.file("d.txt", "Hi.");
    for (const args of [["--json", "--sarif"], ["--json", "--format", "text"]]) {
      const r = await run(["check", f, ...args]);
      expect(r.code).toBe(2);
      expect(r.err).toContain("only one of --format, --json and --sarif");
    }
  });
});
