import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { liveStorefrontEnabled, useCatalogue } from "./useCatalogue";
import { configureMetaPixel, defaultMetaPixelId, marketingConsent, setMarketingConsent, trackMeta, trackPageView, trackPurchase } from "./meta-pixel";
import { isReceipt } from "./api";

export function MarketingTracking() {
  const { data, products } = useCatalogue();
  const { pathname, state } = useLocation();
  const [choice, setChoice] = useState(marketingConsent);
  const [editing, setEditing] = useState(false);
  const lastProduct = useRef("");
  // Older deployed backends do not yet project the optional pixel setting.
  const pixelId = data?.settings.pixel ?? defaultMetaPixelId;
  useEffect(() => {
    configureMetaPixel(liveStorefrontEnabled ? pixelId : "");
    if (!liveStorefrontEnabled || choice !== "granted") return;
    trackPageView(pathname);
    const product = pathname.startsWith("/product/") ? products.find(item => String(item.id) === pathname.slice(9)) : undefined;
    if (product?.backendId && lastProduct.current !== pathname) {
      if (trackMeta("ViewContent", { content_ids: [product.backendId], content_type: "product", currency: "INR", value: product.price })) lastProduct.current = pathname;
    } else if (!product) lastProduct.current = "";
    if (pathname === "/order-success" && isReceipt(state)) trackPurchase(state);
  }, [pathname, state, choice, pixelId, data, products]);
  useEffect(() => {
    const refresh = () => { const value = marketingConsent(); setMarketingConsent(value === "granted"); setChoice(value); };
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, []);
  if (!liveStorefrontEnabled || !pixelId) return null;
  const choose = (allowed: boolean) => {
    setMarketingConsent(allowed); setChoice(allowed ? "granted" : "denied"); setEditing(false);
  };
  return <>
    <button type="button" onClick={() => setEditing(true)} className="fixed bottom-20 left-3 z-40 rounded-full border border-slate-300 bg-white px-3 py-2 text-xs text-slate-700 shadow-sm">Privacy choices</button>
    {(!choice || editing) && <aside aria-label="Marketing privacy choices" className="fixed bottom-20 left-3 right-3 z-50 mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-800 shadow-xl">
      <p className="font-bold">Your privacy choices</p>
      <p className="mt-2">Allow Meta cookies to measure visits, product interactions and purchases and help us improve our advertising. Shopping works without them.</p>
      {data?.settings.privacy && <a className="mt-2 inline-block underline" href={data.settings.privacy}>Privacy policy</a>}
      <div className="mt-4 flex flex-wrap gap-3"><button type="button" className="rounded-full border px-4 py-2 font-semibold" onClick={() => choose(false)}>Reject marketing</button><button type="button" className="rounded-full bg-slate-900 px-4 py-2 font-semibold text-white" onClick={() => choose(true)}>Allow marketing</button></div>
    </aside>}
  </>;
}
