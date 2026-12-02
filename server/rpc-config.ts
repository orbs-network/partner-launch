/** RPCman credentials are server-only. */
export function rpcUrl(chainId: number): string {
  const value = process.env.RPC_URL;
  if (!value) throw new Error("RPC service is not configured.");
  let url: URL;
  try { url = new URL(value); } catch { throw new Error("RPC service is not configured."); }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("RPC service is not configured.");
  url.searchParams.set("chainId", String(chainId));
  url.searchParams.set("appId", "partner-portal");
  return url.toString();
}
