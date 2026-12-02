import type { ReactNode, Ref } from "react";
import { chainById, chainLogo } from "@/config/chains";
import type { PendingRequest } from "./request-record";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

function Dot() {
  return <span className="opacity-60" aria-hidden="true">·</span>;
}

/** Workspace page header: name, one quiet metadata line and the main actions. Progress lives in the Overview tab. */
export function SetupHeader({ request, actions, headingRef }: {
  request: PendingRequest;
  actions?: ReactNode;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
      <div className="min-w-0 flex-1">
        <h1 ref={headingRef} tabIndex={-1} className="text-[28px] leading-tight font-semibold tracking-[-0.5px] wrap-anywhere focus:outline-none max-[767px]:text-2xl">{request.appName}</h1>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-(--muted)">
          <span>{request.kind === "perps" ? "Perps" : "Spot"}</span>
          {request.kind === "perps" ? request.chainIds.map(id => {
            const chain = chainById(id);
            return <span key={id} className="contents"><Dot /><span className="inline-flex items-center gap-1.5">{chain ? <img src={chainLogo(id)} width={16} height={16} alt="" className="size-4 shrink-0 rounded-full object-contain" /> : null}{chain?.name ?? `Network ${id}`}</span></span>;
          }) : null}
          <Dot />
          <span>Created <time dateTime={request.savedAt}>{dateFormat.format(new Date(request.savedAt))}</time></span>
        </p>
      </div>
      {actions}
    </header>
  );
}
