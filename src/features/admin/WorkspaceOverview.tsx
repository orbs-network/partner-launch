import { useMutation, useQueryClient } from "@tanstack/react-query";
import { SUBPARTNER_WINDOW_MS } from "../onboarding/subpartner-registration";
import type { ReactNode } from "react";
import { Braces, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { chainById, chainLogo } from "@/config/chains";
import type { AdminWorkspaceDetail } from "./admin-workspace";

const date = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const network = (id: number) => chainById(id)?.name ?? `Chain ${id}`;

function CopyButton({ label, value, text }: { label: string; value: string; text?: string }) {
  async function copy() {
    try { await navigator.clipboard.writeText(value); toast.success(`${label} copied`); }
    catch { toast.error("Select the value and copy it manually."); }
  }
  return <Button type="button" variant={text ? "secondary" : "ghost"} size={text ? "sm" : "icon"}
    className={text ? "min-h-11 shrink-0 gap-2" : "size-11 shrink-0 text-(--link)"}
    onClick={copy} aria-label={`Copy ${label}`} title={`Copy ${label}`}>
    <Copy size={15} aria-hidden="true" />{text}
  </Button>;
}

function copyValue(label: string, value?: string | null) {
  return value ? <span className="flex min-w-0 items-center justify-between gap-2">
    <span className="min-w-0 select-text font-mono text-[13px] [overflow-wrap:anywhere]">{value}</span>
    <CopyButton label={label} value={value} />
  </span> : null;
}

function Section({ title, rows, horizontal = false }: { title: string; rows: [string, ReactNode][]; horizontal?: boolean }) {
  const visible = rows.filter(([, value]) => value != null && value !== "");
  if (!visible.length) return null;
  return <section className={cn("min-w-0 rounded-2xl border border-(--edge) bg-(--surface) p-4 sm:p-5", horizontal && "lg:col-span-2")}>
    <h3 className="mb-2 font-semibold">{title}</h3>
    <dl className={cn("m-0 divide-y divide-(--edge)", horizontal && "sm:grid sm:grid-cols-3 sm:gap-4 sm:divide-y-0 lg:grid-cols-5")}>{visible.map(([label, value]) =>
      <div key={label} className={cn("grid min-h-12 items-center gap-1 py-2", !horizontal && "sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-3")}>
        <dt className="text-xs text-(--muted)">{label}</dt>
        <dd className="m-0 min-w-0 text-sm [overflow-wrap:anywhere]">{value}</dd>
      </div>)}</dl>
  </section>;
}

export function WorkspaceOverview({ workspace: w }: { workspace: AdminWorkspaceDetail }) {
  const client = useQueryClient();
  const decision = useMutation({
    mutationFn: async (action: "confirmChange" | "releaseChange" | "retryQueued" | "confirmDelivery" | "allowRetry" | "approve") => {
      const response = await fetch("/api/admin-requests", { method: "POST", signal: AbortSignal.timeout(20_000),
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, id: w.id, version: w.version, attempt: w.notificationAttempt, change: w.changeId }) });
      if (!response.ok) throw new Error((await response.json()).error ?? "Could not update the workspace.");
    },
    onSettled: () => client.invalidateQueries({ queryKey: ["admin-workspaces"] }),
    onError: error => toast.error(error.message),
  });
  const owners = [...new Set([w.owner, ...w.owners].filter((owner): owner is string => !!owner))];
  return <div className="grid gap-4 lg:grid-cols-2">
    <Section title="Workspace details" rows={[
      ["Workspace ID", copyValue("workspace ID", w.id)], ["Partner ID", copyValue("partner ID", w.partnerId)],
      ["Requested Partner ID", copyValue("requested Partner ID", w.requestedPartnerId)],
      ["DEX ID", copyValue("DEX ID", w.affiliateId)], ["Website URL", copyValue("website URL", w.website)],
      ["Integration", w.integration === "ui" ? "Complete trading DEX" : w.integration === "api" ? "API integration" : w.integration === "existing" ? "Existing DEX" : null],
      ["Networks", w.product === "spot" ? w.spotNetworks?.map(n => n.name).join(", ") || "All supported networks" : w.chainIds.map(network).join(", ")],
    ]} />
    <Section title="Wallets and fees" rows={[
      ["Connected wallet (unverified)", copyValue("connected wallet", w.claimedWallet)],
      ["Owner wallets", w.reviewOnly ? null : owners.length ? owners.map(owner => <div key={owner}>{copyValue("owner wallet", owner)}</div>) : "Unavailable"],
      ["Revenue wallet", copyValue("revenue wallet", w.revenueWallet)], ["Platform fee", w.fee == null ? "Not specified" : `${w.fee / 1000}%`],
      ["Deposit transaction", copyValue("deposit transaction", w.depositHash)],
      ["Deposit network", w.depositChain && <span className="inline-flex items-center gap-2">
        {chainById(w.depositChain) && <img src={chainLogo(w.depositChain)} alt="" width={20} height={20} className="size-5 shrink-0 rounded-full object-contain" />}
        {network(w.depositChain)}
      </span>], ["Deposit amount", w.depositAmountUsdc && `${Number(w.depositAmountUsdc)} USDC`],
    ]} />
    {w.product === "perps" && !w.reviewOnly && <section className="min-w-0 rounded-2xl border border-(--edge) bg-(--surface) p-4 sm:p-5 lg:col-span-2">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-semibold"><Braces size={18} className="text-(--link)" aria-hidden="true" />Signed registration JSON</h3>
        {w.registration && <CopyButton label="registration JSON" value={JSON.stringify(w.registration)} text="Copy JSON" />}
      </header>
      {w.registration && <p className="mt-2 text-sm">Signature expires {date.format(new Date(w.registration.timestamp + SUBPARTNER_WINDOW_MS))}. Use the latest signature shown here.</p>}
      {w.registration ? <pre className="mt-3 max-w-full select-text rounded-xl border border-(--edge) bg-(--control-bg) p-4 font-mono text-[13px] leading-6 whitespace-pre-wrap [overflow-wrap:anywhere]"><code>{JSON.stringify(w.registration, null, 2)}</code></pre>
        : <p className="mt-3 text-sm text-(--muted)">No signed registration was saved for this workspace.</p>}
    </section>}
    <Section title="Activity" horizontal rows={[
      ["Created", date.format(new Date(w.createdAt))], ["Submitted", w.deliveredAt ? date.format(new Date(w.deliveredAt)) : "Delivery unconfirmed"],
      ["Approved", w.approvedAt && date.format(new Date(w.approvedAt))], ["Approved by", w.approvedBy], ["Policy version", w.policyVersion],
    ]} />
    {w.changeId && <section className="grid gap-2 rounded-xl border border-(--edge) p-4">
      <h3 className="font-semibold">Pending workspace {w.changeKind === "cancel" ? "cancellation" : "edit"}</h3>
      <p>Check the team chat for change {w.changeId} before resolving delivery.</p>
      {w.canResolveChange ? <div className="flex flex-wrap gap-2">
        <Button disabled={decision.isPending} onClick={() => decision.mutate("confirmChange")}>Confirm received and apply</Button>
        <Button variant="secondary" disabled={decision.isPending} onClick={() => decision.mutate("releaseChange")}>Confirm missing and release</Button>
      </div> : <p>Refresh in one minute to reconcile delivery.</p>}
    </section>}
    {!w.changeId && w.status === "pending" && w.deliveredAt && !w.reviewOnly && <Button className="justify-self-start" disabled={decision.isPending} onClick={() => decision.mutate("approve")}>Approve workspace</Button>}
    {w.product === "perps" && w.notificationState === "queued" && <Button disabled={decision.isPending}
      onClick={() => decision.mutate("retryQueued")}>Send workspace to team</Button>}
    {w.notificationState === "sending" && <section className="grid gap-2 rounded-xl border border-(--edge) p-4">
      <h3 className="font-semibold">Confirm Telegram delivery</h3>
      <p className="text-sm">Check the team chat for this workspace. If the message is missing, allow the owner to retry submission.</p>
      {w.canReconcile ? <div className="flex flex-wrap gap-2">
        <Button disabled={decision.isPending} onClick={() => decision.mutate("confirmDelivery")}>Confirm message received</Button>
        <Button variant="secondary" disabled={decision.isPending} onClick={() => decision.mutate("allowRetry")}>Allow delivery retry</Button>
      </div> : <p className="text-sm">Delivery is in progress. Refresh in one minute to reconcile it.</p>}
    </section>}
  </div>;
}
