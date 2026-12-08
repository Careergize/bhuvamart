import { useEffect, useRef, type ReactNode } from "react";
import type { Page } from "./model";
import type { useLoad } from "./ui-state";

export function Load<T>({ state, children }: { state: ReturnType<typeof useLoad<T>>; children: (data: T) => ReactNode }) {
  if (!state.result) return <div className="ad-panel ad-skeleton" aria-busy="true" role="status"><span className="sr-only">Loading…</span><i/><i/><i/></div>;
  if (state.result.ok === false) return <div className="ad-panel"><p role="alert">{state.result.error.message}</p><button onClick={state.refresh}>Retry</button></div>;
  return children(state.result.data);
}
export function Heading({ title, description, children }: { title: string; description?: string; children?: ReactNode }) {
  return <div className="ad-heading"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>{children}</div>;
}
export function Panel({ title, action, children }: { title?: string; action?: ReactNode; children: ReactNode }) {
  return <section className="ad-panel">{title && <header><h2>{title}</h2>{action}</header>}{children}</section>;
}
export function Table({ headings, children, empty }: { headings: string[]; children: ReactNode; empty?: boolean }) {
  return empty ? <p className="ad-empty">No records match this view.</p> : <div className="ad-scroll"><table><thead><tr>{headings.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
}
export function Pager({ data, change }: { data: Page<unknown>; change: (page: number) => void }) {
  return data.total > data.size && <div className="ad-pager"><button disabled={data.page === 1} onClick={() => change(data.page - 1)}>Previous</button><span>Page {data.page} of {Math.ceil(data.total / data.size)}</span><button disabled={data.page * data.size >= data.total} onClick={() => change(data.page + 1)}>Next</button></div>;
}
export function Badge({ children }: { children: string }) {
  return <span className={"ad-badge ad-" + children.toLowerCase().replaceAll(" ", "-")}>{children}</span>;
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="ad-field"><span>{label}</span>{children}</label>;
}
export function ErrorText({ message }: { message: string }) {
  return message && <p className="ad-error" role="alert">{message}</p>;
}
export function Confirm({ question, action, close }: { question: string; action: () => void; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} onCancel={close} className="ad-dialog"><h2>{question}</h2><div className="ad-actions"><button onClick={close} autoFocus>Cancel</button><button className="ad-primary" onClick={action}>Confirm</button></div></dialog>;
}

