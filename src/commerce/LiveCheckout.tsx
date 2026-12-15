import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight, Banknote, Check, CreditCard, PackageCheck, ShieldCheck, X } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useCart } from "../context/useCart";
import { commerceRequest, isPaymentOrder, isQuote, isReceipt, type Quote, type ReceiptTotals } from "./api";
import { loadRazorpay, openRazorpay, type RazorpayResult } from "./razorpay";
import { useCatalogue } from "./useCatalogue";
import { trackMeta } from "./meta-pixel";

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
const pendingCheckoutKey = "bhuva-pending-checkout";
type Submission = { input: Record<string, unknown>; slot: string; customer: Record<string, string>; method: "cod" | "razorpay"; payment?: RazorpayResult };
function savedSubmission(): Submission | undefined {
  try { const saved = JSON.parse(sessionStorage.getItem(pendingCheckoutKey) || "null"); return saved?.input?.key && saved?.slot && saved?.customer && ["cod", "razorpay"].includes(saved.method) ? saved : undefined; }
  catch { return undefined; }
}

function Totals({ data }: { data: ReceiptTotals }) {
  return <div className="space-y-2 text-sm">
    {data.items.map(line => <p key={line.productId}>{line.name} × {line.quantity}</p>)}
    <p>Subtotal {rupees.format(data.subtotal / 100)}</p>
    {!!data.discount && <p>Discount {rupees.format(data.discount / 100)}</p>}
    <p className="text-base font-bold">Total {rupees.format(data.total / 100)}</p>
  </div>;
}

export function LiveCheckout({ embedded = false, onPaymentOpen, onPaymentClose }: { embedded?: boolean; onPaymentOpen?: () => void; onPaymentClose?: () => void }) {
  const { cart, cartTotal, clearCart } = useCart();
  const { data, loading } = useCatalogue();
  const navigate = useNavigate();
  const [quote, setQuote] = useState<Quote>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(() => !!savedSubmission());
  const [restoredCustomer] = useState(() => savedSubmission()?.customer);
  const [method, setMethod] = useState<"cod" | "razorpay">("razorpay");
  const inflight = useRef(false);
  const submission = useRef<Submission | undefined>(savedSubmission());
  const [pendingView, setPendingView] = useState(() => { const saved = savedSubmission(); return saved ? { method: saved.method, confirming: !!saved.payment } : undefined; });
  const items = cart.flatMap(line => line.backendId ? [{ productId: line.backendId, quantity: line.quantity }] : []);
  const cartSignature = JSON.stringify(items);
  const [quotedCart, setQuotedCart] = useState("");
  const currentQuote = quotedCart === cartSignature ? quote : undefined;
  const canOrder = data?.settings.open && (data.settings.cod || data.settings.online) && data.orderSubmissionEnabled;
  const selectedMethod = data?.settings.online ? data.settings.cod ? method : "razorpay" : "cod";
  const checkoutTracked = useRef(false);
  useEffect(() => {
    function trackCheckout() {
      const lines: { productId: string; quantity: number }[] = JSON.parse(cartSignature);
      if (!data || !lines.length || checkoutTracked.current) return;
      checkoutTracked.current = trackMeta("InitiateCheckout", {
        currency: "INR", value: cartTotal, content_type: "product",
        content_ids: lines.map(item => item.productId), num_items: lines.reduce((sum, item) => sum + item.quantity, 0),
      });
    }
    trackCheckout();
    window.addEventListener("bhuvamart:marketing-consent", trackCheckout);
    return () => window.removeEventListener("bhuvamart:marketing-consent", trackCheckout);
  }, [data, cartSignature, cartTotal]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inflight.current || (!submission.current && (!items.length || items.length !== cart.length))) return;
    const form = new FormData(event.currentTarget);
    inflight.current = true;
    setBusy(true);
    setError("");
    try {
      let checkoutQuote = currentQuote;
      if (!checkoutQuote && !submission.current) {
        checkoutQuote = await commerceRequest("quote", isQuote, { items });
        setQuote(checkoutQuote);
        setQuotedCart(cartSignature);
        if (!embedded) return;
        if (checkoutQuote.total !== Math.round(cartTotal * 100)) {
          setError("Your order total changed. Please review the current total above before placing your order.");
          return;
        }
      }
      if (!canOrder && !submission.current) {
        setError("Orders are not being accepted yet. Please contact the store to complete your purchase.");
        return;
      }
      if (!submission.current && checkoutQuote) {
        const customer = Object.fromEntries(fields.map(({ name }) => [name, String(form.get(name) || "").trim()]));
        const payload = {
          items, customer, paymentMethod: selectedMethod,
          total: checkoutQuote.total, token: checkoutQuote.token, couponCode: checkoutQuote.couponCode,
        };
        const { key, slot } = await submissionKey(payload);
        submission.current = { input: { key, ...payload }, slot, customer, method: selectedMethod };
        try { sessionStorage.setItem(pendingCheckoutKey, JSON.stringify(submission.current)); } catch { /* Keep the submission in memory. */ }
      }
      if (!submission.current) return;
      const pending = submission.current;
      let receipt;
      if (pending.method === "razorpay") {
        if (!pending.payment) {
          await loadRazorpay();
          const paymentOrder = await commerceRequest("payment-order", isPaymentOrder, pending.input);
          if ("receipt" in paymentOrder) receipt = paymentOrder.receipt;
          else {
            onPaymentOpen?.();
            try {
              pending.payment = await openRazorpay(paymentOrder, pending.customer, data?.settings.name || "Bhuvamart");
            } finally { onPaymentClose?.(); }
            try { sessionStorage.setItem(pendingCheckoutKey, JSON.stringify(pending)); } catch { /* Keep verification data in memory. */ }
          }
        }
        if (!receipt) receipt = await commerceRequest("payment-verify", isReceipt, { key: pending.input.key, ...pending.payment });
      } else receipt = await commerceRequest("order", isReceipt, pending.input);
      try { sessionStorage.removeItem(pending.slot); sessionStorage.removeItem(pendingCheckoutKey); } catch { /* Storage may be disabled. */ }
      if (JSON.stringify(pending.input.items) === cartSignature) clearCart();
      navigate("/order-success", { replace: true, state: receipt });
    } catch (failure) {
      const status = failure && typeof failure === "object" && "status" in failure ? failure.status : null;
      const uncertain = !!submission.current && (submission.current.method === "razorpay" || typeof status !== "number" || status >= 500 || status === 429 || status < 400);
      setRetry(uncertain);
      if (!uncertain && submission.current) {
        submission.current = undefined;
        try { sessionStorage.removeItem(pendingCheckoutKey); } catch { /* Storage may be disabled. */ }
        setQuote(undefined);
      }
      setError(uncertain
        ? submission.current?.method === "razorpay" ? (failure instanceof Error ? failure.message : "Payment confirmation is pending. Retry confirmation without paying again.") : "The order result is pending. Retry on this page to check the same submission."
        : failure instanceof Error ? failure.message : "Checkout is temporarily unavailable.");
    } finally {
      setPendingView(submission.current ? { method: submission.current.method, confirming: !!submission.current.payment } : undefined);
      inflight.current = false;
      setBusy(false);
    }
  }

  return <section className={`mx-auto max-w-4xl space-y-5 px-4 ${embedded ? "py-5" : "py-8"}`}>
    {!embedded && <><Link to="/cart" className="text-sm font-bold">Back to Bag</Link><h1 className="text-2xl font-extrabold">Express Checkout</h1></>}
    {loading ? <p role="status">Loading checkout…</p> : !cart.length && !pendingView ? <p>Your cart is empty.</p>
      : !data ? <p role="alert">Checkout is temporarily unavailable.</p>
      : items.length !== cart.length && !pendingView ? <p role="alert">Remove unavailable items from your bag before continuing.</p>
      : <form onSubmit={submit} className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6">
        {currentQuote && <Totals data={currentQuote} />}
        <>
          <h2 className="font-bold">Customer &amp; delivery details</h2>
          <fieldset disabled={busy || retry} className="space-y-2">
            <legend className="font-bold">Payment method</legend>
            {data.settings.online && <label className="flex items-center gap-2"><input type="radio" name="paymentMethod" checked={selectedMethod === "razorpay"} onChange={() => setMethod("razorpay")} />Pay online with Razorpay (UPI, cards and more)</label>}
            {data.settings.cod && <label className="flex items-center gap-2"><input type="radio" name="paymentMethod" checked={selectedMethod === "cod"} onChange={() => setMethod("cod")} />Cash on delivery</label>}
            {!data.settings.online && !data.settings.cod && <p className="text-sm text-slate-500">Payment options will be confirmed before your order is placed.</p>}
          </fieldset>
          <fieldset disabled={busy || retry} className="grid gap-3 sm:grid-cols-2">
            {fields.map(({ name, label, ...props }) => <label key={name} className="text-sm font-semibold">
              {label}
              <input {...props} name={name} defaultValue={restoredCustomer?.[name]} required={name !== "email" && (embedded || !!currentQuote)} className="mt-1 block w-full rounded-xl border border-slate-300 p-2" />
            </label>)}
          </fieldset>
        </>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <p className="text-xs leading-6 text-[#58736B]">By placing an order, you agree to our <Link to="/terms-and-conditions" target="_blank" rel="noopener noreferrer" className="font-semibold text-[#00545B] underline underline-offset-2">Terms &amp; Conditions (opens in a new tab)</Link>, including delivery, returns and refunds.</p>
        <button className={button} disabled={busy}>
          {busy ? "Please wait…" : retry ? pendingView?.method === "razorpay" ? pendingView.confirming ? "Retry payment confirmation" : "Resume payment" : "Retry order confirmation" : embedded ? "Place Order" : currentQuote ? selectedMethod === "razorpay" ? "Pay with Razorpay" : "Place COD order" : "Review cart total"}
        </button>
      </form>}
  </section>;
}

export function LiveOrderConfirmation() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const dialog = useRef<HTMLDialogElement>(null);
  const receipt = isReceipt(state) ? state : undefined;
  useEffect(() => { if (receipt && !dialog.current?.open) dialog.current?.showModal(); }, [receipt]);
  if (!receipt) return <section className="mx-auto max-w-4xl space-y-5 px-4 py-12"><h1 className="text-2xl font-extrabold">No order confirmation available</h1><Link to="/" className="text-sm font-bold">Continue shopping</Link></section>;
  const online = receipt.paymentMethod === "razorpay";
  return <section className="min-h-[65vh] bg-[#f3f7f2]">
    <dialog ref={dialog} aria-labelledby="order-received-title" onCancel={() => navigate("/")} onClick={event => { if (event.target === event.currentTarget) navigate("/"); }} className="m-auto max-h-[92dvh] w-[min(94vw,520px)] overflow-y-auto rounded-[28px] bg-white p-0 text-[#183c2d] shadow-2xl backdrop:bg-[#10261d]/65 backdrop:backdrop-blur-sm">
      <div className="relative overflow-hidden bg-[#f0f7ef] px-6 pb-7 pt-8 text-center sm:px-9">
        <div aria-hidden="true" className="pointer-events-none absolute -left-10 -top-12 size-40 rounded-full border-[22px] border-white/60" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-12 -right-10 size-40 rounded-full border-[22px] border-[#e2eddb]" />
        <button type="button" onClick={() => navigate("/")} aria-label="Close order confirmation" className="absolute right-4 top-4 z-10 rounded-full p-2 text-[#496052] transition hover:bg-white focus-visible:outline-2"><X size={18} /></button>
        <span className="relative mx-auto mb-5 flex size-20 items-center justify-center rounded-full border-[7px] border-white bg-[#227446] text-white shadow-[0_0_0_1px_#d6e6d3]"><Check size={35} strokeWidth={3} /></span>
        <p className="relative text-[10px] font-bold uppercase tracking-[0.24em] text-[#6a825f]">Thank you for shopping with Bhuvamart</p>
        <h1 id="order-received-title" className="relative mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">Order received!</h1>
        <p className="relative mx-auto mt-3 max-w-xs text-sm leading-6 text-[#5c7163]">Your order is safely with us. We’re glad you found something you love.</p>
      </div>
      <div className="space-y-5 px-6 py-6 sm:px-8">
        <div className="flex items-center gap-3 rounded-xl border border-[#e7ebe4] bg-[#fafbf8] px-4 py-3.5">
          <PackageCheck size={22} className="shrink-0 text-[#618258]" />
          <div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-widest text-[#7d897d]">Order reference</p><p className="mt-1 break-all font-mono text-xs font-semibold text-[#385543]">{receipt.orderId}</p></div>
        </div>
        <dl className="grid grid-cols-2 gap-4 border-b border-dashed border-[#dfe6db] pb-5">
          <div><dt className="text-xs text-[#7d897d]">Order total</dt><dd className="mt-1.5 text-2xl font-extrabold tracking-tight">{rupees.format(receipt.total / 100)}</dd></div>
          <div><dt className="text-xs text-[#7d897d]">Payment</dt><dd className="mt-2 flex items-center gap-1.5 text-sm font-semibold">{online ? <CreditCard size={16} /> : <Banknote size={16} />}{online ? "Paid via Razorpay" : "Cash on delivery"}</dd><p className="mt-1 text-xs text-[#7d897d]">{online ? "Payment verified" : "Pay when your order arrives"}</p></div>
        </dl>
        <div className="space-y-3" aria-label="Ordered items">{receipt.items.map(item => <div key={item.productId} className="flex items-start justify-between gap-4 text-sm"><p className="leading-5 text-[#526756]">{item.name}<span className="ml-2 whitespace-nowrap text-xs text-[#899787]">× {item.quantity}</span></p><span className="shrink-0 font-semibold">{rupees.format(item.unitPrice * item.quantity / 100)}</span></div>)}</div>
        <Link to="/" className="flex w-full items-center justify-center gap-3 rounded-xl bg-[#ffcc00] px-5 py-3.5 text-sm font-bold text-[#263b24] transition hover:bg-[#f2c300] focus-visible:outline-2 focus-visible:outline-offset-2">Continue shopping<ArrowRight size={17} /></Link>
        <p className="flex items-center justify-center gap-1.5 text-[11px] text-[#879480]"><ShieldCheck size={14} />Secure checkout. A little joy, on its way.</p>
      </div>
    </dialog>
  </section>;
}
