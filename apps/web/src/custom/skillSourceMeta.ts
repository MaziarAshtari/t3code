/* oxlint-disable t3code/no-untranslated-copy -- personal fork helper intentionally avoids upstream i18n catalog diffs */
export function isVirtualSkillPath(path: string): boolean {
  return /^[a-z][a-z\d+.-]*:\/\//i.test(path);
}

export function describeSkillSource(path: string, scope: string | undefined, builtIn: boolean) {
  if (builtIn) return { label: "Built-in", tone: "bg-warning/15 text-warning-foreground" };
  if (isVirtualSkillPath(path)) return { label: "Virtual", tone: "bg-primary/10 text-primary" };
  const normalized = path.replaceAll("\\", "/").toLowerCase();
  const project = { label: "Project", tone: "bg-info/10 text-info-foreground" };
  const personal = {
    label: "Personal",
    tone: "bg-success/10 text-success-foreground",
  };
  if (/^(workspace|repo|project)$/i.test(scope ?? "")) return project;
  if (/^(user|personal|global)$/i.test(scope ?? "")) return personal;
  if (
    /^(?:~|(?:[a-z]:)?\/(?:home|users)\/[^/]+|\/root)\/(?:\.[^/]+\/|appdata\/).*skills\//.test(
      normalized,
    )
  ) {
    return personal;
  }
  if (/(^|\/)\.(agents|claude|codex)\/skills\//.test(normalized)) return project;
  return { label: "Skill", tone: "bg-muted text-muted-foreground" };
}
