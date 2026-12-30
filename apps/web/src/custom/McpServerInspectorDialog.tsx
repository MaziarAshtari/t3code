/* oxlint-disable t3code/no-untranslated-copy -- personal fork component intentionally avoids upstream i18n catalog diffs */
import { useAtomValue } from "@effect/atom-react";
import type { AgentToolsMcpServer, McpServerConfig } from "@t3tools/contracts/agentTools";
import { AuthSettingsWriteScope } from "@t3tools/contracts/auth";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";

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
import { serverEnvironment } from "../state/server";
import { useEnvironmentScope } from "../state/session";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  environmentId: EnvironmentId;
  server: AgentToolsMcpServer | null;
  projectId: ProjectId | null;
  onEdit: (name: string, config: McpServerConfig, projectId?: ProjectId) => void;
}

const badge = "rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground";
const code =
  "select-text rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap wrap-anywhere";

export function McpServerInspectorDialog({
  open,
  onOpenChange,
  environmentId,
  server,
  projectId,
  onEdit,
}: Props) {
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const canEdit = useEnvironmentScope(environmentId, AuthSettingsWriteScope);
  if (!server) return null;

  const global = settings?.mcpServers?.[server.name];
  const project = projectId
    ? settings?.projectSettingsOverrides[projectId]?.mcpServers?.[server.name]
    : undefined;
  const transport = project?.transport ?? global?.transport;
  const config = project?.transport
    ? { enabled: project.enabled, transport: project.transport }
    : global;
  const variables = transport?.type === "stdio" ? transport.env : transport?.headers;
  const oauth = transport?.type === "http" ? transport.oauth : undefined;
  const projectOwned = server.definedBy === "project";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-xl">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2 pe-8">
            <DialogTitle>{server.name}</DialogTitle>
            <span className={badge}>{projectOwned ? "Project" : "Settings"}</span>
            {transport && <span className={badge}>{transport.type}</span>}
          </div>
          <DialogDescription>
            {server.enabled ? "Enabled in this thread" : "Disabled in this thread"}
            {" · Default: "}
            {server.settingsEnabled ? "On" : "Off"}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          {!transport ? (
            <div className={code}>{server.summary}</div>
          ) : (
            <div className="space-y-2">
              <h3 className="font-medium">{transport.type === "stdio" ? "Command" : "URL"}</h3>
              <div className={code}>
                {transport.type === "stdio" ? transport.command : transport.url}
              </div>
              {transport.type === "stdio" && transport.args.length > 0 && (
                <>
                  <h3 className="pt-2 font-medium">Arguments</h3>
                  <div className={code}>{transport.args.join("\n")}</div>
                </>
              )}
            </div>
          )}
          {variables && variables.length > 0 && (
            <table className="w-full table-fixed select-text text-start font-mono text-xs wrap-anywhere">
              <caption className="mb-2 text-start font-sans text-sm font-medium">
                {transport?.type === "stdio" ? "Environment variables" : "Headers"}
              </caption>
              <tbody>
                {variables.map((variable) => (
                  <tr className="border-t align-top" key={variable.name}>
                    <th scope="row" className="w-2/5 py-2 pe-3 text-start font-medium">
                      {variable.name}
                    </th>
                    <td className="py-2 whitespace-pre-wrap">
                      {variable.sensitive || variable.valueRedacted
                        ? "•••••••• (secret)"
                        : variable.value}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {oauth && (
            <div className="space-y-2">
              <h3 className="font-medium">OAuth</h3>
              <div className={code}>
                <div>Client ID: {oauth.clientId}</div>
                {oauth.issuer && <div>Issuer: {oauth.issuer}</div>}
                {oauth.clientSecret && <div>Client secret stored</div>}
              </div>
            </div>
          )}
        </DialogPanel>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          {config && canEdit && (!projectOwned || projectId) && (
            <Button
              onClick={() => {
                onOpenChange(false);
                onEdit(server.name, config, projectOwned ? (projectId ?? undefined) : undefined);
              }}
            >
              Edit configuration
            </Button>
          )}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
