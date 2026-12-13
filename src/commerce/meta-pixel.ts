// Public dataset identifier, verified in the merchant's Meta Events Manager.
export const defaultMetaPixelId = "1688365675967231";
const consentKey = "bhuvamart-marketing-consent";
type Pixel = ((...args: unknown[]) => void) & { queue: unknown[][]; push: Pixel; loaded: boolean; version: string; callMethod?: (...args: unknown[]) => void };
declare global { interface Window { fbq?: Pixel; _fbq?: Pixel } }
let configuredId = "";
let initializedId = "";
let lastPage = "";
const purchases = new Set<string>();

export function marketingConsent(): string {
  try { return localStorage.getItem(consentKey) || ""; } catch { return ""; }
}
export function setMarketingConsent(allowed: boolean) {
  try { localStorage.setItem(consentKey, allowed ? "granted" : "denied"); } catch { /* Current page still updates. */ }
  consent = allowed;
  if (!allowed) {
    try { window.fbq?.("consent", "revoke"); } catch { /* Tracking never blocks shopping. */ }
    lastPage = "";
  }
  window.dispatchEvent(new Event("bhuvamart:marketing-consent"));
}
let consent = typeof window !== "undefined" && marketingConsent() === "granted";
export function configureMetaPixel(id: string) {
  configuredId = /^\d{5,20}$/.test(id) ? id : "";
}
function pixel() {
  if (!consent || !configuredId || /^\/admin(?:\/|$)/i.test(location.pathname)) return;
  try {
    if (!window.fbq) {
      const queue = ((...args: unknown[]) => {
        if (queue.callMethod) queue.callMethod(...args); else queue.queue.push(args);
      }) as Pixel;
      queue.queue = []; queue.push = queue; queue.loaded = true; queue.version = "2.0";
      window.fbq = queue; window._fbq ||= queue;
      const script = document.createElement("script");
      script.async = true; script.src = "https://connect.facebook.net/en_US/fbevents.js";
      script.id = "bhuvamart-meta-pixel";
      script.onerror = () => { script.remove(); initializedId = ""; };
      document.head.appendChild(script);
    }
    const fbq = window.fbq;
    fbq("consent", "grant");
    if (initializedId !== configuredId) {
      fbq("set", "autoConfig", false, configuredId);
      fbq("init", configuredId);
      initializedId = configuredId;
      lastPage = "";
    }
    return fbq;
  } catch { return; }
}
export function trackMeta(name: "ViewContent" | "AddToCart" | "InitiateCheckout", data: Record<string, unknown>) {
  try { const fbq = pixel(); if (!fbq) return false; fbq("trackSingle", configuredId, name, data); return true; } catch { return false; }
}
export function trackPageView(pathname: string) {
  const fbq = pixel();
  if (!fbq || pathname === lastPage) return;
  lastPage = pathname;
  try { fbq("trackSingle", configuredId, "PageView"); } catch { /* Optional marketing only. */ }
}
export function trackPurchase(receipt: { orderId: string; total: number; items: { productId: string; quantity: number; unitPrice: number }[] }) {
  if (!consent || !configuredId || purchases.has(receipt.orderId)) return;
  const key = `bhuvamart-meta-purchase:${configuredId}:${receipt.orderId}`;
  try { if (localStorage.getItem(key)) return; } catch { /* In-memory deduplication remains. */ }
  const fbq = pixel();
  if (!fbq) return;
  try {
    fbq("trackSingle", configuredId, "Purchase", {
      currency: "INR", value: receipt.total / 100, content_type: "product",
      content_ids: receipt.items.map(item => item.productId),
      contents: receipt.items.map(item => ({ id: item.productId, quantity: item.quantity, item_price: item.unitPrice / 100 })),
      num_items: receipt.items.reduce((sum, item) => sum + item.quantity, 0),
    }, { eventID: `purchase:${receipt.orderId}` });
    purchases.add(receipt.orderId);
    try { localStorage.setItem(key, "sent"); } catch { /* Memory fallback. */ }
  } catch { /* A marketing failure must not affect a saved order. */ }
}
