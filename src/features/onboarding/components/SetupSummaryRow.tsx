import type { ReactNode } from "react";
import { FieldHelp } from "@/components/FieldHelp";

export function SetupSummaryRow({ label, help, children, edit, feedback }: {
  label: string; help?: string; children: ReactNode; edit?: ReactNode; feedback?: ReactNode;
}) {
  return <div className="border-t border-(--edge) first:border-t-0">
    <div data-summary-row="" className="flex items-center gap-3 py-3.5">
      <dl className="m-0 grid min-w-0 flex-1 grid-cols-1 gap-1">
        <dt className="flex items-center text-[13px] leading-normal font-normal text-(--muted) [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-(--focus-ring)">
          {label}{help && <FieldHelp label={label}>{help}</FieldHelp>}
        </dt>
        <dd className="m-0 min-w-0 text-sm wrap-anywhere text-(--secondary-text)">{children}</dd>
      </dl>
      {edit}
    </div>
    {feedback && <div className="pb-2 text-sm">{feedback}</div>}
  </div>;
}
