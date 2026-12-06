import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccount, useConfig } from "wagmi";
import { getAccount, signMessage, watchAccount } from "wagmi/actions";
import { fetchRead } from "@/lib/fetch-read";
import { useMountedRef } from "@/hooks/useMountedRef";
import { adminSignInMessage, type AdminProof } from "./admin-proof";
import { clearAdminProof, readAdminProof, saveAdminProof } from "./admin-proof-storage";

async function checkSession(address: string, proof?: AdminProof, signal?: AbortSignal) {
  const response = await fetchRead("/api/admin-requests", { method: "POST", headers: { "Content-Type": "application/json" }, signal,
    body: JSON.stringify({ action: "session", address, proof: proof ?? readAdminProof(address) }) }, fetch, true);
  if (response.status === 401) return false;
  if (!response.ok) throw new Error("Admin access is unavailable. Try again.");
  return true;
}

export function useAdminSession() {
  const account = useAccount();
  const config = useConfig();
  const client = useQueryClient();
  const mounted = useMountedRef();
  const signing = useRef(false);
  const [signingIn, setSigningIn] = useState(false);
  const [signInError, setSignInError] = useState("");
  const address = account.isConnected ? account.address : undefined;
  const queryKey = ["admin-session", address?.toLowerCase()] as const;
  const query = useQuery({ queryKey, enabled: !!address, retry: false, queryFn: ({ signal }) => checkSession(address!, undefined, signal) });
  useEffect(() => watchAccount(config, { onChange(next, prior) {
    if ((prior.address && prior.address.toLowerCase() !== next.address?.toLowerCase()) || (prior.isConnected && !next.isConnected)) clearAdminProof();
  } }), [config]);
  async function signIn() {
    if (!address || signing.current) return;
    signing.current = true; setSigningIn(true); setSignInError("");
    try {
      const details = { address, origin: window.location.origin, issuedAt: new Date().toISOString(), nonce: crypto.randomUUID() };
      const signature = await signMessage(config, { account: address, message: adminSignInMessage(details) });
      const proof = { ...details, signature };
      if (!mounted.current || getAccount(config).address?.toLowerCase() !== address.toLowerCase()) return;
      if (!await checkSession(address, proof)) throw new Error("This wallet is not authorized for admin access.");
      if (!mounted.current || getAccount(config).address?.toLowerCase() !== address.toLowerCase()) return;
      saveAdminProof(proof); client.setQueryData(queryKey, true);
    } catch (cause) {
      if (mounted.current && cause instanceof Error && !/reject|denied|cancel/i.test(cause.message)) setSignInError(cause.message.split("\n")[0]);
    } finally { signing.current = false; if (mounted.current) setSigningIn(false); }
  }
  return { connected: !!address, needsSignIn: !!address && query.data === false, signIn, signingIn,
    loading: !!address && query.isPending, error: signInError || query.error?.message || "",
    retry: () => { setSignInError(""); void query.refetch(); } };
}
