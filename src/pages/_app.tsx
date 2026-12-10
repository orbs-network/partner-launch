import type { AppProps } from "next/app";
import { useEffect } from "react";
import { trackAppVisit, trackEvent } from "../lib/telemetry/analytics";
import { errorFields } from "../lib/telemetry/event-fields";
import Head from "next/head";
import "@rainbow-me/rainbowkit/styles.css";
import "../components/ui/theme.css";
import "../styles.css";

export default function PortalApp({ Component, pageProps }: AppProps) {
  useEffect(() => {
    trackAppVisit();
    const onError = (event: ErrorEvent) => {
      const asset = event.filename?.startsWith(window.location.origin + "/_next/static/chunks/")
        ? event.filename.split(/[?#]/, 1)[0].split("/").pop() : undefined;
      trackEvent("runtime-error", "runtime", { ...errorFields(event.error ?? event.message),
        sourceAsset: asset && /^[a-z0-9_.-]{1,120}\.js$/i.test(asset) ? asset : undefined,
        sourceLine: event.lineno, sourceColumn: event.colno,
      }, "failed");
    };
    const onRejection = (event: PromiseRejectionEvent) => trackEvent("unhandled-rejection", "runtime", errorFields(event.reason), "failed");
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    window.addEventListener("popstate", trackAppVisit);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
      window.removeEventListener("popstate", trackAppVisit);
    };
  }, []);
  return <><Head><title>Orbs Partner Portal</title><meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" /><meta name="description" content="Launch a branded DEX for your community with Orbs. Choose your DEX name and fees wallet, then integrate through our docs or API." /><meta property="og:site_name" content="Orbs Partner Portal" /><meta property="og:title" content="Orbs Partner Portal" /><meta property="og:description" content="Launch a branded DEX for your community with Orbs." /></Head><Component {...pageProps} /></>;
}
