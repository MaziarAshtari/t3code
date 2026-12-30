/* oxlint-disable t3code/no-untranslated-copy -- personal fork component intentionally avoids upstream i18n catalog diffs */
import { useAtomRefresh } from "@effect/atom-react";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useMcpServerDialog } from "../components/settings/McpServerDialog";
import { McpServerInspectorDialog } from "./McpServerInspectorDialog";
import { SkillInspectorDialog } from "./SkillInspectorDialog";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { AgentToolsList, ThreadToolOverrides } from "@t3tools/contracts/agentTools";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import {
  ORCHESTRATION_V2_HANDOFF_BLOCKING_RUN_STATUSES,
  type OrchestrationV2Run,
} from "@t3tools/contracts/orchestrationV2";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { BookOpenIcon, PlugIcon } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "../components/ui/popover";
import { SharedTooltipTrigger } from "../components/ui/shared-tooltip";
import { Switch } from "../components/ui/switch";
import { toastManager } from "../components/ui/toast";
import { useEnvironmentQuery } from "../state/query";
import { serverEnvironment } from "../state/server";
import { threadEnvironment } from "../state/threads";
import { useOrchestrationCommand } from "../state/use-orchestration-command";
import type { Thread } from "../types";
import {
  applyDraftOverridesToToolsList,
  composerToolsStore,
  computeNextToolOverrides,
  countActiveSkillOverrides,
  countActiveMcpOverrides,
  resetToolOverridesCategory,
  filterSkillsForProvider,
} from "./composerToolsStore";

const blockingStatuses: ReadonlySet<string> = new Set(ORCHESTRATION_V2_HANDOFF_BLOCKING_RUN_STATUSES);

type ToolRow = AgentToolsList["skills" | "mcpServers"][number];

interface ToolsProps {
  threadRef?: ScopedThreadRef | undefined;
  cwd?: string | undefined;
  environmentId: EnvironmentId;
  thread: Thread | undefined;
  draftId: string | null;
  projectId: ProjectId | null;
  providerInstanceId: ProviderInstanceId;
  isRunning: boolean;
  runs: readonly OrchestrationV2Run[];
  canEdit: boolean;
}

export function ComposerToolsPopover(props: ToolsProps) {
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState<ToolRow | null>(null);
  const { environmentId, thread, draftId, projectId } = props;
  const mcpDialog = useMcpServerDialog({ environmentId });
  const refreshTools = useAtomRefresh(serverEnvironment.toolsList({
    environmentId,
    input: draftId === null && thread ? { threadId: thread.id } : projectId ? { projectId } : {},
  }));
  const closeInspector = () => setSelected(null);
  return (
    <>
      <ToolButton {...props} kind="skills" saving={saving} setSaving={setSaving} inspect={setSelected} />
      <ToolButton {...props} kind="mcpServers" saving={saving} setSaving={setSaving} inspect={setSelected} />
      {selected && ("summary" in selected ? (
        <McpServerInspectorDialog
          open
          onOpenChange={closeInspector}
          environmentId={environmentId}
          server={selected}
          projectId={projectId}
          onEdit={mcpDialog.edit}
        />
      ) : (
        <SkillInspectorDialog
          key={props.providerInstanceId}
          open
          onOpenChange={closeInspector}
          environmentId={environmentId}
          skillName={selected.name}
          fallbackDescription={selected.description}
          providerInstanceId={props.providerInstanceId}
          threadId={draftId === null ? thread?.id : undefined}
          projectId={projectId}
          threadRef={props.threadRef}
          cwd={props.cwd}
          onSaved={refreshTools}
        />
      ))}
      {mcpDialog.dialog}
    </>
  );
}

function ToolButton({
  kind,
  inspect,
  saving,
  setSaving,
  environmentId,
  thread,
  draftId,
  projectId,
  providerInstanceId,
  isRunning,
  runs,
  canEdit,
}: ToolsProps & {
  kind: "skills" | "mcpServers";
  inspect: (row: ToolRow) => void;
  saving: boolean;
  setSaving: (saving: boolean) => void;
}) {
  const isSkills = kind === "skills";
  const label = isSkills ? "Thread skills" : "MCP servers";
  const Icon = isSkills ? BookOpenIcon : PlugIcon;
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const draft = useSyncExternalStore(composerToolsStore.subscribe, () =>
    composerToolsStore.get(draftId),
  );
  const overrides = draftId === null ? thread?.source.toolOverrides : draft;
  const count = isSkills ? countActiveSkillOverrides(overrides) : countActiveMcpOverrides(overrides);
  const query = useEnvironmentQuery(
    open && (draftId !== null || thread)
      ? serverEnvironment.toolsList({
          environmentId,
          input: draftId === null && thread ? { threadId: thread.id } : projectId ? { projectId } : {},
        })
      : null,
  );
  const save = useOrchestrationCommand(threadEnvironment.setToolOverrides, { reportFailure: false });
  const busy =
    open &&
    draftId === null &&
    (isRunning ||
      thread?.hasPendingApprovals ||
      thread?.hasPendingUserInput ||
      runs.some((run) => blockingStatuses.has(run.status)));
  const disabled = !canEdit || busy || saving || query.isPending || query.error !== null;

  async function apply(toolOverrides: ThreadToolOverrides) {
    if (disabled) return;
    if (draftId !== null) {
      composerToolsStore.set(draftId, toolOverrides);
      return;
    }
    if (!thread) return;
    setSaving(true);
    try {
      const result = await save({ environmentId, input: { threadId: thread.id, toolOverrides } });
      if (result._tag === "Failure") throw squashAtomCommandFailure(result);
      query.refresh();
    } catch (error) {
      toastManager.add({
        type: "error",
        title: "Could not update thread tools",
        description: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setSaving(false);
    }
  }

  const tools = query.data && applyDraftOverridesToToolsList(query.data, draft);
  const rows: AgentToolsList[typeof kind] = isSkills
    ? filterSkillsForProvider(tools?.skills ?? [], providerInstanceId)
    : tools?.mcpServers ?? [];
  const searchable = rows.length > 6;
  const term = searchable ? search.trim().toLowerCase() : "";

  const visible = rows.filter((row) => {
    const detail = "summary" in row ? row.summary : row.description;
    return !term || row.name.toLowerCase().includes(term) || detail?.toLowerCase().includes(term);
  });

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setSearch("");
      }}
    >
      <SharedTooltipTrigger
        label={label}
        disabled={open}
        render={
          <PopoverTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="relative"
                aria-label={count ? `${label}, custom settings` : label}
              />
            }
          />
        }
      >
        <Icon />
        {count > 0 && <span className="absolute end-0.5 top-0.5 size-1.5 rounded-full bg-primary" />}
      </SharedTooltipTrigger>
      <PopoverPopup width="md" padding="compact" side="top" align="start">
        <div className="flex h-7 items-center justify-between">
          <PopoverTitle>{isSkills ? "Skills" : "MCP Servers"}</PopoverTitle>
          {count > 0 && (
            <Button type="button" variant="ghost" size="xs" disabled={disabled} onClick={() => void apply(resetToolOverridesCategory(overrides, kind))}>
              Reset
            </Button>
          )}
        </div>
        {busy && (
          <p className="py-1 text-xs text-muted-foreground">
            Tools can change once the current turn finishes.
          </p>
        )}
        {query.error && <p role="alert" className="text-xs text-destructive">{query.error}</p>}
        {!tools && !query.error && <p className="text-xs text-muted-foreground">Loading tools…</p>}
        {searchable && (
          <Input
            type="search"
            size="compact"
            placeholder="Search tools"
            aria-label="Search tools"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.preventDefault();
            }}
          />
        )}
        {tools && (
          <div className="max-h-[min(50vh,24rem)] overflow-y-auto overscroll-contain">
            {visible.length === 0 && (
              <p className="py-1 text-xs text-muted-foreground">
                {rows.length ? "No matches" : kind === "skills"
                  ? "No skills available for this provider."
                  : "Configure MCP servers in Settings → Tools"}
              </p>
            )}
            {visible.map((row) => {
              const detail = "summary" in row ? row.summary : row.description;
              return (
                <div key={row.name} className="flex items-center gap-2 py-1">
                  <button
                    type="button"
                    className="min-w-0 flex-1 rounded-md px-1 py-0.5 text-start text-sm hover:bg-accent"
                    onClick={() => {
                      setSearch("");
                      setOpen(false);
                      inspect(row);
                    }}
                  >
                    <span className="block truncate">{row.name}</span>
                    {detail && (
                      <span className="block truncate text-xs text-muted-foreground">
                        {detail}
                      </span>
                    )}
                  </button>
                  <Switch
                    size="sm"
                    aria-label={row.name}
                    disabled={disabled}
                    checked={row.enabled}
                    onCheckedChange={(enabled) =>
                      void apply(
                        computeNextToolOverrides(overrides, kind, row.name, enabled, row.settingsEnabled),
                      )
                    }
                  />
                </div>
              );
            })}
          </div>
        )}
      </PopoverPopup>
    </Popover>
  );
}
