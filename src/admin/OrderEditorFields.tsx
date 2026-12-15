import { useState } from "react";
import { Field } from "./ui";
import { useLoad } from "./ui-state";
import { services } from "./services";
import { money, type Order, type OrderUpdate } from "./model";

export function OrderEditorFields({ order, form, change }: { order: Order; form: OrderUpdate; change: (form: OrderUpdate) => void }) {
  const products = useLoad(() => services.products.list({ size: 100 }), "order-products");
  const catalogue = products.result?.ok ? products.result.data.items : [];
  const [selected, setSelected] = useState("");
  const editable = order.method === "COD" && order.payment === "Pending" && ["Pending", "Confirmed", "Packed"].includes(order.fulfilment);
  const delivery = form.delivery!;
  const items = form.items || order.items;
  const updateItem = (index: number, patch: Partial<Order["items"][number]>) => change({ ...form, items: items.map((item, i) => i === index ? { ...item, ...patch } : item) });
  const total = items.reduce((sum, item) => sum + Math.round(item.price * 100) * item.quantity, 0) / 100 + (form.shipping || 0) - (form.discount || 0);
  return <>
    <h3>Customer & delivery details</h3>
    <div className="ad-fields">{([
      ["name", "Customer name", 100], ["phone", "Mobile number", 18], ["email", "Email", 160],
      ["address", "Street address", 300], ["city", "City", 80], ["state", "State", 80], ["pincode", "PIN code", 6],
    ] as const).map(([key, label, max]) => <Field key={key} label={label}><input required={key !== "email"} maxLength={max}
      type={key === "email" ? "email" : "text"} inputMode={key === "phone" || key === "pincode" ? "numeric" : undefined}
      pattern={key === "pincode" ? "[1-9][0-9]{5}" : undefined} value={delivery[key]}
      onChange={event => change({ ...form, delivery: { ...delivery, [key]: event.target.value } })}/></Field>)}</div>
    <h3>Products & pricing</h3>
    {!editable && <p>Products and amounts can be edited on unshipped, unpaid COD orders. This order’s payment amount is fixed.</p>}
    {items.map((item, index) => <div className="ad-fields" key={item.productId}>
      <Field label="Product"><input readOnly value={item.name}/></Field>
      <Field label={`Quantity for ${item.name}`}><input disabled={!editable} type="number" required min="1" max="999" step="1" value={item.quantity} onChange={event => updateItem(index, { quantity: event.target.valueAsNumber })}/></Field>
      <Field label={`Unit price for ${item.name}`}><input disabled={!editable} type="number" required min="0" step="0.01" value={item.price} onChange={event => updateItem(index, { price: event.target.valueAsNumber })}/></Field>
      {editable && <button type="button" disabled={items.length === 1} onClick={() => change({ ...form, items: items.filter((_, i) => i !== index) })}>Remove {item.name}</button>}
    </div>)}
    {editable && <div className="ad-actions"><select aria-label="Product to add" value={selected} onChange={event => setSelected(event.target.value)}>
      <option value="">Select a product to add</option>{catalogue.filter(product => product.status === "Active" && !items.some(item => item.productId === product.id)).map(product => <option value={product.id} key={product.id}>{product.name} · {money(product.price)}</option>)}
    </select><button type="button" disabled={!selected || items.length >= 20} onClick={() => {
      const product = catalogue.find(product => product.id === selected);
      if (product) change({ ...form, items: [...items, { productId: product.id, name: product.name, quantity: 1, price: product.price }] });
      setSelected("");
    }}>Add product</button>{products.result?.ok === false && <p role="alert">{products.result.error.message}</p>}</div>}
    <div className="ad-fields"><Field label="Shipping charge"><input disabled={!editable} type="number" min="0" step="0.01" required value={form.shipping} onChange={event => change({ ...form, shipping: event.target.valueAsNumber })}/></Field>
      <Field label="Discount"><input disabled={!editable} type="number" min="0" step="0.01" required value={form.discount} onChange={event => change({ ...form, discount: event.target.valueAsNumber })}/></Field></div>
    <p><strong>Updated total: {money(total)}</strong></p>
  </>;
}
