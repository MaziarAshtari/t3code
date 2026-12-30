import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it, vi } from "vite-plus/test";

import { makeThreadFixture } from "../test-fixtures";
import { boringSidebarFolders } from "./boringSidebarFolders";

const environmentId = EnvironmentId.make("local");
const group = (projectKey: string) => ({
  projectKey,
  memberProjectRefs: [{ environmentId, projectId: ProjectId.make(projectKey) }],
});
const project = group("project");
const scratch = group("scratch");
const time = (day: number) => new Date(Date.UTC(2026, 8, day)).toISOString();
const thread = (id: string, day: number, pinned = false, folder = project) =>
  makeThreadFixture({
    environmentId,
    projectId: folder.memberProjectRefs[0]!.projectId,
    id: ThreadId.make(id),
    createdAt: time(1),
    latestUserAuthoredMessageAt: time(day),
    pinnedAt: pinned ? time(day) : null,
  });
const options = {
  keepEmpty: () => false,
  collapsed: () => false,
  showAll: new Set<string>(),
  routeKey: null,
  environments: new Map(),
};
const key = (thread: ReturnType<typeof makeThreadFixture>) =>
  scopedThreadKey(scopeThreadRef(environmentId, thread.id));

describe("boring sidebar folders", () => {
  it("keeps pin order per project and sorts all other rows by last send", () => {
    const first = thread("first", 1, true);
    const second = thread("second", 2, true);
    const other = thread("other", 3, true, scratch);
    const sibling = thread("unpinned group member", 4);
    const active = thread("active", 6);
    const working = thread("working", 5);
    const snoozed = { ...thread("snoozed", 8), snoozedUntil: time(30) };
    const settled = { ...thread("settled", 7), settledOverride: "settled" as const };
    const folders = boringSidebarFolders(
      [project, scratch],
      [first, sibling, other, second, active, working, snoozed, settled],
      options,
    );
    expect(folders.map((folder) => folder.all)).toEqual([
      [first, second, snoozed, settled, active, working, sibling],
      [other],
    ]);
  });

  it("collapses pins and ordinary rows except the current route", () => {
    const rows = [thread("pin", 1, true), thread("active", 2)];
    for (const route of [null, ...rows]) {
      const [folder] = boringSidebarFolders([project], rows, {
        ...options,
        collapsed: () => true,
        showAll: new Set([project.projectKey]),
        routeKey: route && key(route),
      });
      expect(folder?.threads).toEqual(route ? [route] : []);
      expect(folder?.hiddenThreads).toEqual(rows.filter((row) => row !== route));
      expect(folder?.canShowLess).toBe(false);
    }
  });

  it.each([2, 8])("previews at least six rows with %i pins and preserves a late route", (count) => {
    const pins = Array.from({ length: count }, (_, i) => thread("p" + i, i + 1, true));
    const rows = [...pins, ...Array.from({ length: 7 }, (_, i) => thread("a" + i, 10 - i))];
    const route = rows.at(-1)!;
    const limit = Math.max(6, count);
    const preview = { ...options, routeKey: key(route) };
    const [folder] = boringSidebarFolders([project], rows, preview);
    expect(folder?.threads).toEqual([...rows.slice(0, limit), route]);
    expect(folder?.hiddenThreads).toEqual(rows.slice(limit, -1));
    expect(folder?.canShowLess).toBe(false);
    const [full] = boringSidebarFolders([project], rows, {
      ...preview,
      showAll: new Set([project.projectKey]),
    });
    expect(full?.threads).toEqual(rows);
    expect(full?.hiddenThreads).toEqual([]);
    expect(full?.canShowLess).toBe(true);
  });

  it("keeps scratch rows and only requested empty folders", () => {
    const pin = thread("pin", 1, true, scratch);
    const folders = boringSidebarFolders([project, scratch, group("empty")], [pin], {
      ...options,
      keepEmpty: (group) => group === project,
    });
    expect(folders.map((folder) => folder.threads)).toEqual([[], [pin]]);
  });

  it("counts only missing older rows and grows one page on demand", () => {
    const old = makeThreadFixture({
      environmentId,
      projectId: ProjectId.make("project"),
      settledOverride: "settled",
      settledAt: time(1),
    });
    const counts = new Map([
      [old.projectId, 3],
      [ProjectId.make("scratch"), 5],
    ]);
    const environments = new Map([
      [
        environmentId,
        {
          older: { before: time(2), beforeMs: Date.parse(time(2)), counts },
          pages: { status: "ready" as const, reads: [], frontier: { settledAt: time(2) } },
        },
      ],
    ]);
    const folders = boringSidebarFolders([project, scratch], [old], { ...options, environments });
    expect(folders.map((folder) => folder.remaining)).toEqual([2, 5]);
    const grow = vi.fn();
    folders[1]!.reveal({ pages: new Map([[environmentId, 1]]), grow, retry: vi.fn() }, vi.fn());
    expect(grow).toHaveBeenCalledExactlyOnceWith(new Map([[environmentId, 2]]));
  });
});
