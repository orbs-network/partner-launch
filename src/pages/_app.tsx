import type { AppProps } from "next/app";
import { useEffect } from "react";
import { trackAppVisit } from "../lib/telemetry/analytics";
import Head from "next/head";
import { PortalMetadata } from "../components/PortalMetadata";
import "@rainbow-me/rainbowkit/styles.css";
import "../components/ui/theme.css";
import "../styles.css";

export default function PortalApp({ Component, pageProps, router }: AppProps) {
  useEffect(trackAppVisit, []);
  return <>
    <Head><meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" /></Head>
    <PortalMetadata route={router.pathname} />
    <Component {...pageProps} />
  </>;
}
