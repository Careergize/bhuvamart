import { useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useCart } from "../context/useCart";
import { commerceRequest, isQuote, isReceipt, type Quote, type ReceiptTotals } from "./api";
import { useCatalogue } from "./useCatalogue";

const fields = [
  { name: "name", label: "Full name", autoComplete: "name", maxLength: 100 },
  { name: "phone", label: "Mobile number", autoComplete: "tel-national", maxLength: 10, pattern: "[6-9][0-9]{9}" },
  { name: "email", label: "Email (optional)", autoComplete: "email", maxLength: 160, type: "email" },
  { name: "address", label: "Street address", autoComplete: "street-address", maxLength: 300 },
  { name: "city", label: "City", autoComplete: "address-level2", maxLength: 80 },
  { name: "state", label: "State", autoComplete: "address-level1", maxLength: 80 },
  { name: "pincode", label: "PIN code", autoComplete: "postal-code", maxLength: 6, pattern: "[1-9][0-9]{5}" },
];

const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
async function submissionKey(payload: object) {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const slot = "bhuva-order:" + Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
  let key = crypto.randomUUID();
  try {
    const saved = sessionStorage.getItem(slot);
    if (saved && /^[\da-f-]{36}$/i.test(saved)) key = saved as typeof key;
    sessionStorage.setItem(slot, key);
  } catch { /* The mounted checkout retains the key if storage is disabled. */ }
  return { key, slot };
}

const button = "rounded-full bg-slate-900 px-6 py-3 text-sm font-bold text-white disabled:opacity-50";

function Totals({ data }: { data: ReceiptTotals }) {
  return <div className="space-y-2 text-sm">
    {data.items.map(line => <p key={line.productId}>{line.name} × {line.quantity}</p>)}
    <p>Subtotal {rupees.format(data.subtotal / 100)}</p>
    <p>Shipping {rupees.format(data.shipping / 100)}</p>
    {!!data.discount && <p>Discount {rupees.format(data.discount / 100)}</p>}
    <p className="text-base font-bold">Total {rupees.format(data.total / 100)}</p>
  </div>;
}

export function LiveCheckout() {
  const { cart, clearCart } = useCart();
  const { data, loading } = useCatalogue();
  const navigate = useNavigate();
  const [quote, setQuote] = useState<Quote>();
  const [coupon, setCoupon] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(false);
  const inflight = useRef(false);
  const submission = useRef<{ input: object; slot: string }>(undefined);
  const items = cart.flatMap(line => line.backendId ? [{ productId: line.backendId, quantity: line.quantity }] : []);
  const cartSignature = JSON.stringify(items);
  const [quotedCart, setQuotedCart] = useState("");
  const currentQuote = quotedCart === cartSignature ? quote : undefined;
  const canOrder = data?.settings.open && data.settings.cod && data.orderSubmissionEnabled;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inflight.current || !items.length || items.length !== cart.length) return;
    const form = new FormData(event.currentTarget);
    inflight.current = true;
    setBusy(true);
    setError("");
    try {
      if (!currentQuote && !submission.current) {
        const input = { items, ...(coupon.trim() && { couponCode: coupon.trim() }) };
        setQuote(await commerceRequest(coupon.trim() ? "coupon" : "quote", isQuote, input));
        setQuotedCart(cartSignature);
        return;
      }
      if (!canOrder) return;
      if (!submission.current && currentQuote) {
        const customer = Object.fromEntries(fields.map(({ name }) => [name, String(form.get(name) || "").trim()]));
        const payload = {
          items, customer, paymentMethod: "cod",
          total: currentQuote.total, token: currentQuote.token, couponCode: currentQuote.couponCode,
        };
        const { key, slot } = await submissionKey(payload);
        submission.current = { input: { key, ...payload }, slot };
      }
      if (!submission.current) return;
      const receipt = await commerceRequest("order", isReceipt, submission.current.input);
      try { sessionStorage.removeItem(submission.current.slot); } catch { /* Storage may be disabled. */ }
      clearCart();
      navigate("/order-success", { replace: true, state: receipt });
    } catch (failure) {
      const status = failure && typeof failure === "object" && "status" in failure ? failure.status : null;
      const uncertain = !!submission.current && (typeof status !== "number" || status >= 500 || status === 429 || status < 400);
      setRetry(uncertain);
      if (!uncertain && submission.current) {
        submission.current = undefined;
        setQuote(undefined);
      }
      setError(uncertain
        ? "The order result is pending. Retry on this page to check the same submission."
        : failure instanceof Error ? failure.message : "Checkout is temporarily unavailable.");
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  return <section className="mx-auto max-w-4xl space-y-5 px-4 py-8">
    <Link to="/cart" className="text-sm font-bold">Back to Bag</Link>
    <h1 className="text-2xl font-extrabold">Express Checkout</h1>
    {loading ? <p role="status">Loading checkout…</p> : !cart.length ? <p>Your cart is empty.</p>
      : !data ? <p role="alert">Checkout is temporarily unavailable.</p>
      : items.length !== cart.length ? <p role="alert">Remove unavailable items from your bag before continuing.</p>
      : <form onSubmit={submit} className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6">
        <label className="block text-sm font-semibold">Coupon code
          <input className="ml-3 rounded-xl border border-slate-300 p-2" value={coupon} maxLength={32}
            disabled={busy || retry} onChange={event => { setCoupon(event.target.value); setQuote(undefined); }} />
        </label>
        {currentQuote && <Totals data={currentQuote} />}
        {currentQuote && canOrder && <>
          <h2 className="font-bold">Cash on delivery</h2>
          <fieldset disabled={busy || retry} className="grid gap-3 sm:grid-cols-2">
            {fields.map(({ name, label, ...props }) => <label key={name} className="text-sm font-semibold">
              {label}
              <input {...props} name={name} required={name !== "email"} className="mt-1 block w-full rounded-xl border border-slate-300 p-2" />
            </label>)}
          </fieldset>
        </>}
        {!canOrder && <p>Order submission is currently closed.</p>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button className={button} disabled={busy || (!!currentQuote && !canOrder)}>
          {busy ? "Please wait…" : retry ? "Retry order confirmation" : currentQuote ? "Place COD order" : "Review cart total"}
        </button>
      </form>}
  </section>;
}

export function LiveOrderConfirmation() {
  const { state } = useLocation();
  return <section className="mx-auto max-w-4xl space-y-5 px-4 py-8">
    {isReceipt(state) ? <>
      <h1 className="text-2xl font-extrabold">Order received</h1>
      <p>Order reference <strong>{state.orderId}</strong></p>
      <p>Payment due on delivery</p>
      <Totals data={state} />
    </> : <h1 className="text-2xl font-extrabold">No order confirmation available</h1>}
    <Link to="/" className="text-sm font-bold">Continue shopping</Link>
  </section>;
}
