import type { PaymentOrder } from "./api";

export interface RazorpayResult { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }
type Options = {
  key: string; order_id: string; amount: number; currency: string; name: string;
  prefill: { name: string; contact: string; email?: string };
  handler: (result: RazorpayResult) => void; modal: { ondismiss: () => void };
};
declare global {
  interface Window { Razorpay?: new (options: Options) => { open: () => void } }
}

let loading: Promise<void> | undefined;
export function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve();
  if (!loading) loading = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => window.Razorpay ? resolve() : reject(new Error("Payment checkout could not load."));
    script.onerror = () => { script.remove(); reject(new Error("Payment checkout could not load. Check your connection and retry.")); };
    document.head.appendChild(script);
  }).catch(error => { loading = undefined; throw error; });
  return loading;
}

export async function openRazorpay(order: PaymentOrder, customer: Record<string, string>, name: string): Promise<RazorpayResult> {
  await loadRazorpay();
  return new Promise((resolve, reject) => {
    const checkout = new window.Razorpay!({
      key: order.keyId, order_id: order.razorpayOrderId, amount: order.amount, currency: order.currency, name,
      prefill: { name: customer.name, contact: customer.phone, ...(customer.email && { email: customer.email }) },
      handler: resolve,
      modal: { ondismiss: () => reject(new Error("Payment window closed. You can resume payment for the same order.")) },
    });
    checkout.open();
  });
}
