import type { Ref } from "react";
import { chainById, chainLogo } from "@/config/chains";
import type { PendingRequest } from "./request-record";
import { WorkspaceStatusBadge, type WorkspaceStatus } from "./WorkspaceStatusBadge";

export function SetupHeader({ request, status, headingRef }: {
  request: PendingRequest;
  status: WorkspaceStatus;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  return (
    <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
      {/* Clip the divider in the column gap when the product wraps to the start of a line. */}
      <div className="contents lg:flex lg:min-w-0 lg:flex-1 lg:flex-wrap lg:items-center lg:gap-x-5 lg:gap-y-1 lg:overflow-x-clip">
        <h1 ref={headingRef} tabIndex={-1} className="max-w-full basis-full text-lg leading-tight font-semibold tracking-tight wrap-anywhere focus:outline-none sm:text-xl lg:basis-auto">
          <span translate="no">{request.appName}</span>
        </h1>
        <div className="flex max-w-full items-start gap-x-2.5 text-[13px] leading-5 lg:relative lg:before:absolute lg:before:inset-y-0 lg:before:-left-2.5 lg:before:border-l lg:before:border-(--edge)">
          <span className="font-medium text-(--secondary-text)">{request.kind === "perps" ? "Perps" : "Spot"}</span>
          {request.kind === "perps" && request.chainIds.length > 0 && <p className="flex flex-wrap gap-x-2 gap-y-1 border-l border-(--edge) pl-2.5 text-(--muted)">
            {request.chainIds.map(id => {
              const chain = chainById(id);
              return <span key={id} className="inline-flex items-center gap-1">{chain && <img src={chainLogo(id)} width={14} height={14} alt="" className="size-3.5 rounded-full" />}{chain?.name ?? `Network ${id}`}</span>;
            })}
          </p>}
        </div>
      </div>
      <div className="flex flex-col items-start gap-1 sm:ml-auto sm:items-end lg:order-last lg:ml-0">
        <WorkspaceStatusBadge status={status} />
        {request.kind === "spot" && status === "approved" && <span className="text-[13px] text-(--muted)">Trading configuration pending</span>}
      </div>
    </header>
  );
}
