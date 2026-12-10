import { useContext, useEffect } from "react";
import { trackScreen } from "@/lib/telemetry/analytics";
import type { Product } from "@/lib/telemetry/event-fields";
import { SetupVisibilityContext } from "../setup-visibility-context";

export function useStoryStep(product: Product | undefined, step: string) {
  const visible = useContext(SetupVisibilityContext);
  useEffect(() => {
    if (visible) trackScreen(product, step);
  }, [product, step, visible]);
}
