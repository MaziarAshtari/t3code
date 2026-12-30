import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { symlinksSupported } from "@t3tools/shared/testing/symlinks";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import { ServerConfig } from "../config.ts";
import {
  findProviderSkill,
  isBuiltInSkill,
  isSkillUriPath,
  readKnownSkillFile,
  writeKnownSkillFile,
} from "./customSkillFile.ts";

const instanceId = ProviderInstanceId.make("codex");
const input = { providerInstanceId: instanceId, skillName: "review" };
const skill = (path: string) => ({
  name: "Review",
  path,
  enabled: true,
  description: "Review changes",
});
const providers = (path: string) => [{ instanceId, skills: [skill(path)] }];
const registry = {
  refreshInstance: () => Effect.succeed([]),
  refreshWorkspaceSnapshot: () => Effect.succeed([]),
};

describe("skill discovery", () => {
  it("distinguishes provider URIs, local files and built-ins", () => {
    expect(isSkillUriPath("acp://review")).toBe(true);
    expect(isSkillUriPath("skill://review")).toBe(true);
    expect(isSkillUriPath("C:\\skills\\review")).toBe(false);
    expect(isBuiltInSkill({ path: "C:\\builtin\\skills\\review" })).toBe(true);
    expect(isBuiltInSkill({ path: "/skills/.system/review" })).toBe(true);
    expect(isBuiltInSkill({ path: "/review", scope: "app" })).toBe(true);
    expect(isBuiltInSkill({ path: "/review", scope: "system" })).toBe(true);
    expect(isBuiltInSkill({ path: "/review", scope: "user" })).toBe(false);
  });

  it("matches within one provider, preferring workspace skills and falling back by name", () => {
    const list = [
      {
        instanceId,
        skills: [skill("/global"), { ...skill("/plan"), name: "plan" }],
        workspaceSnapshots: [{ cwd: "/repo", skills: [skill("/project")] }],
      },
    ];
    expect(findProviderSkill(list, instanceId, "REVIEW", "/repo")?.path).toBe("/project");
    expect(findProviderSkill(list, instanceId, "review", "/elsewhere")?.path).toBe("/global");
    expect(findProviderSkill(list, instanceId, "Plan", "/repo")?.path).toBe("/plan");
    expect(findProviderSkill(list, "other", "review", "/repo")).toBeUndefined();
  });
});

const layer = ServerConfig.layerTest(process.cwd(), { prefix: "t3-skill-test-" }).pipe(
  Layer.provideMerge(NodeServices.layer),
);
const fixture = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const cwd = yield* fs.makeTempDirectoryScoped();
  const file = path.join(cwd, "SKILL.md");
  yield* fs.writeFileString(file, "# Original");
  const registered = providers(file);
  return { fs, path, cwd, file, registered };
});

it.layer(layer, { excludeTestServices: true })("skill files", (it) => {
  it.effect("reads and writes a registered file, then refreshes both snapshots", () =>
    Effect.gen(function* () {
      const { fs, file, cwd, registered } = yield* fixture;
      const result = yield* readKnownSkillFile(input, registered);
      expect(result).toMatchObject({ contents: "# Original", editable: true, exists: true });
      const refreshes: string[] = [];
      const saved = yield* writeKnownSkillFile(
        { ...input, path: result.path, contents: "café" },
        registered,
        {
          refreshInstance: (id) =>
            Effect.sync(() => {
              refreshes.push(id);
              return [];
            }),
          refreshWorkspaceSnapshot: (request) =>
            Effect.sync(() => {
              refreshes.push(request.scanCwd ?? "");
              return [];
            }),
        },
        cwd,
        "/scan",
      );
      expect(saved).toEqual({ path: yield* fs.realPath(file), byteLength: 5 });
      expect(yield* fs.readFileString(file)).toBe("café");
      expect(refreshes).toEqual([instanceId, "/scan"]);
    }),
  );

  it.effect("keeps virtual and missing files read-only", () =>
    Effect.gen(function* () {
      const { file } = yield* fixture;
      for (const path of ["acp://review", file + ".missing"]) {
        const result = yield* readKnownSkillFile(input, providers(path));
        expect(result).toMatchObject({
          path,
          description: "Review changes",
          editable: false,
          exists: false,
          contents: null,
        });
        const error = yield* Effect.flip(
          writeKnownSkillFile({ ...input, path, contents: "x" }, providers(path), registry),
        );
        expect(error._tag).toBe("SkillFileError");
      }
    }),
  );

  it.effect("rejects unregistered names, mismatched files and symlink escapes", () =>
    Effect.gen(function* () {
      const { fs, file, registered } = yield* fixture;
      const other = file + ".other";
      yield* fs.writeFileString(other, "private");
      const write = { ...input, path: other, contents: "overwritten" };
      expect((yield* Effect.flip(writeKnownSkillFile(write, [], registry)))._tag).toBe(
        "SkillFileError",
      );
      expect((yield* Effect.flip(writeKnownSkillFile(write, registered, registry)))._tag).toBe(
        "SkillFileError",
      );
      if (symlinksSupported) {
        const link = file + ".link";
        yield* fs.symlink(file, link);
        const linked = providers(link);
        const original = yield* readKnownSkillFile(input, linked);
        yield* fs.remove(link);
        yield* fs.symlink(other, link);
        const changed = yield* Effect.flip(
          writeKnownSkillFile({ ...write, path: original.path }, linked, registry),
        );
        expect(changed._tag).toBe("SkillFileError");
        const error = yield* Effect.flip(
          writeKnownSkillFile({ ...write, path: link }, registered, registry),
        );
        expect(error._tag).toBe("SkillFileError");
      }
      expect(yield* fs.readFileString(other)).toBe("private");
      expect(yield* fs.readFileString(file)).toBe("# Original");
    }),
  );

  it.effect("blocks even registered files in server secrets", () =>
    Effect.gen(function* () {
      const { fs, path } = yield* fixture;
      const { secretsDir } = yield* ServerConfig;
      yield* fs.makeDirectory(secretsDir, { recursive: true });
      const file = path.join(secretsDir, "SKILL.md");
      yield* fs.writeFileString(file, "private");
      expect((yield* Effect.flip(readKnownSkillFile(input, providers(file))))._tag).toBe(
        "SkillFileError",
      );
      const write = { ...input, path: file, contents: "x" };
      expect((yield* Effect.flip(writeKnownSkillFile(write, providers(file), registry)))._tag).toBe(
        "SkillFileError",
      );
      expect(yield* fs.readFileString(file)).toBe("private");
    }),
  );

  it.effect("rejects NUL and oversized UTF-8 writes and caps previews", () =>
    Effect.gen(function* () {
      const { file, fs, registered } = yield* fixture;
      const large = "é".repeat(256 * 1024 + 1);
      for (const contents of ["x\0y", large]) {
        const write = { ...input, path: file, contents };
        expect((yield* Effect.flip(writeKnownSkillFile(write, registered, registry)))._tag).toBe(
          "SkillFileError",
        );
      }
      expect(yield* fs.readFileString(file)).toBe("# Original");
      yield* fs.writeFileString(file, large);
      const preview = yield* readKnownSkillFile(input, registered);
      expect(preview.truncated).toBe(true);
      expect(preview.editable).toBe(false);
      expect(preview.contents?.length).toBe(256 * 1024);
    }),
  );
});
