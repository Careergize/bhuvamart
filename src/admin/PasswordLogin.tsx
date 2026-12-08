import { useState } from "react";
import { adminRequest } from "./live-services";
import type { AdminProfile } from "./auth-profile";
import { ErrorText } from "./ui";
import { LoginLayout } from "./LoginLayout";
import { GoogleLogin } from "./GoogleLogin";

export function PasswordLogin({ enter, expired }: { enter: (profile: AdminProfile) => void; expired: boolean }) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  return <LoginLayout title="Administrator access" description={expired
    ? "Your session ended. Sign in again to continue."
    : "Sign in to the BhuvaMart dashboard."}>
    {import.meta.env.PROD && <GoogleLogin enter={enter} />}
    <form className="ad-login-form ad-stack" method="post" onSubmit={async event => {
      event.preventDefault();
      if (pending) return;
      const form = event.currentTarget;
      const fields = new FormData(form);
      setError("");
      setPending(true);
      const result = await adminRequest<AdminProfile>("passwordLogin", {
        username: fields.get("username"), password: fields.get("password"),
      });
      setPending(false);
      if (result.ok) { form.reset(); enter(result.data); }
      else setError(result.error.message);
    }}>
      <label className="ad-field"><span>Username</span><input name="username" autoComplete="username" autoCapitalize="none" required maxLength={64} /></label>
      <label className="ad-field"><span>Password</span><input name="password" type="password" autoComplete="current-password" required maxLength={128} /></label>
      <ErrorText message={error} />
      <button className="ad-primary" type="submit" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
    </form>
  </LoginLayout>;
}
