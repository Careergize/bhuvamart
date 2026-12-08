import { useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { adminRequest } from "./live-services";
import type { AdminProfile } from "./auth-profile";
import { ErrorText } from "./ui";

interface GoogleIdentity {
  initialize(options: { client_id: string; nonce: string; callback: (value: { credential: string }) => void }): void;
  renderButton(element: HTMLElement, options: { theme: "outline"; size: "large" }): void;
}

let googleScript: Promise<GoogleIdentity> | undefined;
function loadGoogleIdentity() {
  if (!googleScript) {
    googleScript = new Promise<GoogleIdentity>((resolve, reject) => {
      const script = document.createElement("script");
      const timer = window.setTimeout(() => fail(), 15000);
      function fail() {
        window.clearTimeout(timer);
        script.remove();
        reject(new Error("Google sign-in is unavailable."));
      }
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.onload = () => {
        window.clearTimeout(timer);
        const google = (window as Window & { google?: { accounts: { id: GoogleIdentity } } }).google;
        if (google?.accounts.id) resolve(google.accounts.id);
        else fail();
      };
      script.onerror = fail;
      document.head.append(script);
    }).catch(error => { googleScript = undefined; throw error; });
  }
  return googleScript;
}

export function GoogleLogin({ enter, expired }: { enter: (profile: AdminProfile) => void; expired: boolean }) {
  const button = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let submitting = false;
    const element = button.current;
    const timer = window.setTimeout(async () => {
      try {
        const google = await loadGoogleIdentity();
        if (cancelled) return;
        const challenge = await adminRequest<{ clientId: string; nonce: string }>("loginChallenge");
        if (cancelled || !element) return;
        if (!challenge.ok) { setError(challenge.error.message); return; }
        google.initialize({
          client_id: challenge.data.clientId, nonce: challenge.data.nonce,
          callback: async ({ credential }) => {
            if (cancelled || submitting) return;
            submitting = true;
            setPending(true);
            const result = await adminRequest<AdminProfile>("login", { credential });
            if (cancelled) return;
            setPending(false);
            if (result.ok) enter(result.data);
            else setError(result.error.message);
          },
        });
        google.renderButton(element, { theme: "outline", size: "large" });
      } catch {
        if (!cancelled) setError("Google sign-in is unavailable.");
      }
    }, 0);
    return () => { cancelled = true; window.clearTimeout(timer); element?.replaceChildren(); };
  }, [attempt, enter]);

  return <main className="ad-login ad"><section className="ad-panel">
    <div className="ad-login-mark">B</div><h1>Administrator access</h1>
    <p>{expired ? "Your session ended. Sign in again to continue." : "Sign in with your BhuvaMart Google account."}</p>
    <div ref={button} hidden={Boolean(error) || pending} />
    {pending && <p role="status">Signing in…</p>}
    <ErrorText message={error}/>
    {error && <button onClick={() => { setError(""); setAttempt(value => value + 1); }}>Retry sign-in</button>}
    <a href="/">View storefront <ArrowUpRight size={15}/></a>
  </section></main>;
}
