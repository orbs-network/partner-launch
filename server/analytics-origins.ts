// Trusted partner-admin grant origins, mirrored from the standalone analytics registry.
// These are server-side authorization scopes, not setup URLs supplied by the client.
const origins: Readonly<Record<string, string>> = {
  atlantis: "https://perps.atlantisdex.xyz",
  carbon: "https://project-vayme.vercel.app",
  global: "https://perps-dev.orbs.network",
  gryps: "https://app.gryps.finance",
  ionex: "https://pro.ionex.trade",
  orbs: "https://perps.orbs.network",
  orvex: "https://perps-orvex-v2.vercel.app",
  quickswap: "https://www.qperps.exchange",
  spooky: "https://perps.spooky.fi",
  stg: "https://staging-perps.vercel.app",
  thena: "https://perps.thena.fi",
  treble: "https://perps.trebleswap.com",
};

export function analyticsOrigin(partnerId: string): string | undefined {
  return Object.hasOwn(origins, partnerId) ? origins[partnerId] : undefined;
}
