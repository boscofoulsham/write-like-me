import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeRepo, runScript } from "./helpers.ts";
import type { Repo } from "./helpers.ts";
import { ALLOW } from "../../scripts/no-em-dash.ts";

const EM = "\u2014";
const EN = "\u2013";

let repo: Repo;
beforeEach(async () => {
  repo = await makeRepo();
});
afterEach(() => repo.cleanup());

describe("no-em-dash", () => {
  it("has an empty allowlist", () => {
    expect(ALLOW).toEqual(["evals/corpus/human/"]);
  });

  it("passes a clean repo", async () => {
    await repo.add({ "a.md": "Hello, world.\nA range 1-2 and a hyphen - fine.\n" });
    const r = runScript("no-em-dash.ts", repo.dir);
    expect(r.code).toBe(0);
    expect(r.out).toContain("ok");
  });

  it("reports file:line for an em dash and exits 1", async () => {
    await repo.add({ "docs/a.md": `fine\nbad ${EM} line\n`, "src/b.ts": "const x = 1;\n" });
    const r = runScript("no-em-dash.ts", repo.dir);
    expect(r.code).toBe(1);
    expect(r.out).toContain("docs/a.md:2:");
    expect(r.out).not.toContain("src/b.ts");
  });

  it("flags a spaced en dash but not an en dash in a range", async () => {
    await repo.add({ "a.md": `pages 3${EN}5 are fine\nbut this ${EN} is not\n` });
    const r = runScript("no-em-dash.ts", repo.dir);
    expect(r.code).toBe(1);
    expect(r.out).toContain("a.md:2:");
    expect(r.out).not.toContain("a.md:1:");
  });

  it("ignores untracked files and binary files", async () => {
    await repo.add({ "untracked.md": `x ${EM} y` }, { track: false });
    await repo.add({ "image.bin": Buffer.concat([Buffer.from([0, 1, 2, 0]), Buffer.from(`${EM}`)]) });
    const r = runScript("no-em-dash.ts", repo.dir);
    expect(r.code).toBe(0);
  });
});
