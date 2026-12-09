import { describe, expect, it } from "vitest";
import { renderTellsMarkdown } from "../../src/tells/catalogue.ts";
import { PROFILE_RULE_INFO, RULES } from "../../src/tells/rules.ts";

describe("renderTellsMarkdown", () => {
  const md = renderTellsMarkdown();

  it("has a block for every generic and profile rule", () => {
    for (const r of [...RULES, ...PROFILE_RULE_INFO]) {
      expect(md).toContain(`### ${r.id} (${r.severity})`);
    }
    expect(md).toContain("## Generic tells");
    expect(md).toContain("## Profile rules");
  });

  it("gives each rule a tell example, a why and a fix", () => {
    const blocks = md.split("\n### ").slice(1);
    expect(blocks).toHaveLength(RULES.length + PROFILE_RULE_INFO.length);
    for (const b of blocks) {
      expect(b).toMatch(/\n- Tell: ".+"/);
      expect(b).toMatch(/\n- Why: .+/);
      expect(b).toMatch(/\n- Fix: .+/);
    }
  });

  it("never contains an em dash or a spaced en dash, even in the em dash example", () => {
    expect(md).not.toContain("\u2014");
    expect(md).not.toContain(" \u2013 ");
    expect(md).toContain("[em dash]");
  });

  it("is deterministic and ends with one newline", () => {
    expect(renderTellsMarkdown()).toBe(md);
    expect(md.endsWith("\n")).toBe(true);
    expect(md.endsWith("\n\n")).toBe(false);
  });

  it("names the channel limit on channel-limited rules", () => {
    expect(md).toMatch(/### exclamation-overload \(info\)\n\n.*Only in: email/);
  });
});

describe("watch lists", () => {
  it("lists the words for the vocabulary and filler rules", () => {
    const md = renderTellsMarkdown();
    expect(md).toMatch(/### ai-vocabulary-strong \(error\)[\s\S]*?- Watch for: "delve", "tapestry"/);
    expect(md).toMatch(/### hedging-filler \(warning\)[\s\S]*?- Watch for: .*"needless to say"/);
  });
  it("every watched phrase is caught by its own rule, where it is a plain phrase", async () => {
    const { checkText } = await import("../../src/tells/check.ts");
    for (const r of RULES) {
      for (const w of r.watchFor ?? []) {
        if (/[()]|\.\.\./.test(w)) continue; // a pattern description, not a literal phrase
        const ids = checkText(`${w} the plan.`).findings.map((f) => f.ruleId);
        expect(ids, `${r.id}: ${w}`).toContain(r.id);
      }
    }
  });
});
