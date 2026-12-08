import type { ReactNode, Ref } from "react";
import { chainById, chainLogo } from "@/config/chains";
import type { PendingRequest } from "./request-record";
import { WorkspaceStatusBadge, type WorkspaceStatus } from "./WorkspaceStatusBadge";

function Dot() {
  return <span className="opacity-60" aria-hidden="true">·</span>;
}

/** Workspace identity and network share a row with the current status. */
export function SetupHeader({ request, status, actions, headingRef }: {
  request: PendingRequest;
  status: WorkspaceStatus;
  actions?: ReactNode;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  return (
    <header className="flex flex-wrap items-center gap-x-3 gap-y-3 max-sm:gap-x-2">
      <div className="flex min-w-0 flex-1 items-center gap-x-2.5 max-sm:gap-x-1.5">
        <h1 ref={headingRef} tabIndex={-1} className="flex min-w-0 items-center gap-x-1.5 text-xl leading-tight font-semibold tracking-tight focus:outline-none max-sm:gap-x-1 max-sm:text-lg">
          <span title={request.appName} className="truncate">{request.appName}</span>
          <span className="inline-flex shrink-0 items-center gap-1.5 text-sm font-medium tracking-normal whitespace-nowrap text-(--secondary-text) max-sm:gap-1 max-sm:text-[13px]"><Dot /> {request.kind === "perps" ? "Perps" : "Spot"}</span>
        </h1>
        {request.kind === "perps" && request.chainIds.length > 0 && <p className="flex max-w-1/2 shrink-0 items-center gap-2 overflow-x-auto border-l border-(--edge) pl-2.5 text-[13px] leading-4 whitespace-nowrap text-(--muted) max-sm:pl-1.5">
          {request.chainIds.map(id => {
            const chain = chainById(id);
            return <span key={id} className="inline-flex shrink-0 items-center gap-1">{chain && <img src={chainLogo(id)} width={14} height={14} alt="" className="size-3.5 rounded-full" />}{chain?.name ?? `Network ${id}`}</span>;
          })}
        </p>}
      </div>
      <div className="shrink-0 sm:order-last"><WorkspaceStatusBadge status={status} /></div>
      {actions}
    </header>
  );
}
