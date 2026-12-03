import { Wallet } from "lucide-react";
import { FieldError } from "@/components/ui/field-error";
import { FieldHelp } from "@/components/FieldHelp";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRevenueWallet } from "../hooks/useRevenueWallet";
import { UseMyWalletButton } from "./UseMyWalletButton";

export function RevenueWalletField({ value: revenueWallet, onChange, error: walletError, disabled, onBusyChange }: {
  value: string; onChange: (value: string) => void; error?: string; disabled: boolean; onBusyChange?: (busy: boolean) => void;
}) {
  const wallet = useRevenueWallet(onBusyChange, { value: revenueWallet, onChange });
  const controlsDisabled = disabled || wallet.busy;
  return (
    <section aria-labelledby="revenue-wallet-label">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1"><Label id="revenue-wallet-label" htmlFor="revenue-wallet" className="text-sm font-semibold text-(--text)">Revenue wallet</Label><FieldHelp label="Revenue wallet">The wallet where your platform fees will be paid.</FieldHelp></div>
        <UseMyWalletButton value={revenueWallet} busy={wallet.busy} disabled={controlsDisabled} onClick={wallet.useMyWallet} />
      </div>
      <div className="relative">
        <Wallet className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-(--icon-muted)" size={17} aria-hidden="true" />
        <Input
          id="revenue-wallet"
          name="revenueWallet"
          type="text"
          className="pl-[43px] font-mono text-base"
          placeholder="0x…"
          autoComplete="off"
          autoCapitalize="none"
          enterKeyHint="next"
          autoCorrect="off"
          spellCheck={false}
          maxLength={64}
          value={revenueWallet}
          disabled={controlsDisabled}
          onChange={(event) => { wallet.clearError(); onChange(event.target.value); }}
          aria-invalid={!!walletError}
          aria-describedby={walletError ? "revenue-wallet-hint revenue-wallet-error" : "revenue-wallet-hint"}
        />
      </div>
      <FieldError id="revenue-wallet-error" message={walletError} />
      <p id="revenue-wallet-hint" className="sr-only">Where you want to receive earnings. Confirmed at activation.</p>
    </section>
  );
}
