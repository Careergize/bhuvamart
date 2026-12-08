import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { adminRequest } from "./live-services";
import type { AdminProfile } from "./auth-profile";
import { ErrorText } from "./ui";
import { LoginLayout } from "./LoginLayout";

export function PasswordLogin({ enter, expired }: { enter: (profile: AdminProfile) => void; expired: boolean }) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [reset, setReset] = useState(false);
  const [visible, setVisible] = useState(false);
  const [notice, setNotice] = useState("");

  return <LoginLayout title="Administrator access" description={expired
    ? "Your session ended. Sign in again to continue."
    : reset ? "Ask a store owner for a one-time reset code, then enter it here." : "Sign in to the BhuvaMart dashboard."}>
    <form key={reset ? "reset" : "login"} className="ad-login-form ad-stack" method="post" onSubmit={async event => {
      event.preventDefault();
      if (pending) return;
      const form = event.currentTarget;
      const fields = new FormData(form);
      setError("");
      setNotice("");
      setPending(true);
      if (reset) {
        const result = await adminRequest("resetPassword", {
          email: fields.get("email"), password: fields.get("password"), resetCode: fields.get("resetCode"),
        });
        setPending(false);
        if (result.ok) {
          form.reset();
          setVisible(false);
          setReset(false);
          setNotice("Password reset. Sign in with your new password.");
        } else setError(result.error.message);
        return;
      }
      const result = await adminRequest<AdminProfile>("passwordLogin", {
        email: fields.get("email"), password: fields.get("password"),
      });
      setPending(false);
      if (result.ok) { form.reset(); enter(result.data); }
      else setError(result.error.message);
    }}>
      <label className="ad-field"><span>Email</span><input name="email" type="email" autoComplete="username" autoCapitalize="none" required maxLength={254} /></label>
      {reset && <label className="ad-field"><span>Reset code</span><input name="resetCode" autoComplete="off" spellCheck={false} required maxLength={64} /></label>}
      <div className="ad-field">
        <label htmlFor="admin-password">{reset ? "New password" : "Password"}</label>
        <div className="ad-signin-password">
          <input id="admin-password" name="password" type={visible ? "text" : "password"} autoComplete={reset ? "new-password" : "current-password"} required minLength={reset ? 15 : undefined} maxLength={128} />
          <button type="button" aria-label={visible ? "Hide password" : "Show password"} onClick={() => setVisible(value => !value)}>
            {visible ? <EyeOff size={18} aria-hidden="true"/> : <Eye size={18} aria-hidden="true"/>}
          </button>
        </div>
      </div>
      <ErrorText message={error} />
      {notice && <p role="status">{notice}</p>}
      <button className="ad-primary" type="submit" disabled={pending}>{pending ? "Please wait…" : reset ? "Reset password" : "Sign in"}</button>
    </form>
    <button type="button" disabled={pending} onClick={() => {
      setReset(value => !value); setError(""); setNotice(""); setVisible(false);
    }}>{reset ? "Back to sign-in" : "Forgot password?"}</button>
  </LoginLayout>;
}
