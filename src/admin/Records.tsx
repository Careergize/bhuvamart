import { OrderEditorFields } from "./OrderEditorFields";
import { useAdminProfile } from "./auth-profile";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Image as ImageIcon } from "lucide-react";
import { CatalogueFields } from "./Catalogue";
import { OrderTable } from "./Dashboard";
import { blankProduct, money, orderTotal, payments, readableDate, statuses, subtotal, transitions, type Fulfilment, type Order, type OrderUpdate, type Payment, type Product } from "./model";
import { isLiveAdmin, isLocalStaging, services, validImage } from "./services";
import { Badge, Confirm, ErrorText, Field, Heading, Load, Pager, Panel, Table } from "./ui";
import { csv, useLoad, useToast } from "./ui-state";

export function Orders() {
  const staff = useAdminProfile()?.role === "STAFF";
  const [search, setSearch] = useState("");
  const [fulfilment, setFulfilment] = useState<Fulfilment | "">("");
  const [payment, setPayment] = useState<Payment | "">("");
  const [deletedSearch, setDeletedSearch] = useState("");
  const [deletedPage, setDeletedPage] = useState(1);
  const [restoring, setRestoring] = useState("");
  const [page, setPage] = useState(1);
  const toast = useToast();
  const query = { search, deleted: false, fulfilment: fulfilment || undefined, payment: payment || undefined, page };
  const state = useLoad(() => services.orders.list(query), JSON.stringify(query), isLiveAdmin ? 30000 : 0);
  const deletedQuery = { deleted: true, search: deletedSearch, page: deletedPage };
  const deletedState = useLoad(() => services.orders.list(deletedQuery), JSON.stringify(deletedQuery), isLiveAdmin ? 30000 : 0);
  function refresh() { state.refresh(); deletedState.refresh(); }
  async function restore(order: Order) {
    if (restoring) return;
    setRestoring(order.id);
    const result = await services.orders.restore(order.id, order.version || 0);
    setRestoring("");
    if (result.ok === false) return toast(result.error.message);
    toast("Order restored");
    setDeletedPage(1);
    refresh();
  }
  async function exportOrders() {
    const result = await services.orders.export(query);
    if (result.ok === false) return toast(result.error.message);
    csv("bhuvamart-orders.csv", [["Order ID", "Date", "Customer", "Total", "Payment method", "Payment status", "Fulfilment"], ...result.data.map(order => [order.id, order.date, order.customer.name, orderTotal(order), order.method, order.payment, order.fulfilment])]);
  }
  return <><Heading title="Orders" description="Razorpay and cash-on-delivery orders. Updates every 30 seconds while this page is open."><button onClick={refresh}>Refresh orders</button>{!staff && <button onClick={exportOrders}>Export CSV</button>}</Heading>
    <Panel title="Current orders"><div className="ad-toolbar"><input aria-label="Search orders" placeholder="Search orders" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }}/>
      <select aria-label="Fulfilment status" value={fulfilment} onChange={event => { setFulfilment(event.target.value as Fulfilment | ""); setPage(1); }}><option value="">All fulfilment statuses</option>{statuses.map(status => <option key={status}>{status}</option>)}</select>
      <select aria-label="Payment status" value={payment} onChange={event => { setPayment(event.target.value as Payment | ""); setPage(1); }}><option value="">All payment statuses</option>{payments.map(status => <option key={status}>{status}</option>)}</select>
    </div><Load state={state}>{data => <><OrderTable orders={data.items}/><Pager data={data} change={setPage}/></>}</Load></Panel>
    <Panel title="Deleted orders"><div className="ad-toolbar"><input aria-label="Search deleted orders" placeholder="Search deleted orders" value={deletedSearch} onChange={event => { setDeletedSearch(event.target.value); setDeletedPage(1); }}/></div>
      <Load state={deletedState}>{data => <>
        <Table headings={["Order ID", "Customer", "Total amount", "Payment status", "Deleted on", "Actions"]}>
          {data.items.length ? data.items.map(order => <tr key={order.id}>
            <td><Link to={"/admin/orders/" + order.id}>#{order.id}</Link></td><td>{order.customer.name}</td>
            <td>{money(orderTotal(order))}</td><td><Badge>{order.payment}</Badge></td><td>{order.archivedAt ? new Date(order.archivedAt).toLocaleString("en-IN") : "—"}</td>
            <td><div className="ad-actions"><Link to={"/admin/orders/" + order.id}>View order</Link>{!staff && !isLocalStaging && <button disabled={Boolean(restoring)} onClick={() => restore(order)} aria-label={"Restore order #" + order.id}>{restoring === order.id ? "Restoring…" : "Restore"}</button>}</div></td>
          </tr>) : <tr><td colSpan={6} className="ad-empty">{deletedSearch ? "No deleted orders match your search." : "No deleted orders."}</td></tr>}
        </Table><Pager data={data} change={setDeletedPage}/>
      </>}</Load>
    </Panel>
  </>;
}
function OrderForm({ order, saved }: { order: Order; saved: () => void }) {
  const [form, setForm] = useState<OrderUpdate>({ notes: order.notes, tracking: order.tracking, courier: order.courier, fulfilment: order.fulfilment, version: order.version, restoreStock: false,
    delivery: order.delivery || { ...order.customer, address: order.address, city: "", state: "", pincode: "" }, items: order.items.map(item => ({ ...item })), shipping: order.shipping, discount: order.discount || 0 });
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);
  const toast = useToast();
  async function save() {
    setConfirm(false);
    if (pending) return;
    setPending(true);
    const result = await services.orders.update(order.id, form);
    setPending(false);
    if (result.ok === false) return setError(result.error.message);
    toast("Order updated");
    saved();
  }
  return <Panel title="Edit order"><form className="ad-form" onSubmit={event => {
    event.preventDefault();
    setConfirm(true);
  }}>
    <fieldset disabled={pending} className="ad-form">
    <OrderEditorFields order={order} form={form} change={setForm}/>
    <Field label="Fulfilment status"><select value={form.fulfilment} onChange={event => setForm({ ...form, fulfilment: event.target.value as Fulfilment })}>{[order.fulfilment, ...transitions[order.fulfilment]].map(status => <option key={status}>{status}</option>)}</select></Field>
    {isLiveAdmin && form.fulfilment === "Returned" && order.fulfilment !== "Returned" && <label className="ad-check"><input type="checkbox" checked={form.restoreStock} onChange={event => setForm({ ...form, restoreStock: event.target.checked })}/>Restock items physically received</label>}
    <Field label="Courier name"><input value={form.courier} onChange={event => setForm({ ...form, courier: event.target.value })}/></Field>
    <Field label="Tracking number"><input value={form.tracking} onChange={event => setForm({ ...form, tracking: event.target.value })}/></Field>
    <Field label="Internal notes"><textarea value={form.notes} onChange={event => setForm({ ...form, notes: event.target.value })}/></Field>
    <ErrorText message={error}/><div><button className="ad-primary" disabled={pending}>{pending ? "Saving…" : "Save order"}</button></div></fieldset>
  </form>{confirm && <Confirm question={"Save changes to order #" + order.id + "? Quantities update stock automatically."} action={save} close={() => setConfirm(false)}/>}</Panel>;
}
function OrderDeletion({ order, saved }: { order: Order; saved: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const toast = useToast();
  async function submit() {
    if (pending) return;
    setConfirm(false); setPending(true); setError("");
    const result = await services.orders[order.archivedAt ? "restore" : "archive"](order.id, order.version || 0);
    setPending(false);
    if (result.ok === false) return setError(result.error.message);
    toast(order.archivedAt ? "Order restored" : "Order moved to Deleted orders");
    if (order.archivedAt) saved(); else navigate("/admin/orders");
  }
  return <Panel title={order.archivedAt ? "Restore order" : "Delete order"}><div className="ad-form">
    <p>Deleted orders can be restored from the order list. Deleting an order does not cancel delivery, refund payment, or change stock.</p>
    <ErrorText message={error}/><button disabled={pending} onClick={() => setConfirm(true)}>{pending ? "Saving…" : order.archivedAt ? "Restore order" : "Delete order"}</button>
    {confirm && <Confirm question={order.archivedAt ? "Restore this order?" : "Move this order to Deleted orders? Payments, delivery and stock stay unchanged."} action={submit} close={() => setConfirm(false)}/>}
  </div></Panel>;
}
function CodReconciliation({ order, saved }: { order: Order; saved: () => void }) {
  const [evidence, setEvidence] = useState("");
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);
  const toast = useToast();
  const status = order.payment === "Pending" && order.fulfilment === "Delivered" ? "Paid"
    : order.payment === "Paid" && order.fulfilment === "Returned" ? "Refunded" : null;
  const record = services.orders.recordCod;
  if (!record || !status || order.method !== "COD") return null;
  const title = status === "Paid" ? "Record COD collection" : "Record COD refund";
  async function reconcile() {
    setConfirm(false);
    if (!record || !status || pending) return;
    setPending(true);
    const result = await record({ id: order.id, version: order.version ?? 0, status,
      amountPaise: Math.round(orderTotal(order) * 100), evidence });
    setPending(false);
    if (result.ok === false) return setError(result.error.message);
    toast("COD evidence recorded");
    saved();
  }
  return <Panel title={title}><form className="ad-form" onSubmit={event => { event.preventDefault(); setConfirm(true); }}>
    <p>Record {money(orderTotal(order))} using the reference from the confirmed settlement or refund.</p>
    <Field label="Evidence reference"><input value={evidence} maxLength={120} required onChange={event => setEvidence(event.target.value)}/></Field>
    <ErrorText message={error}/><div><button className="ad-primary" disabled={pending}>{title}</button></div>
  </form>{confirm && <Confirm question={title + "?"} action={reconcile} close={() => setConfirm(false)}/>}</Panel>;
}
export function OrderDetail() {
  const staff = useAdminProfile()?.role === "STAFF";
  const { id = "" } = useParams();
  const state = useLoad(() => services.orders.get(id), id);
  return <><Heading title={"Order #" + id}><Link className="ad-button" to="/admin/orders">Back to orders</Link></Heading>
    <Load state={state}>{order => <div className="ad-split">
      <div className="ad-stack"><Panel title="Ordered products"><Table headings={["Product", "Quantity", "Unit price"]}>{order.items.map(item => <tr key={item.productId}><td>{item.name}</td><td>{item.quantity}</td><td>{money(item.price)}</td></tr>)}</Table>
        <dl className="ad-details"><dt>Subtotal</dt><dd>{money(subtotal(order))}</dd><dt>Shipping</dt><dd>{money(order.shipping)}</dd>{Boolean(order.discount) && <><dt>Discount</dt><dd>{money(order.discount ?? 0)}</dd></>}<dt>Total</dt><dd>{money(orderTotal(order))}</dd><dt>Payment</dt><dd>{isLiveAdmin && order.method === "Online" ? "Razorpay" : order.method} · <Badge>{order.payment}</Badge></dd></dl>
      </Panel>{order.archivedAt ? <Panel title="Deleted order"><p>This order is in Deleted orders. Restore it to make changes.</p></Panel> : isLocalStaging ? <Panel title="Fulfilment"><p>{order.fulfilment} · Read-only in local staging</p></Panel> : <OrderForm key={order.id + ":" + order.version} order={order} saved={state.refresh}/>}
      {isLiveAdmin && !isLocalStaging && !order.archivedAt && <CodReconciliation order={order} saved={state.refresh}/>}</div>
      <div className="ad-stack"><Panel title="Customer"><dl className="ad-details"><dt>Name</dt><dd>{staff ? order.customer.name : <Link to={"/admin/customers/" + order.customer.id}>{order.customer.name}</Link>}</dd><dt>Email</dt><dd>{order.customer.email}</dd><dt>Phone</dt><dd>{order.customer.phone}</dd><dt>Delivery address</dt><dd>{order.address}</dd></dl></Panel>
      {!staff && !isLocalStaging && <OrderDeletion order={order} saved={state.refresh}/>}
      <Panel title="Fulfilment timeline"><ol className="ad-timeline">{order.timeline.slice().reverse().map(entry => <li key={entry.status}><strong>{entry.status}</strong><time dateTime={entry.date}>{new Date(entry.date).toLocaleString("en-IN")}</time></li>)}</ol></Panel></div>
    </div>}</Load></>;
}
function Thumbnail({ product }: { product: Product }) {
  return product.images[0] ? <img className="ad-thumb" src={product.images[0]} alt=""/> : <span className="ad-thumb" aria-hidden="true"><ImageIcon size={17}/></span>;
}
export function Products() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [archive, setArchive] = useState<Product>();
  const state = useLoad(() => services.products.list({ search, page }), JSON.stringify([search, page]));
  const toast = useToast();
  async function update(product: Product, action: "archive" | "duplicate") {
    setArchive(undefined);
    const result = await services.products[action](product.id);
    toast(result.ok === false ? result.error.message : action === "archive" ? "Product archived" : "Draft copy created");
    if (result.ok) state.refresh();
  }
  return <><Heading title="Products" description={isLiveAdmin ? "Manage your store catalogue." : "Manage the admin demo catalogue."}><Link className="ad-button ad-primary" to="/admin/products/new">Add product</Link></Heading>
    <Panel><div className="ad-toolbar"><input aria-label="Search products" placeholder="Search products" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }}/></div>
      <Load state={state}>{data => <><Table headings={["Product", "SKU", "Category", "Selling price", "MRP", "Stock", "Publication", "Actions"]} empty={!data.items.length}>{data.items.map(product => <tr key={product.id}>
        <td><div className="ad-product"><Thumbnail product={product}/><Link to={"/admin/products/" + product.id + "/edit"}>{product.name}</Link></div></td><td>{product.sku}</td><td>{product.category}</td><td>{money(product.price)}</td><td>{money(product.mrp)}</td><td>{product.stock}</td><td><Badge>{product.status}</Badge></td>
        <td><div className="ad-actions"><Link to={"/admin/products/" + product.id + "/edit"}>Edit</Link><button className="ad-plain" onClick={() => update(product, "duplicate")}>Duplicate</button>{product.status !== "Archived" && <button className="ad-plain" onClick={() => setArchive(product)}>Archive</button>}</div></td>
      </tr>)}</Table><Pager data={data} change={setPage}/></>}</Load>
    </Panel>{archive && <Confirm question={"Archive " + archive.name + "?"} action={() => update(archive, "archive")} close={() => setArchive(undefined)}/>}</>;
}
const textFields = [
  ["name", "Product name", true], ["slug", "URL slug", true], ["sku", "SKU", true], ["category", "Category", true],
  ["weight", "Weight", false], ["dimensions", "Dimensions", false], ["seoTitle", "SEO title", false],
] as const;
const longFields = [["summary", "Short description", true], ["description", "Detailed description", true], ["specifications", "Specifications", false], ["seoDescription", "SEO description", false]] as const;
function ProductForm({ initial }: { initial: Product }) {
  const staff = useAdminProfile()?.role === "STAFF";
  const [product, setProduct] = useState(initial);
  const [images, setImages] = useState(initial.images.join("\n"));
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(false);
  const navigate = useNavigate();
  const toast = useToast();
  const urls = images.split("\n").map(item => item.trim()).filter(Boolean);
  const discount = product.mrp ? Math.max(0, Math.round((1 - product.price / product.mrp) * 100)) : 0;
  return <><Heading title={initial.id ? "Edit product" : "Add product"}><Link className="ad-button" to="/admin/products">Back to products</Link></Heading>
    <div className="ad-split"><Panel title="Product details"><form className="ad-form" onSubmit={async event => {
      event.preventDefault();
      const result = await services.products.save({ ...product, images: urls });
      if (result.ok === false) return setError(result.error.message);
      toast("Product saved");
      navigate("/admin/products");
    }}>
      <div className="ad-fields">{textFields.map(([key, label, required]) => <Field key={key} label={label}><input required={required} readOnly={key === "category" && Boolean(product.details?.categoryId)} value={product[key]} onChange={event => {
        const value = event.target.value;
        const slug = (name: string) => name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        setProduct({ ...product, ...(key === "name" && (!product.slug || (!initial.id && product.slug === slug(product.name))) ? { slug: slug(value) } : {}), [key]: value });
      }}/></Field>)}
      {([["price", "Selling price"], ["mrp", "MRP"], ["stock", "Stock quantity"], ["threshold", "Low-stock threshold"]] as const).map(([key, label]) =>
        <Field key={key} label={label}><input type="number" required min="0" readOnly={staff && (key === "price" || key === "mrp")} step={key === "price" || key === "mrp" ? ".01" : "1"} value={product[key]} onChange={event => setProduct({ ...product, [key]: event.target.valueAsNumber })}/></Field>)}
      <Field label="Publication status"><select value={product.status} onChange={event => setProduct({ ...product, status: event.target.value as Product["status"] })}><option>Draft</option><option disabled={staff && !initial.price && initial.status !== "Active"}>Active</option>{initial.status === "Archived" && <option>Archived</option>}</select></Field></div>
      {longFields.map(([key, label, required]) => <Field key={key} label={label}><textarea required={required} value={product[key]} onChange={event => setProduct({ ...product, [key]: event.target.value })}/></Field>)}
      <Field label="Product image URLs (one per line)"><textarea value={images} onChange={event => setImages(event.target.value)}/></Field>
      <CatalogueFields details={product.details || {}} change={details => setProduct({ ...product, details })}
        setCategory={category => setProduct({ ...product, category: category?.name || product.category,
          details: { ...product.details, categoryId: category?.id || "", subcategoryId: "" } })} />
      <ErrorText message={error}/><div className="ad-actions"><button className="ad-primary">Save product</button><button type="button" onClick={() => setPreview(value => !value)}>{preview ? "Hide preview" : "Preview product"}</button></div>
    </form></Panel><div className="ad-stack"><Panel title="Pricing and images"><div className="ad-form"><p>{discount}% discount</p><div className="ad-actions">{urls.filter(validImage).map((url, index) => <img className="ad-thumb" key={index} src={url} alt={"Product image " + (index + 1)}/>)}</div></div></Panel>
      {preview && <Panel title="Product preview"><div className="ad-form"><Thumbnail product={{ ...product, images: urls.filter(validImage) }}/><strong>{product.name || "Untitled product"}</strong><span>{money(product.price)} · <Badge>{product.status}</Badge></span><p>{product.summary}</p></div></Panel>}</div></div>
  </>;
}
export function ProductEditor({ create = false }: { create?: boolean }) {
  const { id = "" } = useParams();
  const state = useLoad(() => create ? Promise.resolve({ ok: true, data: blankProduct() }) : services.products.get(id), id);
  return create ? <ProductForm key="new" initial={blankProduct()}/> : <Load state={state}>{product => <ProductForm key={product.id} initial={product}/>}</Load>;
}
export function Customers() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const state = useLoad(() => services.customers.list({ search, page }), JSON.stringify([search, page]));
  return <><Heading title="Customers" description={isLiveAdmin ? "Customer records derived from store orders." : "Fictional customer records derived from demo orders."}/><Panel>
    <div className="ad-toolbar"><input aria-label="Search customers" placeholder="Search customers" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }}/></div>
    <Load state={state}>{data => <><Table headings={["Customer", "Phone", "Email", "Orders", "Order value", "Last order"]} empty={!data.items.length}>
    {data.items.map(customer => <tr key={customer.id}><td><Link to={"/admin/customers/" + customer.id}>{customer.name}</Link></td><td>{customer.phone}</td><td>{customer.email}</td><td>{customer.orders.length}</td><td>{money(customer.value)}</td><td>{readableDate(customer.lastOrder)}</td></tr>)}</Table><Pager data={data} change={setPage}/></>}</Load></Panel></>;
}
export function CustomerDetail() {
  const { id = "" } = useParams();
  const state = useLoad(() => services.customers.get(id), id);
  return <Load state={state}>{customer => <><Heading title={customer.name}><Link className="ad-button" to="/admin/customers">Back to customers</Link></Heading>
    <Panel title="Customer information"><dl className="ad-details"><dt>Email</dt><dd>{customer.email}</dd><dt>Phone</dt><dd>{customer.phone}</dd><dt>Orders</dt><dd>{customer.orders.length}</dd><dt>Order value</dt><dd>{money(customer.value)}</dd><dt>Last order</dt><dd>{readableDate(customer.lastOrder)}</dd></dl></Panel>
    <Panel title="Order history"><OrderTable orders={customer.orders}/></Panel></>}</Load>;
}
