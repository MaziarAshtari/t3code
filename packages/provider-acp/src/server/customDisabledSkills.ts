export function appendDisabledSkillsInstruction(
  runtimeInstructions: string,
  disabledSkills: ReadonlyArray<string> | undefined,
): string {
  if (!disabledSkills?.length) return runtimeInstructions;
  const names = JSON.stringify([...new Set(disabledSkills)].sort()).replaceAll("<", "\\u003c");
  const block = [
    "<disabled_skills>",
    `The user disabled these skills for this thread: ${names}.`,
    "You MUST NOT read their SKILL.md files, load, follow, or invoke these skills.",
    "</disabled_skills>",
  ].join("\n");
  return runtimeInstructions ? `${runtimeInstructions}\n\n${block}` : block;
}
