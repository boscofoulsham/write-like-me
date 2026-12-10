import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/profile/load.ts", () => ({
  parseProfile: (md: string) => {
    if (md.includes("INVALID")) throw Object.assign(new Error("bad profile"), { issues: ["channels.email.max_words: expected a positive integer"] });
    return { profile: { provenance: { reviewed_by_person: !md.includes("UNREVIEWED") } }, body: "" };
  },
}));

const { runPackageCli } = await import("../../src/dist/index.ts");

function readZip(buf: Buffer): Map<string, { data: Buffer; mode: number; date: number; time: number }> {
  const out = new Map<string, { data: Buffer; mode: number; date: number; time: number }>();
  const eocd = buf.length - 22;
  expect(buf.readUInt32LE(eocd)).toBe(0x06054b50);
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let i = 0; i < count; i++) {
    expect(buf.readUInt32LE(p)).toBe(0x02014b50);
    const method = buf.readUInt16LE(p + 10);
    const time = buf.readUInt16LE(p + 12);
    const date = buf.readUInt16LE(p + 14);
    const csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28);
    const elen = buf.readUInt16LE(p + 30);
    const clen = buf.readUInt16LE(p + 32);
    const mode = (buf.readUInt32LE(p + 38) >>> 16) & 0o7777;
    const lho = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nlen).toString("utf8");
    const lnlen = buf.readUInt16LE(lho + 26);
    const lelen = buf.readUInt16LE(lho + 28);
    const start = lho + 30 + lnlen + lelen;
    const body = buf.subarray(start, start + csize);
    out.set(name, { data: method === 8 ? inflateRawSync(body) : Buffer.from(body), mode, date, time });
    p += 46 + nlen + elen + clen;
  }
  return out;
}

const GOOD = "---\nname: write-like-me\ndescription: Writes in your voice.\n---\n\n# Skill\n";
let root: string;
let skill: string;
let out: string;
const run = async (args: string[]) => {
  const o: string[] = [];
  const e: string[] = [];
  const code = await runPackageCli(args, { out: (s) => o.push(s), err: (s) => e.push(s) });
  return { code, out: o.join("\n"), err: e.join("\n") };
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "wlm-dist-"));
  skill = join(root, "write-like-me");
  mkdirSync(join(skill, "references"), { recursive: true });
  writeFileSync(join(skill, "SKILL.md"), GOOD);
  writeFileSync(join(skill, "references", "tells.md"), "bbb ".repeat(100));
  writeFileSync(join(skill, "references", "onboarding.md"), "aaa");
  out = join(root, "out", "x.skill");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("package", () => {
  it("builds a zip with a top-level folder, sorted entries, fixed metadata", async () => {
    const r = await run(["--skill-dir", skill, "--out", out]);
    expect(r.code).toBe(0);
    expect(r.out).toContain(out);
    expect(r.out).toMatch(/files: 3/);
    expect(r.out).toMatch(/sha256: [0-9a-f]{64}/);
    const z = readZip(readFileSync(out));
    expect([...z.keys()]).toEqual(["write-like-me/SKILL.md", "write-like-me/references/onboarding.md", "write-like-me/references/tells.md"]);
    expect(z.get("write-like-me/SKILL.md")!.data.toString()).toBe(GOOD);
    expect(z.get("write-like-me/references/tells.md")!.data.toString()).toBe("bbb ".repeat(100));
    for (const v of z.values()) {
      expect(v.mode).toBe(0o644);
      expect(v.date).toBe(z.get("write-like-me/SKILL.md")!.date);
    }
  });

  it("is byte-identical across runs and mtime changes", async () => {
    const a = await run(["--skill-dir", skill, "--out", out]);
    const first = readFileSync(out);
    const { utimesSync } = await import("node:fs");
    utimesSync(join(skill, "SKILL.md"), new Date(2001, 1, 1), new Date(2001, 1, 1));
    const out2 = join(root, "second.skill");
    const b = await run(["--skill-dir", skill, "--out", out2]);
    expect(readFileSync(out2).equals(first)).toBe(true);
    expect(a.out.match(/sha256: (\w+)/)![1]).toBe(b.out.match(/sha256: (\w+)/)![1]);
  });

  it("includes a validated profile as profile.md and warns", async () => {
    const prof = join(root, "me.md");
    writeFileSync(prof, "---\nx: 1\n---\nmy samples");
    const r = await run(["--skill-dir", skill, "--profile", prof, "--out", out]);
    expect(r.code).toBe(0);
    expect(r.err).toMatch(/warning.*samples.*publicly/);
    const z = readZip(readFileSync(out));
    expect(z.get("write-like-me/profile.md")!.data.toString()).toContain("my samples");
    expect([...z.keys()]).toEqual([...z.keys()].sort());
  });

  it("replaces a profile.md already in the skill folder", async () => {
    writeFileSync(join(skill, "profile.md"), "old");
    const prof = join(root, "me.md");
    writeFileSync(prof, "new");
    await run(["--skill-dir", skill, "--profile", prof, "--out", out]);
    expect(readZip(readFileSync(out)).get("write-like-me/profile.md")!.data.toString()).toBe("new");
  });

  it("rejects an invalid profile with its issues", async () => {
    const prof = join(root, "bad.md");
    writeFileSync(prof, "INVALID");
    const r = await run(["--skill-dir", skill, "--profile", prof, "--out", out]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("channels.email.max_words");
    expect(existsSync(out)).toBe(false);
  });

  it("validates a profile.md already in the skill folder", async () => {
    writeFileSync(join(skill, "profile.md"), "INVALID not a profile at all");
    const r = await run(["--skill-dir", skill, "--out", out]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("profile is invalid");
    expect(r.err).toContain("channels.email.max_words");
    expect(existsSync(out)).toBe(false);
  });

  it("includes a valid profile.md already in the skill folder, with the warning", async () => {
    writeFileSync(join(skill, "profile.md"), "---\nx: 1\n---\nmine");
    const r = await run(["--skill-dir", skill, "--out", out]);
    expect(r.code).toBe(0);
    expect(r.err).toMatch(/warning/);
    expect(readZip(readFileSync(out)).has("write-like-me/profile.md")).toBe(true);
  });

  it("refuses a profile the person has not reviewed unless --allow-unreviewed", async () => {
    const prof = join(root, "me.md");
    writeFileSync(prof, "UNREVIEWED draft");
    const r = await run(["--skill-dir", skill, "--profile", prof, "--out", out]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("reviewed_by_person");
    expect(r.err).toContain("--allow-unreviewed");
    expect(existsSync(out)).toBe(false);
    expect((await run(["--skill-dir", skill, "--profile", prof, "--out", out, "--allow-unreviewed"])).code).toBe(0);
    expect(existsSync(out)).toBe(true);
  });

  it("refuses an unreviewed profile.md already in the skill folder too", async () => {
    writeFileSync(join(skill, "profile.md"), "UNREVIEWED draft");
    const r = await run(["--skill-dir", skill, "--out", out]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("reviewed_by_person");
  });

  it("needs --force to overwrite an existing --out file", async () => {
    mkdirSync(join(root, "out"), { recursive: true });
    writeFileSync(out, "keep me");
    const r = await run(["--skill-dir", skill, "--out", out]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("--force");
    expect(readFileSync(out, "utf8")).toBe("keep me");
    expect((await run(["--skill-dir", skill, "--out", out, "--force"])).code).toBe(0);
    expect(readFileSync(out).subarray(0, 4).readUInt32LE(0)).toBe(0x04034b50);
  });

  it("does not warn without a profile", async () => {
    expect((await run(["--skill-dir", skill, "--out", out])).err).toBe("");
  });
});

describe("refusals", () => {
  it("refuses symlinks", async () => {
    writeFileSync(join(root, "outside.txt"), "secret");
    symlinkSync(join(root, "outside.txt"), join(skill, "references", "link.md"));
    const r = await run(["--skill-dir", skill, "--out", out]);
    expect(r.code).toBe(2);
    expect(r.err).toMatch(/symlink.*link\.md/);
  });

  it("refuses a symlinked skill folder", async () => {
    const link = join(root, "linked");
    symlinkSync(skill, link);
    expect((await run(["--skill-dir", link, "--out", out])).code).toBe(2);
  });

  it("refuses file names with control or bidi characters, and does not print them raw", async () => {
    for (const bad of ["x\u001b[31mred\u0007", "a\u202egnp.md", "tab\tname.md", "zw\u200bj.md"]) {
      const p = join(skill, "references", bad);
      writeFileSync(p, "x");
      const r = await run(["--skill-dir", skill, "--out", out]);
      expect(r.code, JSON.stringify(bad)).toBe(2);
      expect(r.err).toContain("control or bidi");
      const raw = [...r.err].filter((ch) => ch !== "\n" && (ch.charCodeAt(0) < 0x20 || ch === "\u202e" || ch === "\u200b"));
      expect(raw).toEqual([]);
      expect(existsSync(out)).toBe(false);
      rmSync(p);
    }
  });

  it("refuses dotfiles", async () => {
    writeFileSync(join(skill, ".env"), "x");
    const r = await run(["--skill-dir", skill, "--out", out]);
    expect(r.code).toBe(2);
    expect(r.err).toContain(".env");
  });

  it("refuses files over 5 MB", async () => {
    writeFileSync(join(skill, "references", "profile-format.md"), Buffer.alloc(5 * 1024 * 1024 + 1));
    const r = await run(["--skill-dir", skill, "--out", out]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("5 MB");
  });

  it("refuses a missing skill folder, SKILL.md or profile", async () => {
    expect((await run(["--skill-dir", join(root, "nope"), "--out", out])).code).toBe(2);
    rmSync(join(skill, "SKILL.md"));
    expect((await run(["--skill-dir", skill, "--out", out])).err).toContain("SKILL.md not found");
    writeFileSync(join(skill, "SKILL.md"), GOOD);
    expect((await run(["--skill-dir", skill, "--profile", join(root, "none.md"), "--out", out])).code).toBe(2);
  });
});

describe("frontmatter", () => {
  const cases: [string, string, string][] = [
    ["no frontmatter", "# hi", "no YAML frontmatter"],
    ["bad yaml", "---\nname: [\n---\n", "not valid YAML"],
    ["missing name", "---\ndescription: d\n---\n", "name: required"],
    ["uppercase name", "---\nname: Write-Like-Me\ndescription: d\n---\n", "lowercase"],
    ["name mismatch", "---\nname: other\ndescription: d\n---\n", "must match the folder name"],
    ["long name", `---\nname: ${"a".repeat(65)}\ndescription: d\n---\n`, "maximum is 64"],
    ["empty description", "---\nname: write-like-me\ndescription: ''\n---\n", "description: required"],
    ["long description", `---\nname: write-like-me\ndescription: ${"d".repeat(1025)}\n---\n`, "maximum is 1024"],
  ];
  for (const [label, md, msg] of cases) {
    it(`rejects ${label}`, async () => {
      writeFileSync(join(skill, "SKILL.md"), md);
      const r = await run(["--skill-dir", skill, "--out", out]);
      expect(r.code).toBe(2);
      expect(r.err).toContain(msg);
    });
  }
});

describe("usage", () => {
  it("exits 2 on unknown flags and positionals", async () => {
    expect((await run(["--nope"])).code).toBe(2);
    expect((await run(["extra"])).code).toBe(2);
    expect((await run(["--out"])).code).toBe(2);
  });
  it("prints help with exit 0", async () => {
    const r = await run(["--help"]);
    expect(r.code).toBe(0);
    expect(r.out).toContain("Usage");
  });
});
