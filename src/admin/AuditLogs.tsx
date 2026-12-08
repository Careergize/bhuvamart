import { useState } from "react";
import { adminRequest } from "./live-services";
import type { Page } from "./model";
import { Heading, Load, Pager, Panel, Table } from "./ui";
import { useLoad } from "./ui-state";

interface AuditEvent {
  id: string;
  action: string;
  status: string;
  timestamp: string;
  actor: string;
  target?: string;
  details?: string;
}

export function AuditLogs() {
  const [security, setSecurity] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const state = useLoad(
    () => adminRequest<Page<AuditEvent>>(security ? "listSecurityAuditLogs" : "listAuditLogs", { page, search }),
    JSON.stringify([page, search, security]),
  );
  return <><Heading title="Audit logs" /><Panel>
    <label className="ad-field"><span>Log type</span><select value={security ? "security" : "operations"} onChange={event => { setSecurity(event.target.value === "security"); setPage(1); }}>
      <option value="security">Security</option><option value="operations">Store operations</option>
    </select></label>
    <label className="ad-field"><span>Search audit logs</span>
      <input maxLength={160} value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} />
    </label>
    <Load state={state}>{data => <>
      <Table headings={["Event", "Action", "Status", "Time", "Actor", ...(security ? ["Account", "Details"] : [])]} empty={data.items.length === 0}>
        {data.items.map(event => <tr key={event.id}><td>{event.id}</td><td>{event.action}</td><td>{event.status}</td>
          <td><time dateTime={event.timestamp}>{event.timestamp}</time></td><td>{event.actor || "—"}</td>{security && <><td>{event.target || "—"}</td><td>{event.details || "—"}</td></>}</tr>)}
      </Table>
      <Pager data={data} change={setPage} />
    </>}</Load>
  </Panel></>;
}
