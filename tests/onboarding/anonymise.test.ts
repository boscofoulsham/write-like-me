import { describe, expect, it } from "vitest";
import { anonymise, collectProperNouns, mergeRedactions } from "../../src/onboarding/anonymise.ts";

const a = (text: string, knownNames: string[] = [], selfNames: string[] = ["Jamie"]) => anonymise(text, { knownNames, selfNames }).text;

describe("anonymise: emails, links and handles", () => {
  it("replaces email addresses, with surrounding punctuation kept", () => {
    expect(a("mail max.smith+x@example.com, or (tom@example.org).")).toBe("mail {email}, or ({email}).");
    expect(a("mailto:max@example.com")).toBe("{email}");
  });
  it("replaces URLs and bare domains", () => {
    expect(a("see https://example.com/deck?x=1, www.example.org and example.com/jobs.")).toBe("see {link}, {link} and {link}.");
    expect(a("the site example.org's homepage")).toBe("the site {link}'s homepage");
    expect(a("search site:example.com today")).toBe("search {link} today");
  });
  it("does not treat abbreviations as links", () => {
    expect(a("e.g. this, i.e. that, v1.2 and 3.5 too")).toBe("e.g. this, i.e. that, v1.2 and 3.5 too");
  });
  it("replaces @handles", () => {
    expect(a("ping @max_smith or @Priya on there")).toBe("ping {handle} or {handle} on there");
  });
});

describe("anonymise: phone numbers and figures", () => {
  it("replaces UK and international phone numbers", () => {
    expect(a("call 07700 900123 or +44 20 7946 0958 or +44 (0)20 7946 0018 or +1 (555) 010-0199 or 020-7946-0018")).toBe(
      "call {phone} or {phone} or {phone} or {phone} or {phone}",
    );
  });
  it("replaces figures with three or more digits, money, percentages and k/m/bn", () => {
    expect(a("1,500 users, 40% up, \u00A3170k raised, $2 million, \u20AC5, 3bn, 12K, 2026, 250 quid")).toBe(
      "{number} users, {number} up, {number} raised, {number}, {number}, {number}, {number}, {number}, {number}",
    );
  });
  it("replaces spelled-out amounts", () => {
    expect(a("we raised half a million and fifty grand")).toBe("we raised {number} and {number}");
  });
  it("keeps small numbers, times and digits inside words", () => {
    expect(a("2 dogs, 3.5 cats, at 10:30, B2B, Q3, 1st")).toBe("2 dogs, 3.5 cats, at 10:30, B2B, Q3, 1st");
  });
});

describe("anonymise: addresses", () => {
  it("replaces UK postcodes, street addresses and flats", () => {
    expect(a("at 21 Example Street, EC1A 1BB and Flat 3, 4B Mill Lane")).toBe("at {address}, {address} and {address}, {address}");
    expect(a("near Baker Street today")).toBe("near {address} today");
  });
});

describe("anonymise: companies", () => {
  it("replaces capitalised names followed by company words", () => {
    expect(a("I joined Fernhill Robotics and then Larkspur Capital Ltd.")).toBe("I joined {company} and then {company}.");
    expect(a("Thanks Bramble & Co for having me")).toBe("Thanks {company} for having me");
  });
  it("keeps ordinary words before the company word", () => {
    expect(a("I love AI. The AI team was great.")).toBe("I love AI. The AI team was great.");
  });
  it("uses known companies, marked with company: or a company word", () => {
    expect(a("northwind called, and Northwind said yes", ["company:Northwind"])).toBe("{company} called, and {company} said yes");
    expect(a("we met acme labs and later Acme", ["Acme Labs"])).toBe("we met {company} and later {company}");
  });
  it("treats unknown all-caps names as companies", () => {
    expect(a("I worked at ZENITH for a year, ASAP and FYI are fine")).toBe("I worked at {company} for a year, ASAP and FYI are fine");
  });
});

describe("anonymise: names", () => {
  it("replaces greeting targets in any case, including titles", () => {
    expect(a("Hi Max,\nhey max,\nDear Ms Smith,\nHello Dr. Jane Doe!")).toBe("Hi {name},\nhey {name},\nDear {name},\nHello {name}!");
  });
  it("keeps greetings that are not names", () => {
    expect(a("Hi all,\nHey team!\nHello there,\nHey, thanks for this.")).toBe("Hi all,\nHey team!\nHello there,\nHey, thanks for this.");
  });
  it("replaces capitalised names mid-sentence and after trigger words", () => {
    expect(a("I spoke with Priya Natarajan and thanks to Tom. cc: Ellie")).toBe("I spoke with {name} and thanks to {name}. cc: {name}");
  });
  it("replaces a two-word name at the start of a sentence", () => {
    expect(a("Max Smith said yes.")).toBe("{name} said yes.");
  });
  it("replaces a name at a sentence start when it also appears mid-sentence", () => {
    expect(a("Max said yes. Thanks Max!")).toBe("{name} said yes. Thanks {name}!");
  });
  it("keeps common words at sentence starts and after abbreviations it still redacts names", () => {
    expect(a("Loved it. Thanks so much!")).toBe("Loved it. Thanks so much!");
    expect(a("Some tools, e.g. Zapier, help.")).toBe("Some tools, e.g. {name}, help.");
  });
  it("replaces known names case-insensitively, with their parts", () => {
    expect(a("tom becker said becker was busy, so tom left", ["Tom Becker"])).toBe("{name} said {name} was busy, so {name} left");
  });
  it("matches common-word parts of known names only when capitalised", () => {
    expect(a("Will said he will come", ["Will Brown"])).toBe("{name} said he will come");
  });
  it("keeps the person's own names", () => {
    expect(a("Best,\nJamie\nHi Jamie, it's Jamie Rowe", [], ["Jamie Rowe"])).toBe("Best,\nJamie\nHi Jamie, it's Jamie Rowe");
  });
  it("uses properNouns from other samples, case-sensitively", () => {
    expect(anonymise("Priya said yes. The priya word stays.", { properNouns: ["Priya"] }).text).toBe("{name} said yes. The priya word stays.");
  });
  it("keeps platform names, days, months and I", () => {
    expect(a("I'll DM you on LinkedIn on Monday in March, I promise")).toBe("I'll DM you on LinkedIn on Monday in March, I promise");
    expect(a("I\u2019ll send it")).toBe("I\u2019ll send it");
  });
  it("catches names hidden with zero-width characters", () => {
    expect(a("Hi Pri\u200Bya, see you", ["Priya"])).toBe("Hi {name}, see you");
  });
  it("handles possessives and hyphenated names", () => {
    expect(a("I read Priya's notes with Mary-Jane")).toBe("I read {name}'s notes with {name}");
  });
});

describe("anonymise: redactions", () => {
  it("counts each kind and never stores originals", () => {
    const r = anonymise("Hi Max, mail max@example.com or call 07700 900123. Max's site is example.com", { selfNames: [] });
    expect(r.redactions).toEqual([
      { kind: "name", placeholder: "{name}", count: 2 },
      { kind: "email", placeholder: "{email}", count: 1 },
      { kind: "phone", placeholder: "{phone}", count: 1 },
      { kind: "url", placeholder: "{link}", count: 1 },
    ]);
    const json = JSON.stringify(r.redactions);
    expect(json).not.toContain("max");
    expect(json).not.toContain("07700");
  });
  it("leaves existing template placeholders alone and does not count them", () => {
    const r = anonymise("Hey {name}, congrats on {recent raise}!", {});
    expect(r.text).toBe("Hey {name}, congrats on {recent raise}!");
    expect(r.redactions).toEqual([]);
  });
  it("returns ordinary text unchanged", () => {
    const text = "honestly that was the best advice I've had all week, thank you";
    expect(anonymise(text).text).toBe(text);
  });
  it("mergeRedactions adds counts by kind in a stable order", () => {
    expect(
      mergeRedactions([
        [{ kind: "email", placeholder: "{email}", count: 1 }],
        [
          { kind: "name", placeholder: "{name}", count: 2 },
          { kind: "email", placeholder: "{email}", count: 3 },
        ],
      ]),
    ).toEqual([
      { kind: "name", placeholder: "{name}", count: 2 },
      { kind: "email", placeholder: "{email}", count: 4 },
    ]);
  });
  it("ignores junk in options", () => {
    expect(() => anonymise("Hi Max", { knownNames: [null as unknown as string, "x", ""], selfNames: [7 as unknown as string] })).not.toThrow();
  });
});

describe("collectProperNouns", () => {
  it("collects mid-sentence capitalised words that are not common words or the person's names", () => {
    expect(collectProperNouns(["I met Priya at Fernhill. Thanks Jamie, it was Monday."], ["Jamie"])).toEqual(["Fernhill", "Priya"]);
  });
  it("ignores sentence starts", () => {
    expect(collectProperNouns(["Lovely to meet you."])).toEqual([]);
  });
});

describe("anonymise: live-run regressions", () => {
  it("replaces outward postcodes on their own", () => {
    expect(a("near Leeds (LS9 postcode) and SW1A, NW1 or EC1V.")).toBe("near {name} ({address} postcode) and {address}, {address} or {address}.");
    expect(a("the ls9 postcode and postcode: m4")).toBe("the {address} postcode and postcode: {address}");
  });

  it("leaves codes that only look like postcodes", () => {
    expect(a("Our B2B and B2C plans for Q3 cut CO2 and add vitamin B12, stored in S3.")).toBe(
      "Our B2B and B2C plans for Q3 cut CO2 and add vitamin B12, stored in S3.",
    );
  });

  it("leaves no house number in front of an address", () => {
    expect(a("Registered office: 71-73 Example Road, Exampleton")).not.toMatch(/\d/);
    expect(a("Send it to 14-16 Example Road please.")).toBe("Send it to {address} please.");
    expect(a("deliver to 71-{address} or 12, {address} or 4a {address}")).toBe("deliver to {address} or {address} or {address}");
  });

  it("never redacts common trade and compliance acronyms", () => {
    const text = "What is the MOQ, and the EXW, DDP or FOB price per SKU? We need CE, UKCA, PIF, CPNP, SDS, COA, MSDS and CPSR files from the OEM or ODM, in USD.";
    expect(a(text)).toBe(text);
  });

  it("still redacts unfamiliar all-caps names", () => {
    expect(a("We met the team at ZORBEX yesterday.")).toBe("We met the team at {company} yesterday.");
  });

  it("keeps ordinary English words at a sentence start, even when seen capitalised elsewhere", () => {
    const proper = ["Packaging", "Formula", "Product"];
    const text = "Packaging: a stock tube. Formula: your existing one. Product photos are welcome.";
    expect(anonymise(text, { selfNames: ["Jamie"], properNouns: proper }).text).toBe(text);
    // Mid-sentence they are still treated as names.
    expect(anonymise("we use Packaging here", { selfNames: ["Jamie"], properNouns: proper }).text).toBe("we use {name} here");
  });

  it("still catches a name at a sentence start when it is not an ordinary word", () => {
    expect(anonymise("Priya said yes.", { properNouns: ["Priya"] }).text).toBe("{name} said yes.");
    expect(anonymise("Mark said yes.", { properNouns: ["Mark"] }).text).toBe("{name} said yes.");
  });

  it("treats an unfamiliar capitalised word after a colon as a name", () => {
    expect(a("Brand: Kestrelle is a new brand.")).toBe("Brand: {name} is a new brand.");
    expect(a("Supplier: Thursday works.")).toBe("Supplier: Thursday works.");
    expect(collectProperNouns(["Brand: Kestrelle is new."])).toEqual(["Kestrelle"]);
  });

  it("replaces shop names and usernames with digits inside them", () => {
    expect(a('thanks for flagging Shopname2U, and the seller "seller4yourself" too')).toBe('thanks for flagging {company}, and the seller "{handle}" too');
    expect(a("a 2-test kit, B2B, mp3 and 4x4 stay")).toBe("a 2-test kit, B2B, mp3 and 4x4 stay");
  });

  it("replaces private terms such as a surname, inside usernames and paths too", () => {
    const p = (text: string) => anonymise(text, { selfNames: ["Jamie"], privateTerms: ["rowe", "jamierowe", "rowefamily"] }).text;
    expect(p("Clone jamierowe/shelfmark and ask Rowe.")).toBe("Clone {handle} and ask {name}.");
    expect(p("(jamierowe) and ROWE's")).toBe("({name}) and {name}'s");
    expect(p("the rowefamily2026 account")).toBe("the {handle} account");
    // Short terms only match whole words.
    expect(p("she browed the rowboat")).toBe("she browed the rowboat");
  });

  it("ignores private terms that are common words or the person's own name", () => {
    expect(anonymise("hello there, Jamie here", { selfNames: ["Jamie"], privateTerms: ["hello", "jamie", "x"] }).text).toBe("hello there, Jamie here");
  });
});
