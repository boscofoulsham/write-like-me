import { describe, expect, it } from "vitest";
import { readAllLimited } from "../../src/cli.ts";
import { InputError, countOf } from "../../src/cli/io.ts";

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

// Second review: stdin was read to the end before its size was checked, so a 400 MB pipe used over 1 GB of memory.
describe("readAllLimited", () => {
  async function* chunks(n: number, size: number, seen: { count: number; closed: boolean }) {
    try {
      for (let i = 0; i < n; i++) {
        seen.count++;
        yield Buffer.alloc(size, 97);
      }
    } finally {
      seen.closed = true;
    }
  }

  it("reads a stream under the limit", async () => {
    const seen = { count: 0, closed: false };
    expect(await readAllLimited(chunks(3, 4, seen), 100)).toBe("a".repeat(12));
  });

  it("stops at the first chunk past the limit and closes the stream", async () => {
    const seen = { count: 0, closed: false };
    const err = await readAllLimited(chunks(1000, 10, seen), 25).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(InputError);
    expect((err as Error).message).toContain("refusing to read it");
    expect(seen.count).toBe(3);
    expect(seen.closed).toBe(true);
  });

  it("counts bytes, not characters", async () => {
    async function* text() {
      yield "\u00E9".repeat(6);
    }
    await expect(readAllLimited(text(), 11)).rejects.toBeInstanceOf(InputError);
    await expect(readAllLimited(text(), 12)).resolves.toBe("\u00E9".repeat(6));
  });
});
