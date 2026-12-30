import type { AgentToolsList, ThreadToolOverrides } from "@t3tools/contracts/agentTools";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";

export function computeNextToolOverrides(
  current: ThreadToolOverrides | undefined,
  kind: "skills" | "mcpServers",
  name: string,
  nextEnabled: boolean,
  settingsEnabled: boolean,
): ThreadToolOverrides {
  const next = { ...current };
  const entries = { ...current?.[kind], [name]: nextEnabled };
  if (nextEnabled === settingsEnabled) delete entries[name];
  next[kind] = entries;
  if (!Object.keys(next.skills ?? {}).length) delete next.skills;
  if (!Object.keys(next.mcpServers ?? {}).length) delete next.mcpServers;
  return next;
}

export function applyDraftOverridesToToolsList(
  tools: AgentToolsList,
  overrides: ThreadToolOverrides | undefined,
): AgentToolsList {
  if (!overrides) return tools;
  function overlay<T extends { name: string; enabled: boolean }>(
    rows: readonly T[],
    values: ThreadToolOverrides["skills"],
  ) {
    return rows.map((row) =>
      values && Object.hasOwn(values, row.name)
        ? { ...row, enabled: values[row.name]! }
        : row,
    );
  }
  return {
    skills: overlay(tools.skills, overrides.skills),
    mcpServers: overlay(tools.mcpServers, overrides.mcpServers),
  };
}

export function filterSkillsForProvider(
  skills: AgentToolsList["skills"],
  providerInstanceId: ProviderInstanceId | null | undefined,
) {
  return providerInstanceId == null
    ? skills
    : skills.filter((skill) => skill.providers.includes(providerInstanceId));
}

export function countActiveSkillOverrides(overrides: ThreadToolOverrides | undefined) {
  return Object.keys(overrides?.skills ?? {}).length;
}

export function countActiveMcpOverrides(overrides: ThreadToolOverrides | undefined) {
  return Object.keys(overrides?.mcpServers ?? {}).length;
}

export function resetToolOverridesCategory(
  overrides: ThreadToolOverrides | undefined,
  kind: "skills" | "mcpServers",
): ThreadToolOverrides {
  const next = { ...overrides };
  delete next[kind];
  return next;
}

export function countActiveToolOverrides(overrides: ThreadToolOverrides | undefined) {
  return countActiveSkillOverrides(overrides) + countActiveMcpOverrides(overrides);
}

// Draft IDs survive a failed launch that assigns the retry a new thread ID.
const drafts = new Map<string, ThreadToolOverrides>();
const listeners = new Set<() => void>();

export const composerToolsStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  get(key: string | null) {
    return key === null ? undefined : drafts.get(key);
  },
  set(key: string, overrides: ThreadToolOverrides) {
    if (countActiveToolOverrides(overrides)) drafts.set(key, overrides);
    else if (!drafts.delete(key)) return;
    for (const listener of listeners) listener();
  },
};
