export interface QuickPrompt {
  readonly id: string;
  readonly title: string;
  readonly content: string;
  readonly updatedAt: number;
}

const key = "t3code:custom:quick-prompts:v1";

export function filterQuickPrompts(prompts: readonly QuickPrompt[], query: string) {
  const term = query.trim().toLowerCase();
  return term
    ? prompts.filter(({ title, content }) =>
        title.toLowerCase().includes(term) || content.toLowerCase().includes(term),
      )
    : prompts;
}

function read(storage: Pick<Storage, "getItem"> | undefined): readonly QuickPrompt[] {
  try {
    const value: unknown = JSON.parse(storage?.getItem(key) ?? "[]");
    if (!Array.isArray(value)) return [];
    return value.filter((item: Partial<QuickPrompt> | null): item is QuickPrompt =>
      typeof item?.id === "string" && !!item.id &&
      typeof item.title === "string" && !!item.title.trim() &&
      typeof item.content === "string" && !!item.content.trim() &&
      Number.isFinite(item.updatedAt),
    );
  } catch {
    return [];
  }
}

export function createQuickPromptsStore(storage?: Pick<Storage, "getItem" | "setItem">) {
  let prompts = read(storage);
  const listeners = new Set<() => void>();

  function publish(next: readonly QuickPrompt[]) {
    prompts = next;
    for (const listener of listeners) listener();
  }

  function save(next: readonly QuickPrompt[]) {
    try {
      storage?.setItem(key, JSON.stringify(next));
    } catch {
      // Keep edits usable in memory when storage is blocked or full.
    }
    publish(next);
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => prompts,
    reload: () => publish(read(storage)),
    add(title: string, content: string) {
      if (!title.trim() || !content.trim()) return;
      const updatedAt = Date.now();
      const id = globalThis.crypto?.randomUUID?.() ?? `${updatedAt}-${Math.random()}`;
      save([{ id, title: title.trim(), content, updatedAt }, ...prompts]);
    },
    update(id: string, title: string, content: string) {
      if (!title.trim() || !content.trim()) return;
      save(prompts.map((prompt) =>
        prompt.id === id ? { id, title: title.trim(), content, updatedAt: Date.now() } : prompt,
      ));
    },
    remove(id: string) {
      save(prompts.filter((prompt) => prompt.id !== id));
    },
  };
}

function browserStorage() {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

export const quickPromptsStore = createQuickPromptsStore(browserStorage());

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === key || event.key === null) quickPromptsStore.reload();
  });
}
