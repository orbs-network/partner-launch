import { Network } from "lucide-react";
import { FieldHelp } from "@/components/FieldHelp";
import { NetworkField } from "@/features/onboarding/components/NetworkField";
import type { usePartnerSettings } from "../hooks/usePartnerSettings";
import { SettingsCard } from "./SettingsCard";

type Settings = ReturnType<typeof usePartnerSettings>;

export function NetworkSettings({ settings }: { settings: Settings }) {
  return (
    <SettingsCard title="Networks" description="Choose one network where your customers can trade." icon={Network} className="col-span-full max-[720px]:col-auto max-[720px]:row-auto">
      <div className="mb-[14px] flex items-center justify-between gap-2.5 text-[11px] text-(--muted)">
        <span className="flex items-center gap-1">Select one network<FieldHelp label="Trading networks">Choose the network for this setup. Saving requests a change; it does not activate trading.</FieldHelp></span>
        <strong className="rounded-lg bg-(--primary-soft) px-2 py-[5px] text-[10px] font-medium text-(--link)">{settings.profile.chainIds.length} selected</strong>
      </div>
      <NetworkField name="managed-network" selected={settings.profile.chainIds} error={settings.errors.chainIds}
        disabled={false} onSelect={settings.toggleChain}
        gridClassName="min-[721px]:grid-cols-3 min-[1101px]:grid-cols-4" />
    </SettingsCard>
  );
}
