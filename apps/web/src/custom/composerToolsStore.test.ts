import type { AgentToolsList } from "@t3tools/contracts/agentTools";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { describe, expect, it } from "vite-plus/test";

import {
  applyDraftOverridesToToolsList,
  composerToolsStore,
  computeNextToolOverrides,
  countActiveToolOverrides,
  countActiveSkillOverrides,
  countActiveMcpOverrides,
  resetToolOverridesCategory,
  filterSkillsForProvider,
} from "./composerToolsStore";

const codex = ProviderInstanceId.make("codex");
const kiro = ProviderInstanceId.make("kiro");
const tools: AgentToolsList = {
  skills: [
    { name: "review", providers: [codex], enabled: true, settingsEnabled: true },
    { name: "plan", providers: [codex, kiro], enabled: false, settingsEnabled: false },
  ],
  mcpServers: [
    { name: "docs", summary: "docs", definedBy: "settings", enabled: false, settingsEnabled: false },
  ],
};

describe("composer tool overrides", () => {
  it("preserves unrelated switches and removes both maps on return to settings", () => {
    const off = computeNextToolOverrides(undefined, "skills", "review", false, true);
    const both = computeNextToolOverrides(off, "mcpServers", "docs", true, false);
    expect(off).toEqual({ skills: { review: false } });
    expect(both).toEqual({ ...off, mcpServers: { docs: true } });
    expect(countActiveToolOverrides(both)).toBe(2);
    const one = computeNextToolOverrides(both, "skills", "review", true, true);
    expect(one).toEqual({ mcpServers: { docs: true } });
    expect(computeNextToolOverrides(one, "mcpServers", "docs", false, false)).toEqual({});
    expect(countActiveToolOverrides(undefined)).toBe(0);
  });

  it("counts and resets each category independently", () => {
    const skills = { review: false, plan: true };
    const mcpServers = { docs: true };
    const both = { skills, mcpServers };
    expect(countActiveSkillOverrides(both)).toBe(2);
    expect(countActiveMcpOverrides(both)).toBe(1);
    expect(countActiveSkillOverrides({ mcpServers })).toBe(0);
    expect(countActiveMcpOverrides({ skills })).toBe(0);
    expect(resetToolOverridesCategory(both, "skills")).toEqual({ mcpServers });
    expect(resetToolOverridesCategory(both, "mcpServers")).toEqual({ skills });
    expect(resetToolOverridesCategory({ skills }, "skills")).toEqual({});
    expect(countActiveToolOverrides(both)).toBe(3);
  });

  it("overlays drafts without mutating the project defaults", () => {
    const result = applyDraftOverridesToToolsList(tools, {
      skills: { review: false },
      mcpServers: { docs: true },
    });
    expect(result.skills.map((row) => row.enabled)).toEqual([false, false]);
    expect(result.mcpServers[0]?.enabled).toBe(true);
    expect(result.skills[0]?.settingsEnabled).toBe(true);
    expect(tools.skills[0]?.enabled).toBe(true);
    expect(tools.mcpServers[0]?.enabled).toBe(false);
  });

  it("only falls back to all skills when no provider is selected", () => {
    expect(filterSkillsForProvider(tools.skills, kiro)).toEqual([tools.skills[1]]);
    expect(filterSkillsForProvider(tools.skills, ProviderInstanceId.make("other"))).toEqual([]);
    expect(filterSkillsForProvider(tools.skills, null)).toBe(tools.skills);
    expect(filterSkillsForProvider(tools.skills, undefined)).toBe(tools.skills);
  });

  it("isolates drafts and releases the entry when reset or launched", () => {
    let updates = 0;
    const unsubscribe = composerToolsStore.subscribe(() => updates++);
    composerToolsStore.set("first", { skills: { review: false } });
    expect(composerToolsStore.get("second")).toBe(undefined);
    expect(countActiveToolOverrides(composerToolsStore.get("first"))).toBe(1);
    composerToolsStore.set("first", {});
    unsubscribe();
    expect(composerToolsStore.get("first")).toBe(undefined);
    expect(updates).toBe(2);
  });
});
