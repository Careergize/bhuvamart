import { useState } from "react";
import { adminRoles, useAdminProfile, type AdminProfile, type AdminRole } from "./auth-profile";
import { adminRequest } from "./live-services";
import { isLocalStaging } from "./services";
import { ErrorText, Field, Heading, Load, Panel, Table } from "./ui";
import { useLoad, useToast } from "./ui-state";

function RoleSelect({ role, change }: { role: AdminRole; change: (role: AdminRole) => void }) {
  return <select aria-label="Role" value={role} onChange={event => change(event.target.value as AdminRole)}>
    {adminRoles.map(value => <option key={value}>{value}</option>)}
  </select>;
}

function UserRow({ user, refresh }: { user: AdminProfile; refresh: () => void }) {
  const [role, setRole] = useState(user.role);
  const [active, setActive] = useState(user.active);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const toast = useToast();
  return <tr><td>{user.email}</td><td><RoleSelect role={role} change={setRole}/></td><td>
    <label><input type="checkbox" checked={active} onChange={event => setActive(event.target.checked)}/> Active</label>
  </td><td><button disabled={pending || (role === user.role && active === user.active)} onClick={async () => {
    setPending(true);
    setError("");
    const result = await adminRequest("updateUser", { id: user.id, role, active, revision: user.revision });
    setPending(false);
    if (!result.ok) { setError(result.error.message); return; }
    toast("Account updated");
    refresh();
  }}>Save</button><ErrorText message={error}/>
    {!isLocalStaging && <details className="ad-stack">
      <summary>{user.username ? "Change sign-in credentials" : "Set sign-in credentials"}</summary>
      <form className="ad-stack" method="post" onSubmit={async event => {
        event.preventDefault();
        if (pending) return;
        const form = event.currentTarget;
        const fields = new FormData(form);
        setError("");
        setPending(true);
        const result = await adminRequest("setUserPassword", {
          id: user.id, revision: user.revision, username: fields.get("username"), password: fields.get("password"),
        });
        setPending(false);
        if (!result.ok) { setError(result.error.message); return; }
        form.reset();
        toast("Sign-in credentials saved");
        refresh();
      }}>
        <Field label="Username"><input name="username" autoComplete="off" defaultValue={user.username} required minLength={3} maxLength={64}/></Field>
        <Field label="New password"><input name="password" autoComplete="new-password" type="password" required minLength={15} maxLength={128}/></Field>
        <button type="submit" disabled={pending}>Save credentials</button>
      </form>
    </details>}
  </td></tr>;
}

export function UserManagement() {
  const profile = useAdminProfile();
  if (profile?.openAccess) return <><Heading title="Users"/><Panel title="Open dashboard"><p>User accounts and sign-in are disabled.</p></Panel></>;
  if (profile?.simpleLogin) return <><Heading title="Users"/><Panel title="Sign-in accounts">
    <p>Edit the Google Sheets Users tab using only username and password columns.</p>
    <p>Every account has full dashboard access. Delete a row to remove access. Changing a password signs out existing sessions.</p>
  </Panel></>;
  return <LegacyUserManagement/>;
}
function LegacyUserManagement() {
  const [role, setRole] = useState<AdminRole>("STAFF");
  const [active, setActive] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const state = useLoad(() => adminRequest<AdminProfile[]>("listUsers"), "users");
  const toast = useToast();
  return <><Heading title="User management"/>
    <Panel title="Provision an admin account">
      <form className="ad-form" onSubmit={async event => {
        event.preventDefault();
        const form = event.currentTarget;
        setPending(true);
        setError("");
        const result = await adminRequest("provisionUser", { email: new FormData(form).get("email"), role, active });
        setPending(false);
        if (!result.ok) { setError(result.error.message); return; }
        form.reset();
        setRole("STAFF");
        setActive(true);
        state.refresh();
        toast("Account provisioned.");
      }}>
        <Field label="Account email"><input name="email" type="email" required maxLength={254}/></Field>
        <Field label="Role"><RoleSelect role={role} change={setRole}/></Field>
        <label><input type="checkbox" checked={active} onChange={event => setActive(event.target.checked)}/> Activate account</label>
        <ErrorText message={error}/><button className="ad-primary" disabled={pending}>Provision account</button>
      </form>
    </Panel>
    <Panel title="Accounts"><Load state={state}>{users =>
      <Table headings={["Email", "Role", "Access", "Actions"]} empty={!users.length}>{users.map(user =>
        <UserRow key={user.id + ":" + user.revision} user={user} refresh={state.refresh}/>
      )}</Table>
    }</Load></Panel>
  </>;
}
