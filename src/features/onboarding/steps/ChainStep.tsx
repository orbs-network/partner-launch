import { NetworkField } from "../components/NetworkField";
import { useOnboardingStore } from "../store";

export function ChainStep({ error = "", disabled, onSelect }: { error?: string; disabled: boolean; onSelect: (chainId: number) => void }) {
  const selected = useOnboardingStore((state) => state.chainIds);
  return <NetworkField selected={selected} error={error} disabled={disabled} onSelect={onSelect} />;
}

export { NetworkField };
