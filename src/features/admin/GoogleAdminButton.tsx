import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { ADMIN_GOOGLE_CLIENT_ID, ADMIN_GOOGLE_DOMAIN } from "@/config/admin-google";

interface GoogleIdentity {
  initialize(options: { client_id: string; hd: string; nonce: string; callback: (response: { credential: string }) => void }): void;
  renderButton(parent: HTMLElement, options: { type: "standard"; size: "large"; theme: "filled_blue"; shape: "pill"; width: number }): void;
}

export function GoogleAdminButton({ nonce, onCredential }: { nonce: string; onCredential: (value: string) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const [google, setGoogle] = useState<GoogleIdentity>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const element = container.current;
    if (!google || !element) return;
    let active = true;
    google.initialize({ client_id: ADMIN_GOOGLE_CLIENT_ID, hd: ADMIN_GOOGLE_DOMAIN, nonce,
      callback: ({ credential }) => { if (active && credential) onCredential(credential); } });
    google.renderButton(element, { type: "standard", size: "large", theme: "filled_blue", shape: "pill", width: 216 });
    return () => { active = false; element.replaceChildren(); };
  }, [nonce, google, onCredential]);
  return <>
    <Script src="https://accounts.google.com/gsi/client" strategy="afterInteractive" onReady={() => {
      const identity = (window as Window & { google?: { accounts?: { id?: GoogleIdentity } } }).google?.accounts?.id;
      if (identity) setGoogle(identity); else setFailed(true);
    }} onError={() => setFailed(true)} />
    <div ref={container} className="flex min-h-11 items-center justify-center" hidden={!google || failed} />
    {!google && !failed && <div role="status" aria-label="Loading Google sign-in"><Skeleton className="h-10 w-[216px] rounded-full" /></div>}
    {failed && <p role="alert" className="text-sm text-(--error-text)">Google sign-in couldn’t load. <a className="underline" href="/admin">Reload the page</a></p>}
  </>;
}
