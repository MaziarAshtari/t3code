/* oxlint-disable t3code/no-untranslated-copy -- personal fork component intentionally avoids upstream i18n catalog diffs */
import { PencilIcon, PlusIcon, Trash2Icon, ZapIcon } from "lucide-react";
import { useRef, useState, useSyncExternalStore } from "react";

import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "../components/ui/popover";
import { SharedTooltipTrigger } from "../components/ui/shared-tooltip";
import { Textarea } from "../components/ui/textarea";
import { filterQuickPrompts, quickPromptsStore } from "./quickPromptsStore";

type SelectionRange = { start: number; end: number };
type Draft = { id?: string; title: string; content: string };

export function ComposerQuickPromptsPopover({
  onCaptureSelection,
  onInsertAtSelection,
}: {
  onCaptureSelection: () => SelectionRange | null;
  onInsertAtSelection: (text: string, selection: SelectionRange | null) => void;
}) {
  const savedSelectionRef = useRef<SelectionRange | null>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const prompts = useSyncExternalStore(quickPromptsStore.subscribe, quickPromptsStore.getSnapshot);
  const searchable = prompts.length > 4;
  const visible = open && !draft ? filterQuickPrompts(prompts, searchable ? search : "") : [];
  const valid = !!draft?.title.trim() && !!draft.content.trim();

  function changeOpen(next: boolean) {
    if (next && !open) {
      savedSelectionRef.current ??= onCaptureSelection();
    } else if (!next) {
      savedSelectionRef.current = null;
      setSearch("");
      setDraft(null);
    }
    setOpen(next);
  }

  function save() {
    if (!draft || !valid) return;
    if (draft.id) quickPromptsStore.update(draft.id, draft.title, draft.content);
    else quickPromptsStore.add(draft.title, draft.content);
    setSearch("");
    setDraft(null);
  }

  return (
    <Popover open={open} onOpenChange={changeOpen}>
      <SharedTooltipTrigger
        label="Quick prompts"
        disabled={open}
        render={
          <PopoverTrigger
            onPointerDown={() => {
              if (!open) savedSelectionRef.current = onCaptureSelection();
            }}
            render={<Button type="button" variant="ghost" size="icon-sm" aria-label="Quick prompts" />}
          />
        }
      >
        <ZapIcon />
      </SharedTooltipTrigger>
      <PopoverPopup width="md" padding="compact" side="top" align="start" finalFocus={false}>
        <div className="flex h-7 items-center justify-between">
          <PopoverTitle>
            {draft ? (draft.id ? "Edit quick prompt" : "Add quick prompt") : "Quick prompts"}
          </PopoverTitle>
          {!draft && (
            <Button type="button" variant="ghost" size="xs"
              onClick={() => setDraft({ title: "", content: "" })}>
              <PlusIcon /> Add
            </Button>
          )}
        </div>
        {draft ? (
          <div className="mt-2 grid gap-2">
            <Input
              dir="auto"
              aria-label="Title"
              placeholder="Title (e.g. Code review)"
              required
              value={draft.title}
              onChange={(event) => setDraft({ ...draft, title: event.target.value })}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.preventDefault();
              }}
            />
            <Textarea
              dir="auto"
              rows={5}
              className="max-h-[40vh] overflow-y-auto"
              aria-label="Prompt text"
              placeholder="Prompt text to insert at cursor..."
              required
              value={draft.content}
              onChange={(event) => setDraft({ ...draft, content: event.target.value })}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  event.stopPropagation();
                  save();
                }
              }}
            />
            <div className="flex justify-end gap-1">
              <Button type="button" size="xs" variant="ghost" onClick={() => setDraft(null)}>
                Cancel
              </Button>
              <Button type="button" size="xs" disabled={!valid} onClick={save}>Save</Button>
            </div>
          </div>
        ) : (
          <>
            {searchable && (
              <Input
                type="search"
                size="compact"
                placeholder="Search quick prompts"
                aria-label="Search quick prompts"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.preventDefault();
                }}
              />
            )}
            <div className="mt-1 max-h-[min(50vh,24rem)] overflow-y-auto overscroll-contain">
              {!visible.length && (
                <p className="py-3 text-xs text-muted-foreground">
                  {prompts.length ? "No matches" : "Save reusable prompts to insert at your cursor."}
                </p>
              )}
              {visible.map((prompt) => (
                <div key={prompt.id} className="flex items-center gap-0.5">
                  <button
                    type="button"
                    className="min-w-0 flex-1 rounded-md px-1.5 py-2 text-start text-sm hover:bg-accent"
                    onClick={() => {
                      onInsertAtSelection(prompt.content, savedSelectionRef.current);
                      changeOpen(false);
                    }}
                  >
                    <span dir="auto" className="block truncate">{prompt.title}</span>
                    <span dir="auto" className="block truncate text-xs text-muted-foreground">
                      {prompt.content}
                    </span>
                  </button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Edit ${prompt.title}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      setDraft(prompt);
                    }}
                  >
                    <PencilIcon />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Delete ${prompt.title}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      quickPromptsStore.remove(prompt.id);
                    }}
                  >
                    <Trash2Icon />
                  </Button>
                </div>
              ))}
            </div>
          </>
        )}
      </PopoverPopup>
    </Popover>
  );
}
