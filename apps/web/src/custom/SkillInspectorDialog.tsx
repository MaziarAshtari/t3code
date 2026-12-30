/* oxlint-disable t3code/no-untranslated-copy -- personal fork component intentionally avoids upstream i18n catalog diffs */
import { useAtomValue } from "@effect/atom-react";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { AuthFilesystemWriteScope, AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { maskMarkdownFrontmatter } from "@t3tools/shared/markdownFrontmatter";
import { useState } from "react";

import ChatMarkdown from "../components/ChatMarkdown";
import { Button } from "../components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../components/ui/dialog";
import { Textarea } from "../components/ui/textarea";
import { toastManager } from "../components/ui/toast";
import { usePreferredEditor } from "../editorPreferences";
import { useCopyToClipboard } from "../hooks/useCopyToClipboard";
import { cn } from "../lib/utils";
import { useRightPanelStore } from "../rightPanelStore";
import { useEnvironmentQuery } from "../state/query";
import { serverEnvironment } from "../state/server";
import { useEnvironmentScope } from "../state/session";
import { shellEnvironment } from "../state/shell";
import { useAtomCommand } from "../state/use-atom-command";
import { describeSkillSource, isVirtualSkillPath } from "./skillSourceMeta";

const builtInWarning =
  // oxlint-disable-next-line t3code/no-em-dash-copy -- preserve the requested built-in warning
  "Built-in provider skill — changes may be overwritten when the provider updates.";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  environmentId: EnvironmentId;
  skillName: string | null;
  fallbackDescription?: string | undefined;
  providerInstanceId: ProviderInstanceId;
  threadId?: ThreadId | undefined;
  projectId: ProjectId | null;
  threadRef?: ScopedThreadRef | undefined;
  cwd?: string | undefined;
  onSaved: () => void;
}

export function SkillInspectorDialog({
  open,
  onOpenChange,
  environmentId,
  skillName,
  fallbackDescription,
  providerInstanceId,
  threadId,
  projectId,
  threadRef,
  cwd,
  onSaved,
}: Props) {
  const context = { providerInstanceId, threadId, projectId: projectId ?? undefined };
  const query = useEnvironmentQuery(
    open && skillName !== null
      ? serverEnvironment.readSkillFile({ environmentId, input: { ...context, skillName } })
      : null,
  );
  const data = query.data;
  const source = data && describeSkillSource(data.path, data.scope, data.builtIn);
  const description = data?.description ?? fallbackDescription;
  const virtual = data && isVirtualSkillPath(data.path);
  const [draft, setDraft] = useState<{
    path: string;
    original: string;
    contents: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const dirty = draft !== null && draft.contents !== draft.original;
  const canWrite = useEnvironmentScope(environmentId, AuthFilesystemWriteScope);
  const canOpen = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const write = useAtomCommand(serverEnvironment.writeSkillFile, { reportFailure: false });
  const openInEditor = useAtomCommand(shellEnvironment.openInEditor);
  const editors = useAtomValue(
    serverEnvironment.configValueAtom(environmentId),
    (config) => config?.availableEditors,
  );
  const [preferredEditor] = usePreferredEditor(editors ?? []);
  const { copyToClipboard, isCopied } = useCopyToClipboard();

  async function save() {
    if (!data?.editable || !skillName || !canWrite || saving || !dirty || draft === null) return;
    setSaving(true);
    try {
      const result = await write({
        environmentId,
        input: { ...context, skillName, path: draft.path, contents: draft.contents },
      });
      if (result._tag === "Failure") throw squashAtomCommandFailure(result);
      toastManager.add({ type: "success", title: "Skill saved" });
      setDraft(null);
      query.refresh();
      onSaved();
    } catch (error) {
      toastManager.add({
        type: "error",
        title: "Could not save skill",
        description: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!saving && !dirty) onOpenChange(next);
      }}
    >
      <DialogPopup
        className="max-w-3xl"
        showCloseButton={draft === null}
        onKeyDown={(event) => {
          if (
            draft !== null &&
            (event.metaKey || event.ctrlKey) &&
            event.key.toLowerCase() === "s"
          ) {
            event.preventDefault();
            event.stopPropagation();
            void save();
          }
        }}
      >
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2 pe-8">
            <DialogTitle>{data?.name ?? skillName}</DialogTitle>
            {source && (
              <span className={cn("rounded-full px-2 py-0.5 text-xs", source.tone)}>
                {source.label}
              </span>
            )}
          </div>
        </DialogHeader>
        <DialogPanel>
          {description && (
            <DialogDescription dir="auto">
              <span className="whitespace-pre-wrap wrap-anywhere">{description}</span>
            </DialogDescription>
          )}
          {data && !virtual && (
            <div className="space-y-1">
              <code className="block select-text text-xs wrap-anywhere text-muted-foreground">
                {data.path}
              </code>
              <div className="flex flex-wrap gap-1">
                <Button size="xs" variant="ghost" onClick={() => copyToClipboard(data.path)}>
                  {isCopied ? "Copied" : "Copy path"}
                </Button>
                {data.exists && threadRef && draft === null && (
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => {
                      useRightPanelStore.getState().openFile(threadRef, data.path);
                      onOpenChange(false);
                    }}
                  >
                    Open in panel
                  </Button>
                )}
                {data.exists && canOpen && preferredEditor && draft === null && (
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() =>
                      void openInEditor({
                        environmentId,
                        input: { cwd: data.path, editor: preferredEditor },
                      })
                    }
                  >
                    Open in editor
                  </Button>
                )}
              </div>
            </div>
          )}
          {query.error && (
            <p role="alert" className="text-destructive">
              {query.error}
            </p>
          )}
          {!data && !query.error && <p className="text-muted-foreground">Loading skill…</p>}
          {data && !data.exists && (
            <p className="rounded-lg bg-muted p-3 text-muted-foreground">
              {virtual
                ? "This skill is provided in memory by the provider and does not have a local SKILL.md file."
                : "The registered skill file is missing on disk."}
            </p>
          )}
          {data?.truncated && <p role="status">Showing the first 512 KiB. Editing is disabled.</p>}
          {draft !== null ? (
            <>
              {data?.builtIn && (
                <p className="rounded-lg bg-warning/15 p-3 text-warning-foreground">
                  {builtInWarning}
                </p>
              )}
              <div className="[&_textarea]:max-h-[55vh] [&_textarea]:font-mono [&_textarea]:text-xs">
                <Textarea
                  aria-label="SKILL.md"
                  dir="auto"
                  rows={16}
                  value={draft.contents}
                  disabled={saving}
                  onChange={(event) => setDraft({ ...draft, contents: event.target.value })}
                />
              </div>
            </>
          ) : (
            data?.exists && (
              <div className="select-text border-t pt-4 wrap-anywhere">
                <ChatMarkdown
                  text={
                    maskMarkdownFrontmatter(data.contents ?? "").trim() || (data.contents ?? "")
                  }
                  cwd={cwd}
                  threadRef={threadRef}
                  projectId={projectId ?? undefined}
                  environmentId={environmentId}
                />
              </div>
            )
          )}
        </DialogPanel>
        <DialogFooter className="sm:items-center">
          {draft !== null ? (
            <>
              {dirty && (
                <span className="me-auto text-xs text-muted-foreground">Unsaved changes</span>
              )}
              <Button variant="outline" disabled={saving} onClick={() => setDraft(null)}>
                Cancel
              </Button>
              <Button disabled={saving || !dirty || !canWrite} onClick={() => void save()}>
                {saving ? "Saving…" : "Save"}
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Close
              </Button>
              {canWrite && data?.editable && !query.error && (
                <Button
                  disabled={query.isPending}
                  onClick={() => {
                    const contents = data.contents ?? "";
                    setDraft({ path: data.path, original: contents, contents });
                  }}
                >
                  Edit
                </Button>
              )}
            </>
          )}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
