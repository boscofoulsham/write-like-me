// evals prepare --profiles DIR: an eval arm whose voice profiles come from another folder (for example profiles built by
// `write-like-me profile build` instead of written by hand). The packets, the hashes, the deterministic metrics, the
// work and run file meta and the contamination checks all follow that folder.
import { appendFileSync, cpSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { readRunFile } from "../../src/evals/runfile.ts";
import { fileSha256 } from "../../src/evals/util.ts";
import { WorkMeta, paths } from "../../src/evals/work.ts";
import { cli, copyRepo, fullRun, readKey, writeAnswers } from "./helpers.ts";

vi.mock("../../src/tells/check.ts", () => import("./fakes/tells.ts"));
vi.mock("../../src/facts/check.ts", () => import("./fakes/facts.ts"));
vi.mock("../../src/profile/load.ts", () => import("./fakes/profile.ts"));

const MARKER = "built by the onboarding pipeline";

/** A repo copy with built/ holding the voice profiles, Alex's changed: a marker sample and "quick one" banned. */
function repoWithBuilt(): { root: string; built: string } {
  const root = copyRepo();
  const built = join(root, "built");
  cpSync(join(root, "voice"), built, { recursive: true });
  const alex = join(built, "alex-example.md");
  writeFileSync(alex, readFileSync(alex, "utf8").replace('  - "circle back"', '  - "circle back"\n  - "quick one"').replace('    text: "on my way, start without me"', `    text: "on my way, start without me"\n  - channel: email\n    text: "${MARKER}"`));
  return { root, built };
}

const prepare = (root: string, work: string, extra: string[] = []) => cli(["prepare", "--split", "dev", "--runs", "1", "--seed", "7", "--out", work, "--root", root, ...extra]);

describe("evals prepare --profiles", () => {
  it("defaults to voice/ and records it in the work and run file meta", async () => {
    const run = await fullRun({ runs: 1 });
    expect(WorkMeta.parse(JSON.parse(readFileSync(paths(run.work).meta, "utf8"))).profilesDir).toBe("voice");
    expect(readRunFile(run.runFile).meta.profilesDir).toBe("voice");
    // An older run file without the field means voice/ and stays fresh.
    const raw = JSON.parse(readFileSync(run.runFile, "utf8")) as { meta: Record<string, unknown> };
    delete raw.meta.profilesDir;
    writeFileSync(run.runFile, `${JSON.stringify(raw, null, 2)}\n`);
    const rep = await cli(["report", "--run", run.runFile, "--fresh", "--root", run.root]);
    expect(rep.err).toBe("");
    expect(rep.code).toBe(0);
  });

  it("shows the skill and profile conditions the profiles from DIR, hashes them and records the folder", async () => {
    const { root, built } = repoWithBuilt();
    const work = join(root, "w");
    const r = await prepare(root, work, ["--baseline", "profile", "--profiles", built]);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain("profiles from built/");
    const meta = WorkMeta.parse(JSON.parse(readFileSync(paths(work).meta, "utf8")));
    expect(meta.profilesDir).toBe("built");
    expect(meta.hashes.profiles["alex-example"]).toBe(fileSha256(join(built, "alex-example.md")));
    expect(meta.hashes.profiles["alex-example"]).not.toBe(fileSha256(join(root, "voice", "alex-example.md")));
    const builtAlex = readFileSync(join(built, "alex-example.md"), "utf8").trim();
    for (const [id, k] of Object.entries(readKey(work).packets)) {
      const text = readFileSync(join(paths(work).gen, k.group, `${id}.md`), "utf8");
      if (k.persona === "alex-example") expect(text).toContain(builtAlex);
      else expect(text).not.toContain(MARKER);
    }
  });

  it("scores with the profiles from DIR, records profilesDir in the run file, and only DIR's files make the run stale", async () => {
    const { root, built } = repoWithBuilt();
    const run = await fullRun({ root, runs: 1, profiles: built });
    const r = readRunFile(run.runFile);
    expect(r.meta.profilesDir).toBe("built");
    expect(r.hashes.profiles["alex-example"]).toBe(fileSha256(join(built, "alex-example.md")));
    // The built profile bans "quick one", which every skill draft says: the with-profile tells use the built profile.
    const alexSkill = r.outputs.filter((o) => o.condition === "skill" && o.task.startsWith("dev-alex"));
    expect(alexSkill.length).toBeGreaterThan(0);
    for (const o of alexSkill) expect(o.metrics.withProfile.warning).toBe(1);
    const report = () => cli(["report", "--run", run.runFile, "--fresh", "--root", root]);
    expect((await report()).code).toBe(0);
    appendFileSync(join(root, "voice", "alex-example.md"), "\nedited\n");
    expect((await report()).code).toBe(0);
    appendFileSync(join(built, "alex-example.md"), "\nedited\n");
    const stale = await report();
    expect(stale.code).toBe(1);
    expect(stale.err).toMatch(/voice profile for alex-example \(built\/alex-example\.md\) was [0-9a-f]{12} when measured/);
  });

  it("judge-prepare fails when a profile in DIR changed since prepare", async () => {
    const { root, built } = repoWithBuilt();
    const work = join(root, "w");
    expect((await prepare(root, work, ["--profiles", built])).code).toBe(0);
    writeAnswers(work);
    appendFileSync(join(built, "dana-sample.md"), "\nedited\n");
    const r = await cli(["judge-prepare", "--work", work, "--root", root]);
    expect(r.code).toBe(1);
    expect(r.err).toContain("voice profile dana-sample changed since prepare");
  });

  it("fails when DIR has no profile for a persona", async () => {
    const { root, built } = repoWithBuilt();
    const empty = join(root, "nothing");
    cpSync(join(built, "alex-example.md"), join(empty, "alex-example.md"), { recursive: true });
    const r = await prepare(root, join(root, "w"), ["--profiles", empty]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("the voice profile for dana-sample is missing");
  });

  it("applies the contamination checks to DIR: a task's figure or a judge-sample phrase in a profile fails unless listed", async () => {
    const { root, built } = repoWithBuilt();
    const alex = join(built, "alex-example.md");
    const clean = readFileSync(alex, "utf8");
    // A figure from dev-alex-intro ("1,250 customers") in the built profile.
    writeFileSync(alex, clean.replace(MARKER, "we moved 1,250 customers last year"));
    let r = await prepare(root, join(root, "w1"), ["--profiles", built]);
    expect(r.code).toBe(2);
    expect(r.err).toContain('task dev-alex-intro: number "1250" is in built/alex-example.md');
    // A run on voice/ does not see built/, so the figure there does not matter to it.
    expect((await prepare(root, join(root, "w2"), ["--profiles", join(root, "voice")])).code).toBe(0);
    writeFileSync(join(root, "evals", "contamination.yml"), 'version: 1\ntasks:\n  dev-alex-intro:\n    - token: "1250"\n      note: listed on purpose for this test\n');
    expect((await prepare(root, join(root, "w3"), ["--profiles", built])).code).toBe(0);

    // A phrase from Alex's judge samples in a built profile sample.
    writeFileSync(alex, clean.replace(MARKER, "Slides are in the folder. Next time, a smaller room."));
    r = await prepare(root, join(root, "w4"), ["--profiles", built]);
    expect(r.code).toBe(2);
    expect(r.err).toContain('built/alex-example.md shares "slides are in the folder next time a smaller room" with the judge samples of alex-example');
  });
});
