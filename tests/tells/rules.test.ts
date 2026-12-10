import { describe, expect, it } from "vitest";
import { RULES } from "../../src/tells/rules.ts";
import { EM, EN, findingsFor, fires, ids } from "./helpers.ts";

interface Case {
  yes: string[];
  no: string[];
}

const CASES: Record<string, Case> = {
  "em-dash": {
    yes: [`Thanks for this ${EM} really helpful.`, `It works${EM}mostly.`, "It works -- mostly.", `It works ${EN} mostly.`],
    no: ["It works - mostly.", `Open 9 ${EN} 5 on weekdays.`, `pages 10${EN}12`, "a well-known fact", "x--y"],
  },
  "hope-this-finds-you-well": {
    yes: ["I hope this email finds you well.", "Hope this finds you well!", "I trust this message finds you in good health.", "Hoping this note finds you well"],
    no: ["I hope you're well.", "Hope you're doing well!", "Hope all is well with you.", "I hope you find this useful."],
  },
  "ai-vocabulary-strong": {
    yes: [
      "Let's delve into the data.",
      "She delved deeper.",
      "A rich tapestry of people.",
      "It is a testament to your work.",
      "In an ever-evolving market.",
      "In today's fast-paced world we move quickly.",
      "We help you navigate the complexities of hiring.",
      "We help founders navigate the fundraising landscape.",
    ],
    no: ["The Old Testament.", "His last will and testament.", "We went to the landscape gallery.", "I navigated the tube fine.", "Today's paper was good."],
  },
  "ai-vocabulary": {
    yes: [
      "This is a game-changer.",
      "It works seamlessly.",
      "We elevate your brand.",
      "Unlock the full potential of your team.",
      "We leverage our network.",
      "I'd love to leverage my experience.",
      "Leveraging AI for growth.",
      "Real synergy here.",
      "A robust process.",
      "A pivotal moment.",
      "We foster a culture of trust.",
      "I'm about to embark on a new journey.",
      "In the realm of fintech.",
      "That really resonates with me.",
      "Your post resonated with me.",
    ],
    no: [
      "We have more leverage in the negotiation.",
      "A leveraged buyout.",
      "They foster kittens.",
      "She's in foster care.",
      "I met Norman Foster yesterday.",
      "The lift was elevated.",
      "The real deal.",
      "That rings true.",
    ],
  },
  "scene-setting-opener": {
    yes: [
      "Grocery stores run on thin margins and shifts that are hard to fill.",
      "Hi Max,\n\nEarly-stage hiring is one of the hardest problems founders face.\n\nI help with that.",
      "Hey!\nMost founders spend their first year doing sales without a plan.",
      "Retail runs on thin margins and long hours for everyone.",
    ],
    no: [
      "I want to work on something physical that people actually see and use.",
      "Hi Max,\nThanks for the intro yesterday, it was really helpful.",
      "Things are mad at work this week so sorry for the slow reply.",
      "Grocery stores in London run on thin margins and long shifts.",
      "Stores run thin.",
      "Do grocery stores run on thin margins and long shifts?",
      "The meeting is at three in the big room upstairs.",
      "Prices went up a lot after the summer for everyone.",
      "Hi {first_name}, stores run on thin margins and long shifts.",
    ],
  },
  "is-how-it-actually-happens": {
    yes: [
      "Robots that plug into existing stores are how it actually gets to the shop floor.",
      "Small pilots are how change happens.",
      "That's how it really works.",
      "Distribution is how startups win.",
    ],
    no: ["That's how I found it.", "This is how you get to mine.", "Here is how the form works.", "I asked how it works.", "Which is how we met."],
  },
  "i-love-that": {
    yes: ["I love that it's something physical.", "I really love how you run the team.", "What I love about this role is the pace.", "What I love is the people.", "i love that you did this"],
    no: ["I love that song.", "I love that place on Brick Lane.", "I'd love to help.", "I love it.", "I love the way."],
  },
  "not-just-x-but-y": {
    yes: [
      "It's not just a job, it's a mission.",
      "This role isn't just a job, it's a chance to grow.",
      "Not only fast but also cheap.",
      "It isn't about the money, it's about the people.",
      "It's not about speed but about trust.",
    ],
    no: ["It's not ready yet.", "Not just now, thanks.", "I'm not sure. It's fine.", "Not only that."],
  },
  "rhetorical-triplet": {
    yes: [
      "It's fast, simple and reliable.",
      "We bring clarity, focus and momentum.",
      "It brings clarity, focus and momentum to the team.",
      "Our values are trust, growth, and impact.",
    ],
    no: [
      "Can you grab milk, bread and eggs?",
      "I'm tired, hungry and cold.",
      "We need speed, focus, clarity and trust.",
      "It's fast, cheap and good for the team in the long run.",
      "Bring trust, focus and some snacks to the meeting.",
      "Fast and simple.",
    ],
  },
  "colon-reveal": {
    yes: [
      "We rebuilt it. The result: a 40% drop in tickets.",
      "Here's the thing: nobody reads the docs.",
      "The best part? It's free.",
      "Spoiler: it worked.",
      "The kicker: they said yes.",
      "And the result: chaos.",
    ],
    no: [
      "Hi Max:\nThanks.",
      "See you at 10:30 tomorrow.",
      "I'd bring three things: snacks, water and a map.",
      "Subject: Thursday",
      "The plan: drinks at 7.",
      "The best part?",
      "Note: the office is shut on Monday.",
    ],
  },
  "stacked-adjectives": {
    yes: ["You've built an incredible, innovative, mission-driven team.", "A really exciting, fast-growing company.", "An innovative and dynamic culture."],
    no: ["A great, friendly team.", "The team is innovative and exciting.", "An incredible team.", "It was innovative, exciting to watch."],
  },
  "hedging-filler": {
    yes: [
      "I just wanted to reach out about the role.",
      "I'm reaching out because I saw your post.",
      "It's worth noting that we grew.",
      "Needless to say, it went well.",
      "At the end of the day it's your call.",
      "I'd be remiss not to mention it.",
      "Please don't hesitate to get in touch.",
      "Feel free to reach out.",
      "I'm excited to share this.",
      "I'm thrilled to join.",
      "I'm passionate about climate.",
    ],
    no: ["I reached the end.", "Let me know what you think.", "I'm free to chat on Friday.", "Excited for Friday!", "It's worth a go."],
  },
  "just-a-quick-one": {
    yes: ["Just a quick one: did you get my CV?", "Quick one: are you free?", "just a quick note to say thanks"],
    no: ["That was a quick one.", "Quick question, are you free?", "Just to say thanks."],
  },
  "sorry-to-nag": {
    yes: ["Sorry to nag, but any news?", "sorry for chasing!", "Sorry to pester you again."],
    no: ["Sorry I missed your call.", "Sorry to hear that.", "Sorry for the slow reply."],
  },
  "just-checking-in": {
    yes: ["Just circling back on this.", "Circling back here.", "Just checking in on the proposal.", "Touching base about Friday.", "Bumping this to the top of your inbox."],
    no: ["Are you checking in at the hotel?", "We touched on that.", "Did you get a chance to look?"],
  },
  "exclamation-overload": {
    yes: ["Thanks!! See you soon.", "Great! Thanks! See you! Bye.", "Wow!!!"],
    no: ["Thanks! See you soon.", "Great news! Speak soon!", "Is it? Really?"],
  },
};

describe("generic rules", () => {
  it("has a case table for every rule", () => {
    expect(Object.keys(CASES).sort()).toEqual(RULES.map((r) => r.id).sort());
  });

  it("every rule is well formed", () => {
    const seen = new Set<string>();
    for (const r of RULES) {
      expect(r.id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(seen.has(r.id)).toBe(false);
      seen.add(r.id);
      expect(r.source).toBe("generic");
      expect(["error", "warning", "info"]).toContain(r.severity);
      for (const s of [r.title, r.why, r.fix]) {
        expect(s.length).toBeGreaterThan(0);
        expect(s).not.toContain("\u2014");
      }
      expect(r.why).not.toContain("\u2014");
    }
  });

  it("every rule's own example triggers it", () => {
    for (const r of RULES) expect(fires(r.id, r.example), `${r.id}: ${r.example}`).toBe(true);
  });

  for (const [id, c] of Object.entries(CASES)) {
    describe(id, () => {
      for (const text of c.yes) it(`flags: ${JSON.stringify(text)}`, () => expect(ids(text)).toContain(id));
      for (const text of c.no) it(`passes: ${JSON.stringify(text)}`, () => expect(ids(text)).not.toContain(id));
    });
  }
});

describe("rule details", () => {
  it("strong vocabulary is an error and the rest a warning", () => {
    expect(findingsFor("ai-vocabulary-strong", "Let's delve in.")[0]?.severity).toBe("error");
    expect(findingsFor("ai-vocabulary", "A robust plan.")[0]?.severity).toBe("warning");
    expect(findingsFor("hope-this-finds-you-well", "I hope this finds you well.")[0]?.severity).toBe("error");
  });

  it("reports one finding for a phrase that contains another hit of the same rule", () => {
    expect(findingsFor("ai-vocabulary-strong", "We navigate the ever-evolving landscape.")).toHaveLength(1);
    expect(findingsFor("ai-vocabulary", "That really resonates with me.")).toHaveLength(1);
  });

  it("gives the em dash finding its line, column and context", () => {
    const [f] = findingsFor("em-dash", `Hi,\nIt works ${EM} mostly.`);
    expect(f).toMatchObject({ line: 2, column: 10, severity: "warning", source: "generic" });
    expect(f?.message).toContain("It works");
  });

  it("only flags the first sentence of the body as a scene-setting opener", () => {
    expect(fires("scene-setting-opener", "I run a startup. Grocery stores run on thin margins and shifts that are hard to fill.")).toBe(false);
  });

  it("limits exclamation-overload to formal channels", () => {
    const text = "Thanks!! See you soon!";
    expect(fires("exclamation-overload", text, { channel: "email" })).toBe(true);
    expect(fires("exclamation-overload", text, { channel: "dm" })).toBe(false);
    expect(fires("exclamation-overload", text)).toBe(true);
  });

  it("allows more exclamation marks in a long message", () => {
    const long = "word ".repeat(200) + "One! Two! Three!";
    expect(fires("exclamation-overload", long)).toBe(false);
    expect(fires("exclamation-overload", "word ".repeat(100) + "One! Two! Three!")).toBe(true);
  });

  it("ignores placeholders and links when matching words", () => {
    expect(ids("See https://example.com/delve-into-it for more")).not.toContain("ai-vocabulary-strong");
    expect(ids("Email robust@example.com")).not.toContain("ai-vocabulary");
  });

  it("returns no findings for empty text", () => {
    expect(ids("")).toEqual([]);
    expect(ids("   \n ")).toEqual([]);
  });
});
