import { useMutation, useQuery } from "@tanstack/react-query";
import { startOperation } from "@/lib/telemetry/analytics";
import { toast } from "sonner";
import { useId, useEffect, useRef, useState } from "react";
import { useAccount, useConfig, useSignMessage } from "wagmi";
import { getAccount, watchAccount, verifyMessage } from "wagmi/actions";
import { useMountedRef } from "../../../hooks/useMountedRef";
import { isCurrentLoginTime } from "../login-time";
import { createLoginMessage } from "../login-message";
import { SESSION_KEY, clearLoginSession, hasLoginSession, readLoginSession, saveLoginSession, verifyLoginSession } from "../login-session";
import type { LoginSession } from "../login-session";
import { useLoginConnection } from "./useLoginConnection";
import { userErrorMessage } from "@/lib/error-message";

export const LOGIN_TOAST_ID = "login";

/** A verified demo session, restored from this tab's signed proof on refresh. */
export function useDemoLogin(onSuccess: () => void) {
  const config = useConfig();
  const { address, isConnected, isConnecting, isReconnecting } = useAccount();
  const walletConnecting = isConnecting || isReconnecting;
  const { signMessageAsync } = useSignMessage();
  const [signedSession, setSession] = useState<LoginSession | null>(null);
  const [signing, setSigning] = useState(false);
  const [generation, setGeneration] = useState(0);
  const instance = useId();
  const [phase, setPhase] = useState<"signature" | "verification">("signature");
  const [error, setError] = useState("");
  const mountedRef = useMountedRef();
  const operationInFlightRef = useRef(false);
  const signingRef = useRef(false);
  const generationRef = useRef(0);

  useEffect(() => () => { toast.dismiss(LOGIN_TOAST_ID); }, []);

  const hasProof = hasLoginSession();
  const restoreEnabled = !!address && isConnected && hasProof && !signedSession && !signing;
  const restored = useQuery<LoginSession | null>({
    queryKey: ["wallet-login-restore", instance, address?.toLowerCase(), generation],
    enabled: restoreEnabled,
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
    refetchOnReconnect: query => query.state.status === "error",
    refetchOnWindowFocus: false,
    networkMode: "always",
    queryFn: async ({ signal }) => {
      if (!address) return null;
      const proof = readLoginSession(address, window.location.origin);
      if (!proof) return null;
      const verified = await verifyLoginSession(proof, config);
      const live = getAccount(config);
      if (signal.aborted || generationRef.current !== generation || !live.isConnected ||
          live.address?.toLowerCase() !== address.toLowerCase()) return null;
      const stored = readLoginSession(address, proof.origin);
      if (stored?.signature !== proof.signature || stored.nonce !== proof.nonce || stored.signedAt !== proof.signedAt) return null;
      if (verified) return proof;
      clearLoginSession();
      return null;
    },
  });
  const restoring = (walletConnecting && hasProof) || (restoreEnabled && restored.isPending);
  const session = signedSession ?? (restoreEnabled ? restored.data : null) ?? null;
  useEffect(() => {
    const unwatch = watchAccount(config, { onChange(next, prior) {
      if (
        (prior.address && prior.address.toLowerCase() !== next.address?.toLowerCase()) ||
        (prior.isConnected && !next.isConnected)
      ) {
        const wasPending = signingRef.current;
        signingRef.current = false;
        setGeneration(++generationRef.current);
        operationInFlightRef.current = false;
        setSigning(false);
        setSession(null);
        clearLoginSession();
        if (wasPending)
          setError("Your wallet changed. Please log in again.");
      }
    } });
    function handleStorage(event: StorageEvent) {
      if (event.storageArea !== localStorage || (event.key !== null && event.key !== SESSION_KEY)) return;
      if (!event.newValue) sessionStorage.removeItem(SESSION_KEY);
      setGeneration(++generationRef.current);
      operationInFlightRef.current = false;
      signingRef.current = false;
      setSigning(false);
      setSession(null);
    }
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("storage", handleStorage);
      unwatch();
    };
  }, [config]);

  const verification = useMutation({
    mutationFn: (args: Parameters<typeof verifyMessage>[1]) => verifyMessage(config, args),
    retry: false, networkMode: "always", gcTime: 0,
  });
  async function signIn() {
    const account = getAccount(config);
    if (account.status !== "connected" || !account.address) {
      operationInFlightRef.current = false;
      setError(account.status === "connecting" || account.status === "reconnecting"
        ? "Your wallet is still connecting. Please try again in a moment."
        : "Connect your wallet to log in.");
      return;
    }
    const signer = account.address;
    const generation = generationRef.current;
    const assertCurrent = () => {
      const live = getAccount(config);
      if (
        !mountedRef.current ||
        generationRef.current !== generation ||
        live.status !== "connected" ||
        live.address?.toLowerCase() !== signer.toLowerCase()
      ) throw new Error("Your wallet changed. Please log in again.");
    };
    const attempt = startOperation("wallet-login", "wallet", { walletAddress: signer });
    signingRef.current = true;
    setSigning(true);
    setPhase("signature");
    setError("");
    try {
      assertCurrent();
      const details = {
        address: signer,
        origin: window.location.origin,
        signedAt: new Date().toISOString(),
        nonce: crypto.randomUUID(),
      };
      const message = createLoginMessage(details);
      attempt.progress("signing");
      const signature = await signMessageAsync({ account: signer, message });
      assertCurrent();
      setPhase("verification");
      attempt.progress("verification");
      const verified = await verification.mutateAsync({ address: signer, message, signature });
      assertCurrent();
      if (!verified) throw new Error("We couldn’t verify your signature. Please try again.");
      const proof: LoginSession = { ...details, version: 1, signature };
      const saved = saveLoginSession(proof);
      setSession(proof);
      toast.success("Logged in", {
        id: LOGIN_TOAST_ID,
        description: saved ? "Your workspace is open." : "Your browser couldn’t save this login. Refreshing will require another signature.",
        action: undefined,
      });
      onSuccess();
      attempt.success();
    } catch (cause) {
      attempt.failure(cause);
      if (!mountedRef.current || generationRef.current !== generation) return;
      const message = cause instanceof Error ? cause.message : "";
      setError(/reject|denied|cancelled|canceled/i.test(message)
        ? "You cancelled the login request. You can try again."
        : userErrorMessage(cause, "We couldn’t log you in. Please try again."));
    } finally {
      if (generationRef.current === generation) {
        operationInFlightRef.current = false;
        signingRef.current = false;
        if (mountedRef.current) setSigning(false);
      }
    }
  }
  const { requestLogin, cancelLogin, awaitingConnection } = useLoginConnection({
    operationInFlightRef,
    onLogin: () => { void signIn(); },
    onError: setError,
  });
  const isLoggedIn = !!session && isCurrentLoginTime(session.signedAt) && isConnected && session.address.toLowerCase() === address?.toLowerCase();
  function login() {
    if (operationInFlightRef.current || restoring) return;
    const account = getAccount(config);
    if (account.status === "connecting" || account.status === "reconnecting") {
      setError("Your wallet is still connecting. Please try again in a moment.");
      return;
    }
    if (isLoggedIn && isCurrentLoginTime(session.signedAt)) { onSuccess(); return; }
    operationInFlightRef.current = true;
    setError("");
    setPhase("signature");
    requestLogin();
  }
  function logout() {
    setGeneration(++generationRef.current);
    cancelLogin();
    signingRef.current = false;
    setSigning(false);
    setSession(null);
    clearLoginSession();
    setError("");
    toast.dismiss(LOGIN_TOAST_ID);
  }
  return {
    address, isConnected, walletConnecting, isLoggedIn, busy: signing || restoring || awaitingConnection, signing, restoring,
    phase, error, login, logout, session: isLoggedIn ? session : null,
  };
}

export type DemoLogin = ReturnType<typeof useDemoLogin>;
