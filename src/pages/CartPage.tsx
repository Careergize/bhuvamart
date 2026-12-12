import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowDown, ArrowRight, BookmarkPlus, MapPin, ShoppingBag, ShieldCheck, Trash2, Zap, BadgePercent, X } from "lucide-react";
import { liveStorefrontEnabled, useCatalogue } from "../commerce/useCatalogue";
import { commerceRequest, isQuote, type Quote } from "../commerce/api";
import { useCart } from "../context/useCart";
import { LocationModal } from "../components/LocationModal";
import { LiveCheckout } from "../commerce/LiveCheckout";

const money = (amount: number) => `₹${amount.toLocaleString("en-IN", { minimumFractionDigits: liveStorefrontEnabled ? 2 : 0, maximumFractionDigits: 2 })}`;

export function CartPage() {
  const { cart, cartCount, cartTotal, cartOriginalTotal, cartDiscount, updateQuantity, removeFromCart, toggleWishlist, isWishlisted, deliveryEstimate } = useCart();
  const { products, data, loading } = useCatalogue();
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const navigate = useNavigate();
  const openCheckout = () => liveStorefrontEnabled ? setCheckoutOpen(true) : navigate("/checkout");
  const checkoutDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (checkoutOpen) checkoutDialog.current?.showModal();
    else checkoutDialog.current?.close();
  }, [checkoutOpen]);
  const [locationOpen, setLocationOpen] = useState(false);
  const [location, setLocation] = useState(() => localStorage.getItem("eshop_location") || "");
  const signature = JSON.stringify(cart.map(item => ({ productId: item.backendId, quantity: item.quantity })));
  const [result, setResult] = useState<{ signature: string; quote?: Quote; error?: string }>();
  const [quoteAttempt, setQuoteAttempt] = useState(0);
  const unavailable = cart.some(item => !item.backendId);
  const checkoutClosed = !!data && (!data.settings.open || !data.orderSubmissionEnabled || !data.settings.cod && !data.settings.online);
  const currentLines = cart.map(item => ({ item, product: products.find(product => product.backendId === item.backendId) }));
  const currentSubtotal = !loading && currentLines.every(line => line.product?.inStock)
    ? currentLines.reduce((sum, { item, product }) => sum + Math.round(product!.price * 100) * item.quantity, 0) / 100 : undefined;

  useEffect(() => {
    if (!liveStorefrontEnabled || unavailable || !cart.length || checkoutClosed) return;
    const controller = new AbortController();
    void commerceRequest("quote", isQuote, { items: JSON.parse(signature) }, controller.signal).then(
      quote => { if (!controller.signal.aborted) setResult({ signature, quote }); },
      error => { if (!controller.signal.aborted) setResult({ signature, error: error instanceof Error && "status" in error
        ? error.message
        : "We couldn’t load current totals. Check your connection and try again." }); },
    );
    return () => controller.abort();
  }, [signature, unavailable, cart.length, quoteAttempt, checkoutClosed]);

  const quote = result?.signature === signature ? result.quote : undefined;
  const total = liveStorefrontEnabled ? quote ? quote.total / 100 : undefined : cartTotal;
  const savings = liveStorefrontEnabled ? (quote?.discount || 0) / 100 : cartDiscount;
  const checkoutReady = !liveStorefrontEnabled || !unavailable && currentSubtotal !== undefined;

  if (!cart.length) return <section className="flex min-h-[65vh] flex-col items-center justify-center bg-[#f1f3f6] px-4 text-center">
    <ShoppingBag size={56} className="text-slate-400" />
    <h1 className="mt-5 text-2xl font-bold">Your Cart is Empty</h1>
    <p className="mt-2 text-sm text-slate-500">Add your favourite products to get started.</p>
    <Link to="/" className="mt-6 inline-flex items-center gap-2 rounded-sm bg-[#ffcc00] px-8 py-3 font-semibold text-slate-900">Continue Shopping <ArrowRight size={16} /></Link>
  </section>;

  return <main className="min-h-[75vh] bg-[#f1f3f6] px-3 py-5 text-[#212121] sm:px-6 lg:py-7">
    <h1 className="sr-only">Shopping Bag ({cartCount})</h1>
    <div className="mx-auto grid max-w-[1220px] items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]">
      <section className="min-w-0 space-y-3" aria-label="Cart items">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-4 shadow-sm sm:px-6">
          <span className="text-sm font-medium">My Cart ({cartCount} {cartCount === 1 ? "item" : "items"})</span>
          <button onClick={() => setLocationOpen(true)} className="flex items-center gap-2 rounded-sm border border-slate-200 px-3 py-2 text-xs text-blue-600 hover:bg-blue-50"><MapPin size={14} />{location || "Add delivery location"}</button>
        </div>
        {cart.map(item => <article key={item.itemKey} className="bg-white shadow-sm">
          <div className="px-4 pb-4 pt-5 sm:px-6">
            <span className="inline-block rounded-sm bg-gradient-to-r from-pink-600 to-orange-500 px-1.5 py-1 text-[10px] font-bold text-white">Bhuvamart Choice</span>
            <div className="mt-3 flex items-start gap-4">
              <div className="w-20 shrink-0 sm:w-24">
                <Link to={`/product/${item.id}`} className="block aspect-square overflow-hidden rounded-sm border border-slate-100"><img src={item.image} alt={item.title} className="h-full w-full object-contain" /></Link>
                <label className="mt-3 flex items-center justify-center gap-1 rounded-sm border border-slate-300 bg-white px-1 py-1.5 text-xs">Qty:
                  <select aria-label={`Quantity for ${item.title}, size ${item.selectedSize}`} value={item.quantity} onChange={event => updateQuantity(item.id, item.selectedSize, Number(event.target.value))} className="min-w-8 bg-white outline-offset-2">
                    {Array.from({ length: Math.max(10, item.quantity) }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
                  </select>
                </label>
              </div>
              <div className="min-w-0 flex-1">
                <Link to={`/product/${item.id}`} className="line-clamp-2 text-sm leading-6 hover:text-blue-600 sm:text-base">{item.title}</Link>
                <p className="mt-1 text-xs text-slate-500">Size: {item.selectedSize}</p>
                <p className="mt-2 text-xs text-slate-500">{item.supplierName}</p>
                <div className="mt-4 flex flex-wrap items-center gap-2 text-sm font-semibold sm:text-base">
                  {item.originalPrice > item.price && <><span className="inline-flex items-center text-green-700"><ArrowDown size={17} />{item.discountPercent}%</span><span className="text-slate-400 line-through">{money(item.originalPrice * item.quantity)}</span></>}
                  <span>{money(item.price * item.quantity)}</span>
                </div>
              </div>
            </div>
            {!liveStorefrontEnabled && <p className="mt-3 text-xs text-slate-600">{deliveryEstimate || "Delivery details available at checkout"}{item.isFreeDelivery && <span className="ml-2 text-green-700">Free delivery</span>}</p>}
          </div>
          <div className="grid grid-cols-3 divide-x divide-slate-100 border-t border-slate-100 text-xs font-semibold text-slate-500 sm:text-sm">
            <button onClick={() => { const product = products.find(product => product.id === item.id); if (product) { if (!isWishlisted(product.id)) toggleWishlist(product); removeFromCart(item.id, item.selectedSize); } }} disabled={!products.some(product => product.id === item.id)} className="flex items-center justify-center gap-2 px-1 py-4 hover:text-blue-600 disabled:opacity-40"><BookmarkPlus size={15} />Save for later</button>
            <button onClick={() => removeFromCart(item.id, item.selectedSize)} className="flex items-center justify-center gap-2 px-1 py-4 hover:text-red-600"><Trash2 size={15} />Remove</button>
            <button onClick={openCheckout} disabled={!checkoutReady} className="flex items-center justify-center gap-2 px-1 py-4 hover:text-blue-600 disabled:opacity-50"><Zap size={15} />Buy this now</button>
          </div>
        </article>)}
      </section>
      <aside className="space-y-4 lg:sticky lg:top-28" aria-label="Order summary">
        <section className="bg-white shadow-sm">
          <h2 className="border-b border-slate-100 px-4 py-4 text-base font-semibold">Price Details</h2>
          <div className="px-4 pb-4">
            {liveStorefrontEnabled && !quote ? <div className="py-5 text-sm text-slate-600">
              {currentSubtotal !== undefined && <dl className="mb-4 space-y-4" aria-label="Current item subtotal">
                <div className="flex justify-between gap-4"><dt>Items subtotal ({cartCount} {cartCount === 1 ? "item" : "items"})</dt><dd>{money(currentSubtotal)}</dd></div>
              </dl>}
              <p role={result?.signature === signature && result.error && !checkoutClosed || unavailable ? "alert" : "status"}>{unavailable ? "Remove unavailable items from your bag to see current totals." : checkoutClosed ? "Delivery is included in the product price." : result?.signature === signature && result.error ? result.error : "Updating order summary…"}</p>
              {!checkoutClosed && !unavailable && result?.signature === signature && result.error && <button type="button" onClick={() => { setResult(undefined); setQuoteAttempt(attempt => attempt + 1); }} className="mt-3 rounded-sm border border-slate-300 px-4 py-2 font-semibold text-blue-600 hover:bg-blue-50">Retry totals</button>}
            </div> : <>
              <dl className="space-y-4 py-5 text-sm" aria-label="Current order totals">
                <div className="flex justify-between gap-4"><dt>Price ({cartCount} {cartCount === 1 ? "item" : "items"})</dt><dd>{money(liveStorefrontEnabled ? quote!.subtotal / 100 : cartOriginalTotal)}</dd></div>
                {savings > 0 && <div className="flex justify-between gap-4"><dt>Discount</dt><dd className="text-green-700">− {money(savings)}</dd></div>}
                <div className="flex justify-between gap-4 border-t border-dashed border-slate-200 pt-5 font-semibold"><dt>Total Amount</dt><dd>{money(total!)}</dd></div>
              </dl>
              {savings > 0 && <p className="flex items-center justify-center gap-2 rounded-md bg-emerald-50 px-2 py-2 text-center text-sm text-green-700"><BadgePercent size={17} />You’ll save {money(savings)} on this order!</p>}
            </>}
            {liveStorefrontEnabled && <p className="mt-3 text-xs text-slate-500">Prices and availability are checked again at checkout.</p>}
          </div>
        </section>
        <div className="flex items-center justify-center gap-3 px-5 py-1 text-sm font-medium text-slate-500"><ShieldCheck size={30} className="shrink-0 text-slate-400" /><p>Safe and secure checkout.<br />Shop with confidence at Bhuvamart.</p></div>
        <div className="flex items-center justify-between gap-4 bg-white p-2.5 shadow-sm">
          <div className="pl-1">{!liveStorefrontEnabled && cartDiscount > 0 && <p className="text-xs text-slate-400 line-through">{money(cartOriginalTotal)}</p>}<p className="text-lg font-medium" aria-live="polite">{total === undefined ? currentSubtotal !== undefined ? money(currentSubtotal) : "Totals unavailable" : money(total)}</p>{total === undefined && currentSubtotal !== undefined && <p className="text-xs text-slate-500">Items subtotal</p>}</div>
          <button onClick={openCheckout} disabled={!checkoutReady} className="min-w-36 rounded-sm bg-[#ffcc00] px-7 py-3 text-sm font-semibold text-black transition hover:bg-[#f5c400] disabled:cursor-wait disabled:opacity-50">Checkout</button>
        </div>
      </aside>
    </div>
    <LocationModal isOpen={locationOpen} onClose={() => setLocationOpen(false)} currentLocation={location} onSelectLocation={value => { setLocation(value); try { localStorage.setItem("eshop_location", value); } catch { /* Keep the selected location for this visit. */ } }} />
    <dialog ref={checkoutDialog} aria-labelledby="checkout-details-title" onCancel={() => setCheckoutOpen(false)} onClick={event => { if (event.target === event.currentTarget) setCheckoutOpen(false); }} className="m-auto max-h-[90vh] w-[min(95vw,720px)] overflow-y-auto rounded-2xl bg-white p-0 shadow-2xl backdrop:bg-black/50">
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white px-5 py-4">
        <h2 id="checkout-details-title" className="text-lg font-bold">Checkout</h2>
        <button type="button" onClick={() => setCheckoutOpen(false)} aria-label="Close checkout" className="rounded-full p-2 hover:bg-slate-100"><X size={20} /></button>
      </div>
      {checkoutOpen && <LiveCheckout embedded onPaymentOpen={() => checkoutDialog.current?.close()} onPaymentClose={() => { if (checkoutDialog.current?.isConnected && !checkoutDialog.current.open) checkoutDialog.current.showModal(); }} />}
    </dialog>
  </main>;
}
