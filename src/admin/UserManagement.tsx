import { useState } from "react";
import { adminRoles, type AdminProfile, type AdminRole } from "./auth-profile";
import { adminRequest } from "./live-services";
import { isLocalStaging } from "./services";
import { ErrorText, Field, Heading, Load, Panel, Table } from "./ui";
import { useLoad, useToast } from "./ui-state";

function RoleSelect({ role, change }: { role: AdminRole; change: (role: AdminRole) => void }) {
  return <select aria-label="Role" value={role} onChange={event => change(event.target.value as AdminRole)}>
    {adminRoles.map(value => <option key={value}>{value}</option>)}
  </select>;
}

interface IssuedReset { email: string; resetCode: string; expiresAt: string }

function UserRow({ user, refresh, showReset }: {
  user: AdminProfile; refresh: () => void; showReset: (reset: IssuedReset) => void;
}) {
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
    {!isLocalStaging && <button type="button" disabled={pending || !user.active} onClick={async () => {
      setError("");
      setPending(true);
      const result = await adminRequest<Omit<IssuedReset, "email">>("issuePasswordReset", { id: user.id, revision: user.revision });
      setPending(false);
      if (!result.ok) { setError(result.error.message); return; }
      showReset({ ...result.data, email: user.email });
      refresh();
    }}>Issue reset code</button>}
  </td></tr>;
}

export function UserManagement() {
  const [role, setRole] = useState<AdminRole>("STAFF");
  const [active, setActive] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [reset, showReset] = useState<IssuedReset | null>(null);
  const state = useLoad(() => adminRequest<AdminProfile[]>("listUsers"), "users");
  const toast = useToast();
  return <><Heading title="User management"/>
    {reset && <Panel title="One-time reset code">
      <div className="ad-form">
        <p>Share this privately with {reset.email}. It expires at {new Date(reset.expiresAt).toLocaleTimeString()}.</p>
        <Field label="Reset code"><input readOnly value={reset.resetCode} onFocus={event => event.currentTarget.select()}/></Field>
        <button type="button" onClick={() => showReset(null)}>Hide reset code</button>
      </div>
    </Panel>}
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
        <UserRow key={user.id + ":" + user.revision} user={user} refresh={state.refresh} showReset={showReset}/>
      )}</Table>
    }</Load></Panel>
  </>;
}
