import {
  SkillFileError,
  type SkillFileReadInput,
  type SkillFileReadResult,
  type SkillFileWriteInput,
} from "@t3tools/contracts/agentTools";
import type { ServerProvider, ServerProviderSkill } from "@t3tools/contracts/server";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import { makeIsServerInternalPath } from "../auth/serverInternalPaths.ts";
import type { ServerConfig } from "../config.ts";
import { ThreadManagementService } from "../orchestration-v2/ThreadManagementService.ts";
import { ProjectService } from "../project/ProjectService.ts";
import { ProviderRegistry } from "../provider/ProviderRegistry.ts";

const limit = 512 * 1024;

export function isSkillUriPath(skillPath: string): boolean {
  return /^[a-z][a-z\d+.-]*:\/\//i.test(skillPath);
}

export function isBuiltInSkill(skill: { path: string; scope?: string | undefined }): boolean {
  const path = skill.path.replaceAll("\\", "/").toLowerCase();
  return (
    skill.scope === "system" ||
    skill.scope === "app" ||
    path.includes("/builtin/skills/") ||
    path.includes("/skills/.system/")
  );
}

type SkillProvider = Pick<ServerProvider, "instanceId" | "skills"> & {
  readonly workspaceSnapshots?: readonly {
    readonly cwd: string;
    readonly skills: readonly ServerProviderSkill[];
  }[];
};

export function findProviderSkill(
  providers: readonly SkillProvider[],
  providerInstanceId: string,
  skillName: string,
  cwd?: string,
) {
  const provider = providers.find((item) => item.instanceId === providerInstanceId);
  const workspace = provider?.workspaceSnapshots?.find((item) => item.cwd === cwd);
  const name = skillName.toLowerCase();
  const matches = (skill: ServerProviderSkill) => skill.name.toLowerCase() === name;
  return workspace?.skills.find(matches) ?? provider?.skills.find(matches);
}

const failure = (message: string) => new SkillFileError({ message });
const isSkillFileError = Schema.is(SkillFileError);
const fileError = (cause: unknown) =>
  isSkillFileError(cause)
    ? cause
    : new SkillFileError({ message: "Could not access the skill file.", cause });

export const readKnownSkillFile = Effect.fn("SkillFile.read")(
  function* (input: SkillFileReadInput, providers: readonly SkillProvider[], cwd?: string) {
    const skill = findProviderSkill(providers, input.providerInstanceId, input.skillName, cwd);
    if (!skill) return yield* failure("Unknown provider skill.");
    const result: SkillFileReadResult = {
      name: skill.name,
      ...(skill.description === undefined ? {} : { description: skill.description }),
      ...(skill.scope === undefined ? {} : { scope: skill.scope }),
      builtIn: isBuiltInSkill(skill),
      path: skill.path,
      editable: false,
      exists: false,
      contents: null,
      truncated: false,
    };
    if (isSkillUriPath(skill.path)) return result;

    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const target = yield* fs.realPath(skill.path).pipe(
      Effect.catchIf(
        (error) => error.reason._tag === "NotFound",
        () => Effect.succeed(path.resolve(skill.path)),
      ),
    );
    const internal = yield* makeIsServerInternalPath;
    if (yield* internal(target)) return yield* failure("Cannot read server internal files.");
    const stat = yield* fs.stat(target).pipe(
      Effect.catchIf(
        (error) => error.reason._tag === "NotFound",
        () => Effect.succeed(null),
      ),
    );
    if (!stat) return result;
    if (stat.type !== "File") return yield* failure("Expected a regular skill file.");

    const file = yield* fs.open(target, { flag: "r" });
    // A short read need not be EOF. Bound the read even if the file grows after stat.
    const bytes = new Uint8Array(limit + 1);
    let length = 0;
    while (length < bytes.length) {
      const count = yield* file.read(bytes.subarray(length));
      if (count === 0) break;
      length += count;
    }
    const truncated = length > limit || Number(stat.size) > limit;
    const contents = new TextDecoder("utf-8", { ignoreBOM: true }).decode(
      bytes.subarray(0, Math.min(length, limit)),
      { stream: truncated },
    );
    return { ...result, path: target, exists: true, contents, truncated, editable: !truncated };
  },
  Effect.scoped,
  Effect.mapError(fileError),
);

type Registry = Pick<ProviderRegistry["Service"], "refreshInstance" | "refreshWorkspaceSnapshot">;

export const writeKnownSkillFile = Effect.fn("SkillFile.write")(function* (
  input: SkillFileWriteInput,
  providers: readonly SkillProvider[],
  providerRegistry: Registry,
  cwd?: string,
  scanCwd?: string,
) {
  const instanceId = input.providerInstanceId;
  const skill = findProviderSkill(providers, instanceId, input.skillName, cwd);
  if (!skill || isSkillUriPath(skill.path)) return yield* failure("Unknown or virtual skill.");
  const fs = yield* FileSystem.FileSystem;
  const expected = yield* fs.realPath(skill.path);
  const requested = yield* fs.realPath(input.path);
  if (expected !== requested) return yield* failure("Path does not match the registered skill.");
  const internal = yield* makeIsServerInternalPath;
  if (yield* internal(expected)) return yield* failure("Cannot write server internal files.");
  if (input.contents.includes("\0")) return yield* failure("Skill files cannot contain NUL bytes.");
  const byteLength = new TextEncoder().encode(input.contents).byteLength;
  if (byteLength > limit) return yield* failure("Skill files cannot exceed 512 KiB.");
  const stat = yield* fs.stat(expected);
  if (stat.type !== "File") return yield* failure("Expected a regular skill file.");
  yield* fs.writeFileString(expected, input.contents);
  yield* providerRegistry.refreshInstance(instanceId).pipe(Effect.ignoreCause({ log: true }));
  if (cwd !== undefined) {
    yield* providerRegistry
      .refreshWorkspaceSnapshot({ instanceId, cwd, scanCwd: scanCwd ?? cwd, fresh: true })
      .pipe(Effect.ignoreCause({ log: true }));
  }
  return { path: expected, byteLength };
}, Effect.mapError(fileError));

export const makeSkillFileHandlers = Effect.gen(function* () {
  const threads = yield* ThreadManagementService;
  const projects = yield* ProjectService;
  const registry = yield* ProviderRegistry;
  const context = yield* Effect.context<FileSystem.FileSystem | Path.Path | ServerConfig>();
  const resolveCwd = Effect.fn("SkillFile.resolveCwd")(function* (input: SkillFileReadInput) {
    const thread = input.threadId
      ? (yield* threads.getThreadRecords(input.threadId, [])).thread
      : undefined;
    if (thread?.worktreePath) return thread.worktreePath;
    const id = thread?.projectId ?? input.projectId;
    if (!id) return undefined;
    return Option.getOrUndefined(yield* projects.getById(id))?.workspaceRoot;
  }, Effect.mapError(fileError));
  return {
    read: Effect.fnUntraced(function* (input: SkillFileReadInput) {
      const cwd = yield* resolveCwd(input);
      return yield* readKnownSkillFile(input, yield* registry.getProviders, cwd).pipe(
        Effect.provide(context),
      );
    }),
    write: Effect.fnUntraced(function* (input: SkillFileWriteInput) {
      const cwd = yield* resolveCwd(input);
      const scanCwd = cwd ? yield* projects.workspaceScanDirectory(cwd) : undefined;
      return yield* writeKnownSkillFile(
        input,
        yield* registry.getProviders,
        registry,
        cwd,
        scanCwd,
      ).pipe(Effect.provide(context));
    }),
  };
});
