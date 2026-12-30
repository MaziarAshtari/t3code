import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { sortWorkingThreadsBySend } from "@t3tools/client-runtime/state/thread-inbox";
import {
  PROJECT_FOLDER_PREVIEW_COUNT,
  resolveOlderSettledScopes,
} from "@t3tools/client-runtime/state/thread-list";
import {
  unloadedOlderSettledCount,
  type OlderSettledShelfEnvironment,
} from "@t3tools/client-runtime/state/threads";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";

import { groupSidebarThreadsByProject } from "../components/Sidebar.logic";
import type { SidebarProjectSnapshot } from "../sidebarProjectGrouping";
import type { useOlderSettledShelf } from "../state/olderSettledShelf";

type FolderGroup = Pick<SidebarProjectSnapshot, "projectKey" | "memberProjectRefs">;

export function boringSidebarFolders<Group extends FolderGroup>(
  groups: readonly Group[],
  // The partition's searchable list starts with pinned rows in pin order.
  threads: readonly EnvironmentThreadShell[],
  options: {
    keepEmpty: (group: Group) => boolean;
    collapsed: (group: Group) => boolean;
    showAll: ReadonlySet<string>;
    routeKey: string | null;
    environments: ReadonlyMap<EnvironmentId, OlderSettledShelfEnvironment>;
  },
) {
  const { environments, routeKey } = options;
  return groupSidebarThreadsByProject(groups, threads, () => true).flatMap(({ group, threads }) => {
    const scopes = resolveOlderSettledScopes({
      environmentIds: [...new Set(group.memberProjectRefs.map((ref) => ref.environmentId))],
      projectRefs: group.memberProjectRefs,
    });
    const pending = new Map<EnvironmentId, number>();
    for (const scope of scopes) {
      const environment = environments.get(scope.environmentId);
      if (!environment?.pages.frontier) continue;
      const count = unloadedOlderSettledCount({
        olderSettled: () => environment.older,
        scopes: [scope],
        threads,
      });
      if (count > 0) pending.set(scope.environmentId, count);
    }
    if (!threads.length && !pending.size && !options.keepEmpty(group)) return [];

    // A pinned group can bring unpinned siblings into the pinned partition.
    const pinned = threads.filter((thread) => thread.pinnedAt != null);
    const all = [...pinned, ...sortWorkingThreadsBySend(threads.filter((t) => t.pinnedAt == null))];
    const collapsed = options.collapsed(group);
    const limit = collapsed ? 0 : Math.max(PROJECT_FOLDER_PREVIEW_COUNT, pinned.length);
    const showAll = !collapsed && options.showAll.has(group.projectKey);
    const tail = all.slice(limit);
    const route = tail.find(
      (t) => scopedThreadKey(scopeThreadRef(t.environmentId, t.id)) === routeKey,
    );
    const hidden = tail.filter((thread) => thread !== route);
    const hiddenThreads = showAll ? [] : hidden;
    const remaining = [...pending.values()].reduce(
      (sum, count) => sum + count,
      hiddenThreads.length,
    );
    const pages = [...pending.keys()].map((id) => environments.get(id)?.pages);
    return [
      {
        group,
        collapsed,
        all,
        threads: showAll ? all : [...all.slice(0, limit), ...(route ? [route] : [])],
        hiddenThreads,
        remaining,
        loading: pages.some((page) => page?.status === "pending"),
        failed: pages.some((page) => page?.status === "failed"),
        canShowLess: showAll && hidden.length > 0,
        reveal(
          shelf: Pick<ReturnType<typeof useOlderSettledShelf>, "pages" | "grow" | "retry">,
          toggle: (key: string) => void,
        ) {
          if (!showAll || remaining === 0) toggle(group.projectKey);
          if (!pending.size) return;
          // The server cursor is shared across projects. Advance at most once per click per environment.
          const next = new Map(shelf.pages);
          for (const id of pending.keys()) {
            if (environments.get(id)?.pages.status === "failed") {
              shelf.retry();
              return;
            }
            next.set(id, (next.get(id) ?? 0) + 1);
          }
          shelf.grow(next);
        },
      },
    ];
  });
}
