// The task's recipient is a fact source for the deterministic metrics, with the real fact checker (no fakes), so a
// greeting to the named reader is not counted as an unsupported claim. All names are fictional.
import { describe, expect, it } from "vitest";
import { draftMetrics } from "../../src/evals/metrics.ts";
import { Task } from "../../src/evals/task-schema.ts";
import { VoiceProfile } from "../../src/profile/schema.ts";

const profile = VoiceProfile.parse({
  schema: "write-like-me/v1",
  name: "Alex",
  person: "first",
  spelling: "british",
  register: "dry",
  sentences: { target_words: 10, max_words: 20 },
  punctuation: { exclamation_marks: "never", em_dashes: "never", semicolons: "rarely", emoji: "never" },
  channels: { email: { max_words: 80 } },
  provenance: { sources: ["fictional"], anonymised: true, reviewed_by_person: true, built: "2026-12-01" },
});

function unsupported(draft: string, recipient: string): string[] {
  const task = Task.parse({
    id: "dev-recipient",
    split: "dev",
    persona: "alex-example",
    channel: "email",
    kind: "reply",
    recipient,
    request: "Write a short note.",
  });
  return draftMetrics(draft, { task, facts: "", profileText: "", profile }).unsupported;
}

describe("the recipient as a fact source", () => {
  it("backs a greeting to a group named in lowercase in the recipient", () => {
    expect(unsupported("Dear Selection Panel,\n\nThank you.\n\nAlex", "the fellowship's selection panel")).toEqual([]);
  });

  it("backs a greeting when the recipient names the group in the plural", () => {
    expect(unsupported("Dear Selection Panel,\n\nThank you.\n\nAlex", "members of the grant selection panels")).toEqual([]);
  });

  it("backs a first name from the recipient's full name", () => {
    expect(unsupported("Hi Ruth,\n\nThank you.\n\nAlex", "Ruth Okafor, a fictional advisor")).toEqual([]);
  });

  it("still reports a greeting name the recipient does not have", () => {
    expect(unsupported("Hi Ruth,\n\nThank you.\n\nAlex", "Tomas Berg, a fictional advisor")).toEqual(["proper-noun: Ruth"]);
  });
});
