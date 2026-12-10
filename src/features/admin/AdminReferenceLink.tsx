import type { ComponentProps } from "react";
import { Tooltip } from "radix-ui";

export function AdminReferenceLink({ value, children, ...props }: ComponentProps<"a"> & { value: string }) {
  return <Tooltip.Root>
    <Tooltip.Trigger asChild>
      <a className="relative z-10 inline-flex max-w-full items-baseline gap-1 whitespace-nowrap rounded-sm font-mono text-(--secondary-text) hover:underline focus-visible:outline-2 focus-visible:outline-(--focus-ring)" {...props}>
        <span aria-hidden="true">{value.slice(0, 6)}…{value.slice(-4)}</span>
        <span className="sr-only">{value}</span>{children}
      </a>
    </Tooltip.Trigger>
    <Tooltip.Portal><Tooltip.Content sideOffset={6} collisionPadding={8} className="z-50 max-w-[calc(100vw-1rem)] rounded-lg border border-(--edge) bg-(--surface) px-3 py-2 font-mono text-sm text-(--text) shadow-lg [overflow-wrap:anywhere]">
      {value}
    </Tooltip.Content></Tooltip.Portal>
  </Tooltip.Root>;
}
