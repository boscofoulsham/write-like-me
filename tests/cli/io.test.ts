import { describe, expect, it } from "vitest";
import { countOf } from "../../src/cli/io.ts";

describe("countOf", () => {
  it("uses the singular for exactly one", () => {
    expect(countOf(1, "claim")).toBe("1 claim");
    expect(countOf(1, "sample")).toBe("1 sample");
    expect(countOf(1, "company")).toBe("1 company");
  });

  it("uses the plural for zero and more than one", () => {
    expect(countOf(0, "claim")).toBe("0 claims");
    expect(countOf(3, "sample")).toBe("3 samples");
    expect(countOf(3, "company")).toBe("3 companies");
    expect(countOf(2, "address")).toBe("2 addresses");
    expect(countOf(2, "day")).toBe("2 days");
    expect(countOf(2, "person", "people")).toBe("2 people");
  });
});
