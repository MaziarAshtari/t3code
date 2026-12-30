import { describe, expect, it } from "vite-plus/test";

import { describeSkillSource } from "./skillSourceMeta";

describe("describeSkillSource", () => {
  it("prioritizes built-ins and virtual sources over scope", () => {
    expect(describeSkillSource("skill://app", "user", true).label).toBe("Built-in");
    expect(describeSkillSource("acp://provider/a", "workspace", false).label).toBe("Virtual");
  });

  it("distinguishes personal directories from nested project skills", () => {
    expect(describeSkillSource("/home/me/.agents/skills/a", undefined, false).label).toBe(
      "Personal",
    );
    expect(describeSkillSource("~/.config/tool/skills/a", undefined, false).label).toBe("Personal");
    expect(describeSkillSource("C:\\Users\\me\\.codex\\skills\\a", undefined, false).label).toBe(
      "Personal",
    );
    expect(describeSkillSource("/home/me/repo/.claude/skills/a", undefined, false).label).toBe(
      "Project",
    );
    expect(describeSkillSource("/elsewhere/a", "repo", false).label).toBe("Project");
    expect(describeSkillSource("/elsewhere/a", "user", false).label).toBe("Personal");
    expect(describeSkillSource("/elsewhere/a", undefined, false).label).toBe("Skill");
  });
});
