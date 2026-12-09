import { describe, expect, it } from "vitest";
import { addressSet, extractAddress, parseDateLoose, safeIdPart, sameName } from "../../src/onboarding/util.ts";

describe("parseDateLoose", () => {
  it("reads mail and LinkedIn dates", () => {
    expect(parseDateLoose("Mon, 1 Dec 2026 09:14:00 +0000")).toBe("2026-12-01");
    expect(parseDateLoose("2026-12-05 10:15:42 UTC")).toBe("2026-12-05");
    expect(parseDateLoose("2026-12-05")).toBe("2026-12-05");
  });
  it("returns undefined for junk, empty and out-of-range dates", () => {
    expect(parseDateLoose(undefined)).toBeUndefined();
    expect(parseDateLoose("   ")).toBeUndefined();
    expect(parseDateLoose("not a date")).toBeUndefined();
    expect(parseDateLoose("1 Jan 1900")).toBeUndefined();
  });
});

describe("extractAddress", () => {
  it("handles Name <addr>, bare addresses and mailto", () => {
    expect(extractAddress('"Rowe, Jamie" <Jamie.Rowe@Example.com>')).toBe("jamie.rowe@example.com");
    expect(extractAddress("jamie@example.org")).toBe("jamie@example.org");
    expect(extractAddress("<mailto:jamie@example.org>")).toBe("jamie@example.org");
    expect(extractAddress("Jamie <a> <jamie@example.org>")).toBe("jamie@example.org");
  });
  it("returns an empty string when there is no address", () => {
    expect(extractAddress("Jamie Rowe")).toBe("");
    expect(extractAddress("<>")).toBe("");
    expect(extractAddress("")).toBe("");
  });
});

describe("addressSet", () => {
  it("normalises the person's addresses and skips junk", () => {
    expect([...addressSet(["Jamie <JAMIE@example.org>", " x@example.com ", 5 as unknown as string])]).toEqual([
      "jamie@example.org",
      "x@example.com",
    ]);
  });
});

describe("safeIdPart", () => {
  it("keeps only safe characters, at most 64", () => {
    expect(safeIdPart("../a b<c>_d-e")).toBe("abc_d-e");
    expect(safeIdPart(42)).toBe("42");
    expect(safeIdPart({})).toBe("");
    expect(safeIdPart("x".repeat(100))).toHaveLength(64);
  });
});

describe("sameName", () => {
  it("ignores case and spacing but not empty names", () => {
    expect(sameName("Jamie  Rowe", " jamie rowe ")).toBe(true);
    expect(sameName("Jamie", "Jamie Rowe")).toBe(false);
    expect(sameName("", "")).toBe(false);
  });
});
