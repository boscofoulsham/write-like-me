// CLI commands with the checkers, profile and onboarding modules mocked; integration.test.ts runs them against the real
// modules.
import { readFile, stat, truncate, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CheckResult, Finding } from "../../src/types.ts";

const calls = vi.hoisted(() => ({
  checkCtx: [] as unknown[],
  build: [] as unknown[],
  readers: [] as unknown[][],
  evals: [] as string[][],
  pkg: [] as string[][],
}));

vi.mock("../../src/tells/check.ts", () => {
  const empty = { words: 0, sentences: 0, meanSentenceWords: 0, longestSentenceWords: 0, firstPersonRate: 0, firstPersonPluralRate: 0, exclamations: 0, emDashes: 0 };
  return {
    checkText: (text: string, ctx: unknown = {}): CheckResult => {
      calls.checkCtx.push(ctx);
      const findings: Finding[] = [];
      const add = (severity: Finding["severity"], excerpt: string) =>
        findings.push({ ruleId: `fake-${severity}`, source: "generic", severity, message: "fake", line: 1, column: 1, excerpt, fix: "fix it" });
      if (text.includes("ERR")) add("error", text.includes("HOSTILE") ? text : "ERR");
      if (text.includes("WARN")) add("warning", "WARN");
      if (text.includes("INFO")) add("info", "INFO");
      const count = (s: string) => findings.filter((f) => f.severity === s).length;
      const words = text.split(/\s+/).filter(Boolean).length;
      return { findings, stats: { ...empty, words, sentences: 2, meanSentenceWords: 3.14159, longestSentenceWords: 5, firstPersonRate: 0.5, exclamations: 1 }, counts: { error: count("error"), warning: count("warning"), info: count("info") } };
    },
  };
});

vi.mock("../../src/tells/report.ts", () => ({
  formatText: (rs: { file: string; result: CheckResult }[]) => rs.map((r) => `${r.file}: ${r.result.findings.map((f) => `${f.ruleId} [${f.excerpt}]`).join(", ") || "clean"}`).join("\n"),
  formatJson: (rs: unknown) => JSON.stringify(rs),
  formatSarif: (rs: unknown) => JSON.stringify({ version: "2.1.0", runs: rs }),
}));

vi.mock("../../src/tells/catalogue.ts", () => ({ renderTellsMarkdown: () => "# Tells\n\n- em-dash\n" }));

vi.mock("../../src/facts/check.ts", () => {
  const checkFacts = (draft: string, sources: { name: string; text: string }[]) => {
    const claims = [...draft.matchAll(/\d[\d,]*/g)].map((m) => ({ kind: "number" as const, text: m[0], index: m.index ?? 0, line: draft.slice(0, m.index).split("\n").length }));
    const supported = [];
    const unsupported = [];
    for (const claim of claims) {
      const s = sources.find((src) => src.text.includes(claim.text));
      if (s) supported.push({ claim, source: s.name });
      else unsupported.push(claim);
    }
    return { claims, supported, unsupported, threadOnly: [] };
  };
  return {
    checkFacts,
    // The CLI takes its verdict from verifyDraft: here, checkFacts with no request-only or thread rule.
    verifyDraft: (draft: string, sources: { name: string; text: string }[]) => {
      const r = checkFacts(draft, sources);
      return { ...r, riskyThreadOnly: [], requestOnly: [], warnings: [], offerGaps: [], ok: r.unsupported.length === 0 };
    },
    unsupportedMessage: (c: { kind: string; text: string }) => `${c.kind} "${c.text}" is not in any source. Ask the person, or cut it.`,
    riskyThreadOnly: (r: { threadOnly: unknown[] }) => r.threadOnly,
    threadOnlyMessage: (c: { kind: string; text: string }) => `${c.kind} "${c.text}" comes only from the message being replied to: confirm with the person before agreeing to it.`,
  };
});

vi.mock("../../src/facts/profile-source.ts", () => ({
  PROFILE_SOURCE_NAME: "profile",
  profileFactSource: (p: { name: string }) => ({ name: "profile", text: `profile source for ${p.name}: 42` }),
}));

vi.mock("../../src/profile/load.ts", async (orig) => {
  const real = await orig<typeof import("../../src/profile/load.ts")>();
  const parse = (md: string, source = "<profile>") => {
    if (md.includes("INVALID")) throw new real.ProfileError(`${source} is not a valid profile`, ["name: required", "channels.email.max_words: expected a positive integer"]);
    return { profile: { name: "Sam" } as never, body: "" };
  };
  return {
    ...real,
    parseProfile: parse,
    loadProfile: async (path: string) => parse(await readFile(path, "utf8"), path),
  };
});

vi.mock("../../src/profile/render.ts", () => ({ renderProfile: (p: { name: string }, body = "") => `RENDERED PROFILE for ${p.name}\n${body}` }));

vi.mock("../../src/onboarding/build.ts", () => ({
  buildProfileDraft: (input: unknown) => {
    calls.build.push(input);
    return {
      profile: { name: (input as { name: string }).name },
      body: "body text",
      kept: 3,
      dropped: [{ id: "x", reason: "health" }],
      redactions: [{ kind: "email", placeholder: "{email}", count: 2 }],
      aiDrafted: (input as { keepAiDrafted?: boolean }).keepAiDrafted ? 0 : 1,
      review: ["Check the sign-off", `Hostile \u001b[31mnote`],
    };
  },
}));

vi.mock("../../src/onboarding/sources/index.ts", () => {
  const sample = (source: string) => ({ id: `${source}-1`, source, channel: "email", text: "Hey! Thanks so much." });
  return {
    readGmailJson: (json: string, me: string[]) => (calls.readers.push(["gmail", json, me]), [sample("gmail")]),
    readMbox: (text: string, me: string[]) => (calls.readers.push(["mbox", text, me]), [sample("gmail")]),
    readLinkedInExportReport: (files: unknown, meName: string, options: { meProfileUrl?: string }) => {
      calls.readers.push(["linkedin", files, meName, options]);
      const identity = options.meProfileUrl ? { url: options.meProfileUrl, how: "given" } : meName === "Ambiguous Name" ? { how: "ambiguous" } : { url: "linkedin.com/in/sam-example", how: "counted" };
      return { samples: [sample("linkedin")], dropped: [], identity };
    },
    readMemory: (text: string, name: string) => (calls.readers.push(["memory", text, name]), [sample("memory")]),
    readPaste: (text: string) => (calls.readers.push(["paste", text]), [sample("paste")]),
  };
});

vi.mock("../../src/evals/cli.ts", () => ({
  runEvalsCli: async (argv: string[], io: { out: (s: string) => void }) => (calls.evals.push(argv), io.out("evals ran"), 7),
}));
vi.mock("../../src/dist/index.ts", () => ({
  runPackageCli: async (argv: string[], io: { err: (s: string) => void }) => (calls.pkg.push(argv), io.err("package ran"), 3),
}));

import { ESC, makeTmp, run } from "./helpers.ts";

let tmp: Awaited<ReturnType<typeof makeTmp>>;
beforeEach(async () => {
  tmp = await makeTmp();
  calls.checkCtx.length = 0;
  calls.build.length = 0;
  calls.readers.length = 0;
  calls.evals.length = 0;
  calls.pkg.length = 0;
});
afterEach(() => tmp.cleanup());

describe("top level", () => {
  it("prints usage listing every command with --help", async () => {
    const r = await run(["--help"]);
    expect(r.code).toBe(0);
    for (const c of ["check", "facts", "profile validate", "profile build", "profile approve", "tells", "stats", "evals", "package"]) expect(r.out).toContain(c);
  });

  it("prints the package.json version", async () => {
    const pkg = JSON.parse(await readFile(new URL("../../package.json", import.meta.url), "utf8")) as { version: string };
    const r = await run(["--version"]);
    expect(r).toEqual({ code: 0, out: `${pkg.version}\n`, err: "" });
  });

  it("exits 2 with usage on stderr when given nothing", async () => {
    const r = await run([]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("Usage:");
  });

  it("exits 2 for an unknown command, with a one-line error and the hint", async () => {
    const r = await run(["frobnicate"]);
    expect(r.code).toBe(2);
    expect(r.err).toBe('error: unknown command "frobnicate"\nRun "write-like-me --help" for usage.\n');
  });

  it.each([["check"], ["facts"], ["profile"], ["profile", "validate"], ["profile", "build"], ["tells"], ["stats"]])("%s --help exits 0", async (...argv) => {
    const r = await run([...argv, "--help"]);
    expect(r.code).toBe(0);
    expect(r.out).toContain("Usage:");
  });

  it("dispatches evals and package, passing the exit code and output through", async () => {
    const e = await run(["evals", "run", "--suite", "dev"]);
    expect(calls.evals).toEqual([["run", "--suite", "dev"]]);
    expect(e.code).toBe(7);
    expect(e.out).toBe("evals ran\n");
    const p = await run(["package", "--out", "x"]);
    expect(calls.pkg).toEqual([["--out", "x"]]);
    expect(p.code).toBe(3);
    expect(p.err).toBe("package ran\n");
  });
});

describe("usage errors", () => {
  it.each([
    [["check", "--bogus", "f"]],
    [["check", "f", "--profile"]],
    [["facts", "f", "--nope"]],
    [["profile", "validate", "--nope", "f"]],
    [["profile", "build", "--name"]],
    [["tells", "--nope"]],
    [["stats", "--nope", "f"]],
    [["profile"]],
    [["profile", "frobnicate"]],
  ])("%j is exit 2 with a one-line error and the hint", async (argv) => {
    const r = await run(argv);
    expect(r.code).toBe(2);
    const lines = r.err.trimEnd().split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^error: /);
    expect(lines[1]).toMatch(/^Run "write-like-me/);
  });
});

describe("check", () => {
  it("exits 0 on a clean file and prints the report", async () => {
    const f = await tmp.file("a.txt", "Hey Sam!");
    const r = await run(["check", f]);
    expect(r.code).toBe(0);
    expect(r.out).toContain("clean");
  });

  it("exits 1 when an error finding exists, and 0 for warnings by default", async () => {
    const bad = await tmp.file("bad.txt", "ERR");
    const warn = await tmp.file("warn.txt", "WARN");
    expect((await run(["check", bad])).code).toBe(1);
    expect((await run(["check", warn])).code).toBe(0);
  });

  it("honours --fail-on", async () => {
    const warn = await tmp.file("warn.txt", "WARN");
    const info = await tmp.file("info.txt", "INFO");
    const bad = await tmp.file("bad.txt", "ERR");
    expect((await run(["check", warn, "--fail-on", "warning"])).code).toBe(1);
    expect((await run(["check", info, "--fail-on", "warning"])).code).toBe(0);
    expect((await run(["check", info, "--fail-on", "info"])).code).toBe(1);
    expect((await run(["check", bad, "--fail-on", "none"])).code).toBe(0);
  });

  it("rejects bad --fail-on, --format and --channel values with exit 2", async () => {
    const f = await tmp.file("a.txt", "x");
    for (const flags of [["--fail-on", "loud"], ["--format", "xml"], ["--channel", "carrier-pigeon"]]) {
      const r = await run(["check", f, ...flags]);
      expect(r.code).toBe(2);
      expect(r.err).toContain("must be one of");
    }
  });

  it("emits json and sarif", async () => {
    const f = await tmp.file("a.txt", "ERR");
    const j = await run(["check", f, "--format", "json"]);
    expect(JSON.parse(j.out)[0].file).toBe(f);
    const s = await run(["check", f, "--format", "sarif"]);
    expect(JSON.parse(s.out).version).toBe("2.1.0");
  });

  it("reads stdin with - and labels it", async () => {
    const r = await run(["check", "-"], { stdin: "ERR" });
    expect(r.code).toBe(1);
    expect(r.out).toContain("<stdin>");
  });

  it("checks several files and fails if any fails", async () => {
    const a = await tmp.file("a.txt", "fine");
    const b = await tmp.file("b.txt", "ERR");
    const r = await run(["check", a, b]);
    expect(r.code).toBe(1);
    expect(r.out).toContain(a);
    expect(r.out).toContain(b);
  });

  it("passes the loaded profile and the channel to checkText", async () => {
    const f = await tmp.file("a.txt", "fine");
    const p = await tmp.file("p.md", "profile");
    await run(["check", f, "--profile", p, "--channel", "linkedin-note"]);
    expect(calls.checkCtx[0]).toEqual({ profile: { name: "Sam" }, channel: "linkedin-note" });
  });

  it("prints a ProfileError's issues and exits 2", async () => {
    const f = await tmp.file("a.txt", "fine");
    const p = await tmp.file("p.md", "INVALID");
    const r = await run(["check", f, "--profile", p]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("channels.email.max_words: expected a positive integer");
  });

  it("exits 2 for a missing file", async () => {
    const r = await run(["check", join(tmp.dir, "nope.txt")]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("no such file");
  });

  it("needs at least one file", async () => {
    expect((await run(["check"])).code).toBe(2);
  });

  it("never lets file content reach the terminal as escape codes", async () => {
    const f = await tmp.file("h.txt", `ERR HOSTILE ${ESC}[2J${ESC}]0;pwned\u0007 ‮ evil`);
    const r = await run(["check", f]);
    expect(r.out).not.toContain(ESC);
    expect(r.out).not.toContain("\u0007");
    expect(r.out).not.toContain("‮");
    expect(r.out).toContain("HOSTILE");
  });

  it("refuses input files over 50 MB", async () => {
    const f = await tmp.file("big.txt", "");
    await truncate(f, 51 * 1024 * 1024);
    const r = await run(["check", f]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("50 MB");
  });
});

describe("facts", () => {
  it("lists unsupported claims with line numbers and what to do, exit 1", async () => {
    const d = await tmp.file("draft.txt", "Hey!\nWe sold 1500 units.");
    const s = await tmp.file("facts.txt", "We sold 200 units.");
    const r = await run(["facts", d, "--source", `facts=${s}`]);
    expect(r.code).toBe(1);
    expect(r.out).toContain(`${d}:2:`);
    expect(r.out).toContain("1500");
    expect(r.out).toContain("Ask the person, or cut it");
  });

  it("exits 0 when every claim is supported, with several sources", async () => {
    const d = await tmp.file("draft.txt", "We sold 1500 units in 2026.");
    const a = await tmp.file("a.txt", "1500");
    const b = await tmp.file("b.txt", "2026");
    const r = await run(["facts", d, "--source", `a=${a}`, "--source", `b=${b}`]);
    expect(r.code).toBe(0);
    expect(r.out).toContain("0 unsupported");
  });

  it("loads the profile and passes profileFactSource, never the raw file text", async () => {
    // The mocked loader gives { name: "Sam" }; the mocked profileFactSource turns that into text holding "42".
    const p = await tmp.file("p.md", "notes say we founded it in 2019");
    const backed = await run(["facts", await tmp.file("draft.txt", "We have 42."), "--profile", p, "--format", "json"]);
    expect(backed.code).toBe(0);
    expect(JSON.parse(backed.out).supported[0].source).toBe("profile");
    const raw = await run(["facts", await tmp.file("draft.txt", "Founded in 2019."), "--profile", p, "--format", "json"]);
    expect(raw.code).toBe(1);
    expect(JSON.parse(raw.out).unsupported[0].text).toBe("2019");
  });

  it("prints a ProfileError's issues and exits 2 for an invalid --profile", async () => {
    const d = await tmp.file("draft.txt", "Founded in 2019.");
    const p = await tmp.file("p.md", "INVALID");
    const r = await run(["facts", d, "--profile", p]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("channels.email.max_words: expected a positive integer");
  });

  it("rejects a malformed --source with exit 2", async () => {
    const d = await tmp.file("draft.txt", "x");
    for (const bad of ["nofile", "=file", "name="]) expect((await run(["facts", d, "--source", bad])).code).toBe(2);
  });

  it("needs exactly one draft", async () => {
    expect((await run(["facts"])).code).toBe(2);
  });
});

describe("profile validate", () => {
  it("prints OK and exits 0 for valid files", async () => {
    const f = await tmp.file("ok.md", "fine");
    const r = await run(["profile", "validate", f]);
    expect(r).toEqual({ code: 0, out: `OK ${f}\n`, err: "" });
  });

  it("prints the readable issues and exits 1 if any is invalid", async () => {
    const ok = await tmp.file("ok.md", "fine");
    const bad = await tmp.file("bad.md", "INVALID");
    const r = await run(["profile", "validate", ok, bad]);
    expect(r.code).toBe(1);
    expect(r.out).toContain(`OK ${ok}`);
    expect(r.out).toContain(`INVALID ${bad}`);
    expect(r.out).toContain("  - name: required");
  });

  it("needs a file and exits 2 on an unreadable one", async () => {
    expect((await run(["profile", "validate"])).code).toBe(2);
    expect((await run(["profile", "validate", join(tmp.dir, "missing.md")])).code).toBe(2);
  });
});

describe("profile build", () => {
  it("needs --name and at least one source", async () => {
    expect((await run(["profile", "build", "--paste", "x"])).code).toBe(2);
    const r = await run(["profile", "build", "--name", "Sam"]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("at least one source");
  });

  it("requires --me with gmail and mbox, and --me-name with LinkedIn files", async () => {
    const f = await tmp.file("g.json", "[]");
    expect((await run(["profile", "build", "--name", "Sam", "--gmail-json", f])).code).toBe(2);
    expect((await run(["profile", "build", "--name", "Sam", "--mbox", f])).code).toBe(2);
    expect((await run(["profile", "build", "--name", "Sam", "--linkedin-messages", f])).code).toBe(2);
    expect((await run(["profile", "build", "--name", "Sam", "--linkedin-shares", f])).code).toBe(2);
  });

  it("rejects a bad --today and --write without --out", async () => {
    const f = await tmp.file("p.txt", "hi");
    expect((await run(["profile", "build", "--name", "Sam", "--paste", f, "--today", "2026-13-40"])).code).toBe(2);
    expect((await run(["profile", "build", "--name", "Sam", "--paste", f, "--write"])).code).toBe(2);
  });

  it("prints notes and the profile, never writes, and says so", async () => {
    const f = await tmp.file("p.txt", "hi");
    const out = join(tmp.dir, "voice.md");
    const r = await run(["profile", "build", "--name", "Sam", "--paste", f, "--out", out, "--today", "2026-12-09"]);
    expect(r.code).toBe(0);
    expect(r.out).toContain("Review notes:");
    expect(r.out).toContain("- Check the sign-off");
    expect(r.out).toContain("RENDERED PROFILE for Sam");
    expect(r.out.trimEnd().endsWith("Nothing saved. Read the profile above, edit anything that is wrong, then run again with --write --out <file>.")).toBe(true);
    await expect(stat(out)).rejects.toThrow();
    expect(calls.build[0]).toMatchObject({ name: "Sam", today: "2026-12-09", knownNames: [] });
    expect(r.out).not.toContain(ESC);
  });

  it("reads every source type and passes the options through", async () => {
    const g = await tmp.file("g.json", "[]");
    const m = await tmp.file("m.mbox", "mbox");
    const lm = await tmp.file("messages.csv", "msgs");
    const ls = await tmp.file("Shares.csv", "shares");
    const mem = await tmp.file("mem.md", "memory");
    const pa = await tmp.file("paste.txt", "paste");
    const r = await run([
      "profile", "build", "--name", "Sam", "--gmail-json", g, "--mbox", m, "--me", "a@example.com", "--me", "b@example.com",
      "--linkedin-messages", lm, "--linkedin-shares", ls, "--me-name", "Sam Example", "--memory", mem, "--paste", pa,
      "--known-name", "Acme", "--known-name", "Bea",
    ]);
    expect(r.code).toBe(0);
    expect(calls.readers).toEqual([
      ["gmail", "[]", ["a@example.com", "b@example.com"]],
      ["mbox", "mbox", ["a@example.com", "b@example.com"]],
      ["linkedin", { messagesCsv: "msgs", sharesCsv: "shares" }, "Sam Example", {}],
      ["memory", "memory", "mem.md"],
      ["paste", "paste"],
    ]);
    const input = calls.build[0] as { samples: unknown[]; knownNames: string[] };
    expect(input.samples).toHaveLength(5);
    expect(input.knownNames).toEqual(["Acme", "Bea"]);
  });

  it("passes the person's addresses and LinkedIn name through so their surname can be anonymised", async () => {
    const g = await tmp.file("g.json", "[]");
    const ls = await tmp.file("Shares.csv", "shares");
    const r = await run(["profile", "build", "--name", "Sam", "--gmail-json", g, "--me", "sam.example@example.com", "--linkedin-shares", ls, "--me-name", "Sam Example"]);
    expect(r.code).toBe(0);
    expect(calls.build[0]).toMatchObject({ selfNames: ["Sam"], selfAddresses: ["sam.example@example.com"], selfFullNames: ["Sam Example"] });
  });

  it("--keep-ai-drafted turns the AI-drafted filter off, and the count is printed when it is on", async () => {
    const f = await tmp.file("p.txt", "hi");
    const on = await run(["profile", "build", "--name", "Sam", "--paste", f]);
    expect(calls.build[0]).toMatchObject({ keepAiDrafted: false });
    expect(calls.build[0]).not.toHaveProperty("keepTopics");
    expect(on.out).toContain("Kept 3 samples, dropped 1. Left out 1 as AI-drafted.");
    calls.build.length = 0;
    const off = await run(["profile", "build", "--name", "Sam", "--paste", f, "--keep-ai-drafted"]);
    expect(off.code).toBe(0);
    expect(calls.build[0]).toMatchObject({ keepAiDrafted: true });
    expect(off.out).toContain("Kept 3 samples, dropped 1.\n");
  });

  it("has no --keep-topic option: sensitive samples are never kept", async () => {
    const f = await tmp.file("p.txt", "hi");
    for (const topic of ["health", "finance"]) {
      const r = await run(["profile", "build", "--name", "Sam", "--paste", f, "--keep-topic", topic]);
      expect(r.code).toBe(2);
      expect(r.err).toContain("keep-topic");
    }
    expect(calls.build).toHaveLength(0);
  });

  it("lists the new options in --help", async () => {
    const r = await run(["profile", "build", "--help"]);
    expect(r.out).not.toContain("--keep-topic");
    expect(r.out).toContain("--keep-ai-drafted");
    expect(r.out).toContain("--me-profile-url <url>");
    expect(r.out).toContain("private/");
    expect(r.out).toContain("write-like-me profile approve <file>");
  });

  it("passes --me-profile-url to the LinkedIn reader and says which profile it took as the person's", async () => {
    const lm = await tmp.file("messages.csv", "msgs");
    const given = await run(["profile", "build", "--name", "Sam", "--linkedin-messages", lm, "--me-name", "Sam Example", "--me-profile-url", "https://www.linkedin.com/in/sam-example/"]);
    expect(given.code).toBe(0);
    expect(calls.readers[0]).toEqual(["linkedin", { messagesCsv: "msgs" }, "Sam Example", { meProfileUrl: "https://www.linkedin.com/in/sam-example/" }]);
    const counted = await run(["profile", "build", "--name", "Sam", "--linkedin-messages", lm, "--me-name", "Sam Example"]);
    expect(counted.out).toContain("LinkedIn: took linkedin.com/in/sam-example as your profile (it is in the most conversations).");
    expect(counted.out).toContain("Pass --me-profile-url if that is wrong.");
    const ambiguous = await run(["profile", "build", "--name", "Sam", "--linkedin-messages", lm, "--me-name", "Ambiguous Name"]);
    expect(ambiguous.out).toContain("could not tell which profile URL in messages.csv is yours");
  });

  it("refuses --me-profile-url without --linkedin-messages, or one that is not a LinkedIn URL", async () => {
    const lm = await tmp.file("messages.csv", "msgs");
    const ls = await tmp.file("Shares.csv", "shares");
    const without = await run(["profile", "build", "--name", "Sam", "--linkedin-shares", ls, "--me-name", "Sam Example", "--me-profile-url", "https://www.linkedin.com/in/sam"]);
    expect(without.code).toBe(2);
    expect(without.err).toContain("--me-profile-url only makes sense with --linkedin-messages");
    const bad = await run(["profile", "build", "--name", "Sam", "--linkedin-messages", lm, "--me-name", "Sam Example", "--me-profile-url", "https://evil.example.com/x"]);
    expect(bad.code).toBe(2);
    expect(bad.err).toContain("must be a LinkedIn profile URL");
  });

  it("--write saves to --out, refuses to overwrite without --force, and overwrites with it", async () => {
    const f = await tmp.file("p.txt", "hi");
    const out = join(tmp.dir, "voice.md");
    const base = ["profile", "build", "--name", "Sam", "--paste", f, "--out", out, "--write"];
    const first = await run(base);
    expect(first.code).toBe(0);
    expect(first.out).toContain(`Saved ${out}`);
    expect(await readFile(out, "utf8")).toContain("RENDERED PROFILE for Sam");

    await writeFile(out, "mine");
    const second = await run(base);
    expect(second.code).toBe(2);
    expect(second.err).toContain("--force");
    expect(await readFile(out, "utf8")).toBe("mine");

    const third = await run([...base, "--force"]);
    expect(third.code).toBe(0);
    expect(await readFile(out, "utf8")).toContain("RENDERED PROFILE");
  });

  it("--write saves the profile readable by its owner only", async () => {
    const f = await tmp.file("p.txt", "hi");
    const out = join(tmp.dir, "owner-only.md");
    const r = await run(["profile", "build", "--name", "Sam", "--paste", f, "--out", out, "--write"]);
    expect(r.code).toBe(0);
    expect((await stat(out)).mode & 0o777).toBe(0o600);
  });

  it("--write creates the --out folder if it does not exist", async () => {
    const f = await tmp.file("p.txt", "hi");
    const out = join(tmp.dir, "private", "nested", "voice.md");
    const r = await run(["profile", "build", "--name", "Sam", "--paste", f, "--out", out, "--write"]);
    expect(r.code).toBe(0);
    expect(await readFile(out, "utf8")).toContain("RENDERED PROFILE for Sam");
  });

  it("refuses input files over 50 MB", async () => {
    const f = await tmp.file("big.txt", "");
    await truncate(f, 51 * 1024 * 1024);
    const r = await run(["profile", "build", "--name", "Sam", "--paste", f]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("50 MB");
  });
});

describe("binary input", () => {
  it("check refuses a file or stdin with NUL bytes, with exit 2", async () => {
    const f = await tmp.file("draft.bin", "Hey Sam\u0000\u0000ERR");
    const r = await run(["check", f]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("looks like a binary file");
    expect(r.out).toBe("");
    const s = await run(["check", "-"], { stdin: "a\u0000b" });
    expect(s.code).toBe(2);
    expect(s.err).toContain("<stdin> looks like a binary file");
  });

  it("facts refuses a draft or a source with NUL bytes, with exit 2", async () => {
    const good = await tmp.file("draft.txt", "We sold 1,500 units.");
    const bin = await tmp.file("blob.bin", "1,500\u0000");
    const draft = await run(["facts", bin, "--source", `facts=${good}`]);
    expect(draft.code).toBe(2);
    expect(draft.err).toContain("looks like a binary file");
    const source = await run(["facts", good, "--source", `facts=${bin}`]);
    expect(source.code).toBe(2);
    expect(source.err).toContain("looks like a binary file");
  });
});

describe("tells", () => {
  it("prints the rule list", async () => {
    const r = await run(["tells"]);
    expect(r).toEqual({ code: 0, out: "# Tells\n\n- em-dash\n", err: "" });
  });

  it("--write saves under the repo root and prints the path", async () => {
    const r = await run(["tells", "--write"], { repoRoot: tmp.dir });
    const target = join(tmp.dir, "skills", "write-like-me", "references", "tells.md");
    expect(r.code).toBe(0);
    expect(r.out).toBe(`${target}\n`);
    expect(await readFile(target, "utf8")).toBe("# Tells\n\n- em-dash\n");
  });
});

describe("stats", () => {
  it("prints the draft numbers", async () => {
    const f = await tmp.file("a.txt", "one two three");
    const r = await run(["stats", f]);
    expect(r.code).toBe(0);
    expect(r.out).toContain("Words: 3");
    expect(r.out).toContain("Mean sentence length: 3.1 words");
    expect(r.out).toContain("50% of sentences");
  });

  it("reads stdin and needs exactly one file", async () => {
    expect((await run(["stats", "-"], { stdin: "a b" })).out).toContain("Words: 2");
    expect((await run(["stats"])).code).toBe(2);
  });
});
