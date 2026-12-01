import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { ChevronDown, Wallet } from "lucide-react";
import { toast } from "sonner";
import { useAccount, useDisconnect } from "wagmi";
import { cn } from "@/lib/utils";

/**
 * "Connect wallet" is how visitors reach Your workspaces, so it always shows once the wallet state is known.
 * With hideWhileConnecting, a returning wallet's reconnect does not flash "Connect wallet" first.
 */
export function WalletButton({ hideWhileConnecting = false }: { hideWhileConnecting?: boolean }) {
  const { status, connector } = useAccount();
  const { disconnectAsync } = useDisconnect();
  return (
    <ConnectButton.Custom>
      {({
        account,
        openConnectModal,
        mounted,
      }) => {
        const connected = mounted && account;
        if (!connected && hideWhileConnecting && (status === "connecting" || status === "reconnecting")) return null;
        const button = (
          <Button
            variant="ghost"
            className={cn("h-11 min-h-11 max-w-[190px] gap-[9px] rounded-full border-0 bg-(--surface) px-[17px] py-2.5 text-[13px] font-medium text-(--secondary-text) enabled:hover:bg-(--primary-soft) max-[720px]:min-h-11 max-[720px]:max-w-[153px] max-[720px]:px-[13px] max-[720px]:py-2.5 max-[720px]:text-xs max-[370px]:max-w-[110px] max-[370px]:px-[9px] max-[370px]:py-[9px] max-[370px]:text-[12px]", connected && "border border-(--edge) bg-(--control-bg) text-(--text) enabled:hover:border-(--selected-border) enabled:hover:bg-(--control-bg) max-[720px]:group-data-[has-login=true]/header:w-11 max-[720px]:group-data-[has-login=true]/header:max-w-11 max-[720px]:group-data-[has-login=true]/header:p-0")}
            type="button"
            aria-label={!connected ? "Connect wallet" : `Wallet ${account.displayName}`}
            onClick={!connected ? openConnectModal : undefined}
          >
            <Wallet size={15} className={cn("max-[720px]:hidden", connected && "max-[720px]:group-data-[has-login=true]/header:block")} aria-hidden="true" />
            {/* Phones collapse a connected wallet to its icon; "Connect wallet" keeps its label. */}
            <span className={cn("min-w-0 truncate", connected && "max-[720px]:group-data-[has-login=true]/header:hidden")}>
              {!connected
                ? "Connect wallet"
                : account.displayName}
            </span>
            {connected ? <ChevronDown size={13} className="max-[720px]:group-data-[has-login=true]/header:hidden" aria-hidden="true" /> : null}
          </Button>
        );
        if (!connected) return button;
        return <DropdownMenu>
          <DropdownMenuTrigger asChild>{button}</DropdownMenuTrigger>
          <DropdownMenuContent align="end" sideOffset={8} collisionPadding={12} className="min-w-[max(170px,var(--radix-dropdown-menu-trigger-width))] max-w-[calc(100vw-24px)] rounded-[17px] border-(--edge) bg-(--surface) p-1.5 text-(--text) shadow-[0_12px_35px_var(--dialog-shadow)]">
            <DropdownMenuItem className="min-h-11 cursor-pointer rounded-[11px] px-3 py-2 text-[13px] focus:bg-(--primary-soft) focus:text-(--link)" onSelect={() => {
              void (async () => {
                try { await navigator.clipboard.writeText(account.address); toast.success("Address copied"); }
                catch { toast.error("Couldn’t copy the address. Please try again."); }
              })();
            }}>Copy address</DropdownMenuItem>
            <DropdownMenuItem className="min-h-11 cursor-pointer rounded-[11px] px-3 py-2 text-[13px] focus:bg-(--primary-soft) focus:text-(--link)" onSelect={() => {
              void disconnectAsync({ connector }).catch(() => toast.error("Couldn’t disconnect the wallet. Please try again."));
            }}>Disconnect</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>;
      }}
    </ConnectButton.Custom>
  );
}
