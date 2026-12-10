// A long number inside a link (an App Store app id) is part of the link, not an account number.
import { describe, expect, it } from "vitest";
import { hasBlockingRisk, risksInText } from "../../src/profile/risks.ts";

const kinds = (text: string) => risksInText(text, "x").map((r) => `${r.kind}:${r.text}`);

describe("numbers inside links", () => {
  it("reports an App Store link as a link only", () => {
    const r = risksInText("Motily is at https://apps.apple.com/gb/app/motily/id6807910592 now", "x");
    expect(r.map((x) => x.kind)).toEqual(["link"]);
    expect(hasBlockingRisk(r)).toBe(false);
  });

  it("still reports the same number outside a link", () => {
    // Ten digits read as a phone number first; either way it is reported and "pay into" blocks packaging.
    expect(kinds("pay into 6807910592 today")).toEqual(["phone:6807910592", "payment:pay into"]);
    expect(kinds("ref 680791059212345678")).toContain("payment:680791059212345678");
  });
});
