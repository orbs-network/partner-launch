import { SETUPS_PATH } from "@/config/routes";
import metadata from "@/config/portal-metadata.json";
import Head from "next/head";
import { usePathLocation, useSearchLocation } from "../hooks/useSearchLocation";

const origin = "https://launch.orbs.network";
const siteName = "Orbs Partner Portal";

export function PortalMetadata({ route }: { route: string }) {
  // Portal navigation uses the History API. Use the Next route for the crawler's first response.
  const path = usePathLocation(route);
  const search = useSearchLocation();
  const setups = path === SETUPS_PATH || path === "/workspaces";
  const admin = path === "/deposits" || path === "/admin" || path.startsWith("/admin/") || path.startsWith("/workspaces/") || new URLSearchParams(search).get("admin") === "true";
  const title = setups ? "My setups | Orbs Partner Portal" : metadata.homeTitle;
  const description = setups
    ? "Connect your wallet to view your Spot and Perps setups, check their status, and manage your integrations."
    : "Launch a branded Spot or Perps DEX with Orbs. Start with a ready-made trading interface or integrate trading into your existing app.";
  const image = origin + (setups ? "/social/workspaces.png" : "/social/partner-portal.png");
  const imageAlt = setups ? "Orbs Partner Portal — Your setups" : "Orbs Partner Portal — Launch your DEX";
  const url = origin + (setups ? SETUPS_PATH : "/");

  if (admin) return <Head><title>Workspace admin | Orbs Partner Portal</title><meta name="robots" content="noindex, nofollow" /></Head>;
  if (!setups && path !== "/") return null;

  return <Head>
    <title>{title}</title>
    <meta name="description" content={description} />
    {setups && <meta name="robots" content="noindex" />}
    <link rel="canonical" href={url} />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content={siteName} />
    <meta property="og:title" content={title} />
    <meta property="og:description" content={description} />
    <meta property="og:url" content={url} />
    <meta property="og:image" content={image} />
    <meta property="og:image:type" content="image/png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content={imageAlt} />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content={title} />
    <meta name="twitter:description" content={description} />
    <meta name="twitter:image" content={image} />
    <meta name="twitter:image:alt" content={imageAlt} />
  </Head>;
}
