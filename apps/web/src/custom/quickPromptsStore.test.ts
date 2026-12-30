import { describe, expect, it } from "vite-plus/test";

import { createQuickPromptsStore, filterQuickPrompts } from "./quickPromptsStore";

describe("quick prompts", () => {
  it("caches snapshots, notifies subscribers and preserves content whitespace", () => {
    const store = createQuickPromptsStore();
    const initial = store.getSnapshot();
    let changes = 0;
    const unsubscribe = store.subscribe(() => changes++);
    store.add(" ", "ignored");
    store.add("ignored", "  ");
    expect(store.getSnapshot()).toBe(initial);
    store.add(" Review ", "  سلام\nworld  ");
    const saved = store.getSnapshot();
    expect(store.getSnapshot()).toBe(saved);
    expect(saved[0]?.title).toBe("Review");
    expect(saved[0]?.content).toBe("  سلام\nworld  ");
    const id = saved[0]!.id;
    store.update(id, " Edit ", "new");
    expect(store.getSnapshot()[0]?.title).toBe("Edit");
    expect(store.getSnapshot()[0]?.content).toBe("new");
    expect(saved[0]?.title).toBe("Review");
    unsubscribe();
    store.remove(id);
    expect(store.getSnapshot()).toEqual([]);
    expect(changes).toBe(2);
  });

  it("recovers from malformed storage and persists edits across instances", () => {
    const key = "t3code:custom:quick-prompts:v1";
    const data = new Map([[key, "{"]]);
    const storage = {
      getItem: (name: string) => data.get(name) ?? null,
      setItem: (name: string, value: string) => data.set(name, value),
    };
    const store = createQuickPromptsStore(storage);
    expect(store.getSnapshot()).toEqual([]);
    data.set(key, '[null,{"title":2}]');
    store.reload();
    expect(store.getSnapshot()).toEqual([]);
    store.add("Test", "Content");
    const other = createQuickPromptsStore(storage);
    expect(other.getSnapshot()).toEqual(store.getSnapshot());
    other.remove(other.getSnapshot()[0]!.id);
    expect(data.get(key)).toBe("[]");
    store.reload();
    expect(store.getSnapshot()).toEqual([]);
  });

  it("works in memory if reads and writes throw", () => {
    const blocked = () => { throw new Error("blocked"); };
    const store = createQuickPromptsStore({ getItem: blocked, setItem: blocked });
    store.add("Test", "Text");
    expect(store.getSnapshot().length).toBe(1);
  });

  it("matches title or content regardless of case", () => {
    const store = createQuickPromptsStore();
    store.add("Review", "Check DIFF");
    store.add("Other", "Text");
    const prompts = store.getSnapshot();
    expect(filterQuickPrompts(prompts, " REVIEW ")).toEqual([prompts[1]]);
    expect(filterQuickPrompts(prompts, "diff")).toEqual([prompts[1]]);
    expect(filterQuickPrompts(prompts, "")).toBe(prompts);
  });
});
