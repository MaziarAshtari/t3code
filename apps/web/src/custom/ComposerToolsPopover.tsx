/* oxlint-disable t3code/no-untranslated-copy -- personal fork component intentionally avoids upstream i18n catalog diffs */
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { AgentToolsList, ThreadToolOverrides } from "@t3tools/contracts/agentTools";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import {
  ORCHESTRATION_V2_HANDOFF_BLOCKING_RUN_STATUSES,
  type OrchestrationV2Run,
} from "@t3tools/contracts/orchestrationV2";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { SlidersHorizontalIcon } from "lucide-react";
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
  countActiveToolOverrides,
  filterSkillsForProvider,
} from "./composerToolsStore";

const blockingStatuses: ReadonlySet<string> = new Set(ORCHESTRATION_V2_HANDOFF_BLOCKING_RUN_STATUSES);

export function ComposerToolsPopover({
  environmentId,
  thread,
  draftId,
  projectId,
  providerInstanceId,
  isRunning,
  runs,
  canEdit,
}: {
  environmentId: EnvironmentId;
  thread: Thread | undefined;
  draftId: string | null;
  projectId: ProjectId | null;
  providerInstanceId: ProviderInstanceId;
  isRunning: boolean;
  runs: readonly OrchestrationV2Run[];
  canEdit: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const draft = useSyncExternalStore(composerToolsStore.subscribe, () =>
    composerToolsStore.get(draftId),
  );
  const overrides = draftId === null ? thread?.source.toolOverrides : draft;
  const count = countActiveToolOverrides(overrides);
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
  const skills = filterSkillsForProvider(tools?.skills ?? [], providerInstanceId);
  const servers = tools?.mcpServers ?? [];
  const searchable = skills.length + servers.length > 6;
  const term = searchable ? search.trim().toLowerCase() : "";

  function section(kind: "skills" | "mcpServers", rows: AgentToolsList["skills" | "mcpServers"]) {
    const visible = rows.filter((row) => {
      const detail = "summary" in row ? row.summary : row.description;
      return !term || row.name.toLowerCase().includes(term) || detail?.toLowerCase().includes(term);
    });
    return (
      <section className="mt-3">
        <h3 className="mb-1 text-xs font-medium text-muted-foreground">
          {kind === "skills" ? "Skills" : "MCP Servers"}
        </h3>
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
            <label key={row.name} className="flex items-center gap-3 py-1.5 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block truncate">{row.name}</span>
                {detail && (
                  <span className="block truncate text-xs text-muted-foreground">
                    {detail}
                  </span>
                )}
              </span>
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
            </label>
          );
        })}
      </section>
    );
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setSearch("");
      }}
    >
      <SharedTooltipTrigger
        label="Thread tools"
        disabled={open}
        render={
          <PopoverTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="relative me-2"
                aria-label={count ? "Thread tools, custom settings" : "Thread tools"}
              />
            }
          />
        }
      >
        <SlidersHorizontalIcon />
        {count > 0 && <span className="absolute end-0.5 top-0.5 size-1.5 rounded-full bg-primary" />}
      </SharedTooltipTrigger>
      <PopoverPopup width="md" padding="compact" side="top" align="start">
        <div className="flex h-7 items-center justify-between">
          <PopoverTitle>Thread tools</PopoverTitle>
          {count > 0 && (
            <Button type="button" variant="ghost" size="xs" disabled={disabled} onClick={() => void apply({})}>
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
            {section("skills", skills)}
            {section("mcpServers", servers)}
          </div>
        )}
      </PopoverPopup>
    </Popover>
  );
}
