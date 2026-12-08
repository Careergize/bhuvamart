import { useState } from "react";
import { adminRequest } from "./live-services";
import { ErrorText, Field, Heading, Panel } from "./ui";

export function ChangePassword() {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  return <>
    <Heading title="Change password"/>
    <Panel title="Account security">
      <form className="ad-form" method="post" onSubmit={async event => {
        event.preventDefault();
        if (pending) return;
        const fields = new FormData(event.currentTarget);
        setError("");
        setPending(true);
        const result = await adminRequest("changePassword", {
          currentPassword: fields.get("currentPassword"), password: fields.get("password"),
        });
        if (result.ok) { window.location.replace("/admin/login"); return; }
        setPending(false);
        setError(result.error.message);
      }}>
        <p>Changing your password signs you out of all admin sessions.</p>
        <Field label="Current password"><input name="currentPassword" type="password" autoComplete="current-password" required maxLength={128}/></Field>
        <Field label="New password"><input name="password" type="password" autoComplete="new-password" required minLength={15} maxLength={128}/></Field>
        <ErrorText message={error}/>
        <button className="ad-primary" type="submit" disabled={pending}>{pending ? "Saving…" : "Change password"}</button>
      </form>
    </Panel>
  </>;
}
