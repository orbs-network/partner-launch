import { Code2, Rocket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { API_GUIDE_URL, SPOT_DOCS_URL } from "@/config/links";
import { PromptDocsLink } from "../onboarding/components/integration/PromptDocsLink";
import { IntegrationPrompt } from "../onboarding/components/integration/IntegrationPrompt";
import { SpotIntegrationPrompt } from "../onboarding/spot/SpotIntegrationPrompt";
import { SyncDexPrompt } from "./SyncDexPrompt";
import { WorkspaceEditDialog } from "./WorkspaceEditDialog";
import type { PendingRequest } from "./request-record";

type ActionProps = { request: PendingRequest; disabled: boolean };

const primaryClass = "h-11 rounded-xl px-4 text-sm has-[>svg]:px-4 max-sm:flex-1";
const secondaryClass = "min-h-11 min-w-0 justify-start rounded-xl bg-transparent px-3 text-xs whitespace-normal text-(--secondary-text) hover:bg-(--control-hover) sm:text-sm has-[>svg]:px-3";

/** Lead with the path the partner chose: API/existing integrations put the integration prompt first. */
function integrating(request: PendingRequest) {
  return request.integrationMode === (request.kind === "spot" ? "existing" : "api");
}

function BuildPrompt({ request, disabled, primary }: ActionProps & { primary: boolean }) {
  const trigger = primary
    ? <Button type="button" size="sm" disabled={disabled} className={primaryClass}><Rocket size={16} aria-hidden="true" />Build your DEX</Button>
    : <Button type="button" variant="ghost" size="sm" disabled={disabled} className={secondaryClass}><Rocket size={16} className="text-(--link)" aria-hidden="true" />Build a new DEX</Button>;
  return request.kind === "perps"
    ? <IntegrationPrompt launchPath="creator" draft={{ affiliateId: request.affiliateId, partnerName: request.partnerId, displayName: request.appName, chainIds: request.chainIds, launchPath: "creator" }} trigger={trigger} />
    : <SpotIntegrationPrompt setup={{ ...request, integrationMode: "ui" }} trigger={trigger} />;
}

function ApiPrompt({ request, disabled, primary }: ActionProps & { primary: boolean }) {
  const trigger = primary
    ? <Button type="button" size="sm" disabled={disabled} className={primaryClass}><Code2 size={16} aria-hidden="true" />{request.kind === "spot" ? "Integrate Spot" : "API integration"}</Button>
    : <Button type="button" variant="ghost" size="sm" disabled={disabled} className={secondaryClass}><Code2 size={16} className="text-(--link)" aria-hidden="true" />API integration</Button>;
  return request.kind === "perps"
    ? <IntegrationPrompt guided launchPath="api" draft={{ affiliateId: request.affiliateId, partnerName: request.partnerId, displayName: request.appName, chainIds: request.chainIds, launchPath: "api" }} trigger={trigger}><PromptDocsLink href={API_GUIDE_URL}>API integration docs</PromptDocsLink></IntegrationPrompt>
    : <SpotIntegrationPrompt guided setup={{ ...request, integrationMode: "existing" }} trigger={trigger}><PromptDocsLink href={SPOT_DOCS_URL}>Spot integration docs</PromptDocsLink></SpotIntegrationPrompt>;
}

/** Page-header actions: Edit plus the primary integration path. */
export function SetupPrimaryActions({ request, disabled, onBusyChange }: ActionProps & { onBusyChange: (busy: boolean) => void }) {
  return <div className="flex shrink-0 items-center gap-2 max-sm:w-full" role="group" aria-label="Workspace actions">
    <WorkspaceEditDialog key={request.id} request={request} disabled={disabled} onBusyChange={onBusyChange} />
    {integrating(request) ? <ApiPrompt request={request} disabled={disabled} primary /> : <BuildPrompt request={request} disabled={disabled} primary />}
  </div>;
}

/** Secondary integration tools shown under the setup details. Syncing pulls template updates, so it is offered only for a template-built DEX. */
export function SetupMoreActions({ request, disabled }: ActionProps) {
  return integrating(request)
    ? <BuildPrompt request={request} disabled={disabled} primary={false} />
    : <><ApiPrompt request={request} disabled={disabled} primary={false} /><SyncDexPrompt request={request} disabled={disabled} /></>;
}
