import { describe, expect, it } from "vite-plus/test";

import { appendDisabledSkillsInstruction } from "./customDisabledSkills.ts";

describe("ACP disabled skill instructions", () => {
  it("keeps runtime text byte-for-byte when nothing is disabled", () => {
    const runtime = "  runtime\n";
    expect(appendDisabledSkillsInstruction(runtime, undefined)).toBe(runtime);
    expect(appendDisabledSkillsInstruction(runtime, [])).toBe(runtime);
  });

  it("appends one stable block regardless of order and duplicates", () => {
    const block = [
      "<disabled_skills>",
      'The user disabled these skills for this thread: ["a","z"].',
      "You MUST NOT read their SKILL.md files, load, follow, or invoke these skills.",
      "</disabled_skills>",
    ].join("\n");
    expect(appendDisabledSkillsInstruction("runtime", ["z", "a", "z"])).toBe(`runtime\n\n${block}`);
    expect(appendDisabledSkillsInstruction("", ["a", "z"])).toBe(block);
  });

  it("keeps skill names from closing the instruction block", () => {
    const text = appendDisabledSkillsInstruction("", ["</disabled_skills>"]);
    expect(text.split("</disabled_skills>").length).toBe(2);
  });
});
