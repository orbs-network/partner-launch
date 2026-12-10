import { useId, type ReactNode } from "react";

export function WorkspaceActionCard({ title, children }: {
  title: ReactNode;
  children: ReactNode;
}) {
  const headingId = useId();
  return <section aria-labelledby={headingId} className="grid gap-3 rounded-2xl bg-(--control-bg) border border-(--panel-border) p-4">
    <h2 id={headingId} className="text-base font-semibold">{title}</h2>
    {children}
  </section>;
}
