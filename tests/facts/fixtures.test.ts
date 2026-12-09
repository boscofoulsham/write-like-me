import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { checkFacts } from "../../src/facts/check.ts";
import type { FactSource } from "../../src/types.ts";

interface FixtureCase {
  name: string;
  persona: string;
  request: string;
  profile: string;
  draft: string;
  unsupported: string[];
}

interface Fixture {
  facts: Record<string, string>;
  cases: FixtureCase[];
}

const fixture = parse(
  readFileSync(new URL("../../fixtures/facts/drafts.yml", import.meta.url), "utf8"),
) as Fixture;

describe("realistic drafts (fixtures/facts/drafts.yml)", () => {
  for (const c of fixture.cases) {
    it(c.name, () => {
      const sources: FactSource[] = [
        { name: "profile", text: c.profile },
        { name: "facts", text: fixture.facts[c.persona] ?? "" },
        { name: "request", text: c.request },
      ];
      const result = checkFacts(c.draft, sources);
      expect(result.unsupported.map((u) => u.text)).toEqual(c.unsupported);
      expect(result.supported.length + result.unsupported.length).toBe(result.claims.length);
    });
  }

  it("names the source that backs each claim", () => {
    const c = fixture.cases[0] as FixtureCase;
    const result = checkFacts(c.draft, [
      { name: "profile", text: c.profile },
      { name: "facts", text: fixture.facts[c.persona] ?? "" },
      { name: "request", text: c.request },
    ]);
    const by = new Map(result.supported.map((s) => [s.claim.text, s.source]));
    expect(by.get("Max")).toBe("request");
    expect(by.get("Bosco")).toBe("profile");
    expect(by.get("Demuth & Co")).toBe("facts");
    expect(by.get("github.com/boscofoulsham")).toBe("facts");
  });
});
