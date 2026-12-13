import { useState } from "react";
import { money, readableDate, relativeDay, type Coupon, type Product, type Settings as StoreSettings, type Integrations } from "./model";
import { isLiveAdmin, isLocalStaging, services } from "./services";
import { Badge, Confirm, ErrorText, Field, Heading, Load, Panel, Table } from "./ui";
import { useLoad, useToast } from "./ui-state";

function Adjustment({ product, close, refresh }: { product: Product; close: () => void; refresh: () => void }) {
  const [error, setError] = useState("");
  const toast = useToast();
  const [pending, setPending] = useState(false);
  return <Panel title={"Adjust stock · " + product.name}><form className="ad-form" onSubmit={async event => {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    const data = new FormData(event.currentTarget);
    const result = await services.inventory.adjust(product.id, Number(data.get("change")), String(data.get("reason")), String(data.get("notes")));
    if (result.ok === false) {
      setPending(false);
      return setError(result.error.message);
    }
    toast("Stock adjusted");
    close();
    refresh();
  }}>
    <div className="ad-fields"><Field label="Quantity change"><input name="change" type="number" step="1" required/></Field><Field label="Adjustment reason"><select name="reason" required><option value="">Select a reason</option><option>Restock</option><option>Stock count</option><option>Damage</option><option>Return</option></select></Field></div>
    <Field label="Notes"><textarea name="notes"/></Field><ErrorText message={error}/><div className="ad-actions"><button className="ad-primary" disabled={pending}>Save adjustment</button><button type="button" disabled={pending} onClick={close}>Cancel</button></div>
  </form></Panel>;
}
export function Inventory() {
  const [adjusting, setAdjusting] = useState<Product>();
  const state = useLoad(services.inventory.list);
  return <><Heading title="Inventory" description="Track stock levels and adjustments."/>
    {adjusting && <Adjustment key={adjusting.id} product={adjusting} close={() => setAdjusting(undefined)} refresh={state.refresh}/>}
    <Load state={state}>{data => <><Panel title="Stock levels"><Table headings={["Product", "SKU", "Available", "Reserved", "Threshold", "Status", "Last updated", "Actions"]} empty={!data.products.length}>
      {data.products.map(product => {
        const available = product.stock - product.reserved;
        return <tr key={product.id}><td>{product.name}</td><td>{product.sku}</td><td>{available}</td><td>{product.reserved}</td><td>{product.threshold}</td><td><Badge>{available === 0 ? "Out of stock" : available <= product.threshold ? "Low stock" : "In stock"}</Badge></td><td>{readableDate(product.updated)}</td><td><button onClick={() => setAdjusting(product)}>Adjust<span className="sr-only"> {product.name}</span></button></td></tr>;
      })}
    </Table></Panel><Panel title="Inventory movements"><Table headings={["Product", "Change", "Reason", "Notes", "Timestamp"]} empty={!data.movements.length}>{data.movements.map(movement => <tr key={movement.id}><td>{data.products.find(product => product.id === movement.productId)?.name ?? movement.productId}</td><td>{movement.change > 0 ? "+" : ""}{movement.change}</td><td>{movement.reason}</td><td>{movement.notes || "—"}</td><td>{new Date(movement.date).toLocaleString("en-IN")}</td></tr>)}</Table></Panel></>}</Load>
  </>;
}
const newCoupon = (): Coupon => ({ id: "", code: "", kind: "Percentage", value: 10, minimum: 0, maximum: 0, start: relativeDay(0), end: relativeDay(30), limit: 100, active: true });
function CouponForm({ initial, close, refresh }: { initial: Coupon; close: () => void; refresh: () => void }) {
  const [coupon, setCoupon] = useState(initial);
  const [error, setError] = useState("");
  const toast = useToast();
  return <Panel title={initial.id ? "Edit coupon" : "Add coupon"}><form className="ad-form" onSubmit={async event => {
    event.preventDefault();
    const result = await services.discounts.save(coupon);
    if (result.ok === false) return setError(result.error.message);
    toast("Coupon saved");
    close();
    refresh();
  }}><div className="ad-fields">
    <Field label="Coupon code"><input required value={coupon.code} onChange={event => setCoupon({ ...coupon, code: event.target.value })}/></Field>
    <Field label="Discount type"><select value={coupon.kind} onChange={event => setCoupon({ ...coupon, kind: event.target.value as Coupon["kind"] })}><option>Percentage</option><option>Fixed</option></select></Field>
    {([["value", "Discount value"], ["minimum", "Minimum order value"], ["maximum", "Maximum discount (0 for no cap)"], ["limit", "Usage limit"]] as const).filter(([key]) => key !== "maximum" || coupon.kind === "Percentage").map(([key, label]) => <Field key={key} label={label}><input type="number" required step={key === "limit" ? "1" : ".01"} min={key === "limit" ? 1 : 0} value={coupon[key]} onChange={event => setCoupon({ ...coupon, [key]: event.target.valueAsNumber })}/></Field>)}
    <Field label="Start date"><input type="date" required value={coupon.start} onChange={event => setCoupon({ ...coupon, start: event.target.value })}/></Field>
    <Field label="Expiry date"><input type="date" required value={coupon.end} onChange={event => setCoupon({ ...coupon, end: event.target.value })}/></Field>
    <label className="ad-check"><input type="checkbox" checked={coupon.active} onChange={event => setCoupon({ ...coupon, active: event.target.checked })}/>Active coupon</label>
    </div><ErrorText message={error}/><div className="ad-actions"><button className="ad-primary">Save coupon</button><button type="button" onClick={close}>Cancel</button></div>
  </form></Panel>;
}
export function Discounts() {
  const [editing, setEditing] = useState<Coupon>();
  const [deleting, setDeleting] = useState<Coupon>();
  const state = useLoad(services.discounts.list);
  const toast = useToast();
  return <><Heading title="Discounts" description={isLiveAdmin ? "Manage store coupon codes." : "Manage coupon codes for the demo store."}><button className="ad-primary" onClick={() => setEditing(newCoupon())}>Add coupon</button></Heading>
    {editing && <CouponForm key={editing.id} initial={editing} close={() => setEditing(undefined)} refresh={state.refresh}/>}
    <Load state={state}>{data => <Panel title="Coupons"><Table headings={["Code", "Discount", "Minimum order", "Maximum discount", "Starts", "Expires", "Usage limit", "Status", "Actions"]} empty={!data.length}>{data.map(coupon => <tr key={coupon.id}>
      <td>{coupon.code}</td><td>{coupon.kind === "Fixed" ? money(coupon.value) : coupon.value + "%"}</td><td>{money(coupon.minimum)}</td><td>{coupon.maximum ? money(coupon.maximum) : "—"}</td><td>{readableDate(coupon.start)}</td><td>{readableDate(coupon.end)}</td><td>{coupon.limit}</td><td><Badge>{coupon.active ? "Active" : "Inactive"}</Badge></td><td><div className="ad-actions"><button onClick={() => setEditing(coupon)}>Edit</button><button onClick={() => setDeleting(coupon)}>Delete</button></div></td>
    </tr>)}</Table></Panel>}</Load>
    {deleting && <Confirm question={"Delete coupon " + deleting.code + "?"} close={() => setDeleting(undefined)} action={async () => {
      const result = await services.discounts.remove(deleting.id);
      setDeleting(undefined);
      if (editing?.id === deleting.id) setEditing(undefined);
      toast(result.ok === false ? result.error.message : "Coupon deleted");
      state.refresh();
    }}/>}
  </>;
}

function SettingsForm({ initial, integrations }: { initial: StoreSettings; integrations: Integrations }) {
  const [form, setForm] = useState(initial);
  const [error, setError] = useState("");
  const toast = useToast();
  function textField(key: keyof StoreSettings, label: string, type = "text") {
    return <Field label={label}><input type={type} required={key === "storeName"} readOnly={isLocalStaging && key === "storeName"} value={String(form[key])} onChange={event => setForm({ ...form, [key]: event.target.value })}/></Field>;
  }
  function numberField(key: "shipping" | "freeShipping", label: string) {
    return <Field label={label}><input type="number" required min="0" step=".01" value={form[key]} onChange={event => setForm({ ...form, [key]: event.target.valueAsNumber })}/></Field>;
  }
  function check(key: keyof StoreSettings, label: string) {
    return <label className="ad-check"><input type="checkbox" disabled={isLocalStaging && (key === "cod" || key === "online" || key === "accepting")} checked={Boolean(form[key])} onChange={event => setForm({ ...form, [key]: event.target.checked })}/>{label}</label>;
  }
  return <form className="ad-stack" onSubmit={async event => {
    event.preventDefault();
    const result = await services.settings.save(form);
    if (result.ok === false) return setError(result.error.message);
    setError("");
    toast("Settings saved");
  }}>
    <Panel title="General"><div className="ad-form ad-fields">{textField("storeName", "Store name")}{textField("businessName", "Business name")}{textField("address", "Business address")}{textField("email", "Support email", "email")}{textField("phone", "Support phone", "tel")}{textField("whatsapp", "WhatsApp number", "tel")}{textField("logo", "Store logo URL")}</div></Panel>
    <Panel title="Shipping"><div className="ad-form ad-fields">{numberField("shipping", "Standard shipping charge")}{numberField("freeShipping", "Free shipping threshold")}{textField("delivery", "Estimated delivery")}{check("shippingEnabled", "Shipping available")}{textField("shippingPolicy", "Shipping policy URL")}{textField("returnPolicy", "Return policy URL")}{textField("privacyPolicy", "Privacy policy URL")}</div></Panel>
    <Panel title="Payments"><div className="ad-form ad-fields">{check("cod", "Enable cash on delivery")}{check("online", "Online payment availability")}</div></Panel>
    <Panel title="Marketing"><div className="ad-form ad-fields">{textField("pixel", "Meta Pixel ID")}{textField("ga4", "GA4 measurement ID")}</div><p className="ad-muted">Meta events run on the storefront after visitors allow marketing. Verify receipt in Meta Events Manager. GA4 is not connected by saving an ID.</p></Panel>
    <Panel title="Store availability"><div className="ad-form ad-fields">{check("maintenance", "Maintenance mode")}{check("accepting", "Accept orders")}{textField("announcement", "Store announcement")}</div></Panel>
    <Panel title="Integration"><dl className="ad-details"><dt>Admin API gateway</dt><dd>{integrations.gateway ? "Connected" : "Not connected"}</dd><dt>Google Apps Script</dt><dd>{integrations.appsScript ? "Connected" : "Not connected"}</dd><dt>Google Sheets</dt><dd>{integrations.sheets ? "Connected" : "Not connected"}</dd><dt>Last synchronization</dt><dd>{integrations.lastSync ?? "Never"}</dd><dt>Backend health</dt><dd>{integrations.healthy ? "Healthy" : "Unavailable"}</dd></dl></Panel>
    <ErrorText message={error}/><div><button className="ad-primary">Save settings</button></div>
  </form>;
}
export function Settings() {
  const state = useLoad(services.settings.get);
  return <><Heading title="Settings" description={isLiveAdmin ? "Configure your store and review connection status." : "Configure the demo store and review connection status."}/><Load state={state}>{data => <SettingsForm initial={data.settings} integrations={data.integrations}/>}</Load></>;
}
