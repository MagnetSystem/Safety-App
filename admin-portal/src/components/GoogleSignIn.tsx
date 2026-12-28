import { useEffect, useRef, useState } from "react";

interface GoogleId {
  initialize(options: { client_id: string; callback: (response: { credential: string }) => void }): void;
  renderButton(parent: HTMLElement, options: Record<string, string | number>): void;
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

const CLIENT_ID: string | undefined = import.meta.env.VITE_GOOGLE_CLIENT_ID;
const SCRIPT = "https://accounts.google.com/gsi/client";

let loading: Promise<GoogleId> | null = null;
function loadGoogle(): Promise<GoogleId> {
  loading ??= new Promise<GoogleId>((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => {
      loading = null;
      script.remove();
      reject(new Error("Google sign-in did not load."));
    };
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => (window.google ? resolve(window.google.accounts.id) : fail());
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return loading;
}

/** Google's own button. Shows nothing until VITE_GOOGLE_CLIENT_ID is set, or if Google can't be reached. */
export default function GoogleSignIn({ onToken }: { onToken: (idToken: string) => void }) {
  const holder = useRef<HTMLDivElement>(null);
  const latest = useRef(onToken);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    latest.current = onToken;
  }, [onToken]);

  useEffect(() => {
    if (!CLIENT_ID) return;
    let cancelled = false;
    loadGoogle()
      .then((google) => {
        const parent = holder.current;
        if (cancelled || !parent) return;
        google.initialize({ client_id: CLIENT_ID, callback: ({ credential }) => latest.current(credential) });
        parent.replaceChildren();
        const width = Math.min(400, Math.max(200, parent.clientWidth));
        google.renderButton(parent, { theme: "outline", size: "large", text: "continue_with", width });
        setReady(true);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  if (!CLIENT_ID) return null;
  return (
    <div className={ready ? "mt-5" : undefined}>
      {ready && (
        <div className="flex items-center gap-3 mb-5 text-xs text-muted-foreground">
          <span className="h-px flex-1 bg-border" />
          or
          <span className="h-px flex-1 bg-border" />
        </div>
      )}
      <div ref={holder} className="flex justify-center" />
    </div>
  );
}
