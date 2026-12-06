import { useRef, useState, type FormEvent } from "react";
import { useAccount } from "wagmi";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { withTimeout } from "@/lib/abort-signal";
import { readAdminProof } from "./admin-proof-storage";

export function AdminDexChanges() {
  const { address } = useAccount();
  const client = useQueryClient();
  const [product, setProduct] = useState<"perps" | "spot">("perps");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const inFlight = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || !address) return;
    const proof = readAdminProof(address);
    if (!proof) { setMessage("Your admin session expired. Sign in again to add a change."); return; }
    inFlight.current = true; setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/admin-requests", { method: "POST", headers: { "Content-Type": "application/json" }, signal: withTimeout(),
        body: JSON.stringify({ action: "add-dex-change", address, proof, product, title, description }) });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body && typeof body === "object" && "error" in body && typeof body.error === "string" ? body.error : "Couldn’t add the change. Try again.");
      setTitle(""); setDescription(""); setMessage("Change added. It is now visible in matching workspaces.");
      await client.invalidateQueries({ queryKey: ["dex-changes", product] });
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : "Couldn’t add the change. Try again."); }
    finally { inFlight.current = false; setBusy(false); }
  }
  const control = "min-h-11 w-full rounded-xl border border-(--edge) bg-(--surface) px-3 text-sm text-(--text)";
  return <section className="mt-8 rounded-2xl border border-(--edge) bg-(--surface) p-5" aria-labelledby="dex-changes-title">
    <h2 id="dex-changes-title" className="text-lg font-semibold">Add DEX change</h2>
    <p className="mt-2 text-sm text-(--muted)">Publish an update for workspaces using the ready-made DEX.</p>
    <form onSubmit={submit} className="mt-5 grid gap-4">
      <div className="grid gap-2"><Label htmlFor="change-product">Product</Label><Select value={product} onValueChange={value => { if (value === "perps" || value === "spot") setProduct(value); }} disabled={busy}><SelectTrigger id="change-product" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="perps">Perps</SelectItem><SelectItem value="spot">Spot</SelectItem></SelectContent></Select></div>
      <div className="grid gap-2"><Label htmlFor="change-title">Title</Label><Input id="change-title" value={title} onChange={event => setTitle(event.target.value)} maxLength={120} required disabled={busy} className="min-h-11" /></div>
      <div className="grid gap-2"><Label htmlFor="change-description">Description</Label><textarea id="change-description" value={description} onChange={event => setDescription(event.target.value)} maxLength={2000} required disabled={busy} rows={3} className={`${control} py-3`} /></div>
      <div><Button type="submit" disabled={busy || !title.trim() || !description.trim()} className="min-h-11">{busy ? "Adding change…" : "Add change"}</Button></div>
      {message ? <p role="status" className="text-sm text-(--secondary-text)">{message}</p> : null}
    </form>
  </section>;
}
