export type LaunchProduct = "spot" | "perps";

export function pendingLaunchProduct(): LaunchProduct | undefined {
  const product = window.history.state?.portalLaunch;
  return product === "spot" || product === "perps" ? product : undefined;
}

export function openPendingProductLaunch(product: LaunchProduct) {
  // Keep any draft mounted behind this entry until we know which destination to open.
  const state = { portalHome: true, portalWelcome: true, portalLaunch: product };
  window.history.pushState(state, "", `/?setup=${product}`);
  window.dispatchEvent(new PopStateEvent("popstate", { state }));
}
