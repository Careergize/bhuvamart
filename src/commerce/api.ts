import type { StorefrontContent } from "./storefront-content";

export interface Category { id?: string; name: string; slug: string; parentId?: string; image?: string; description?: string; navigation?: boolean; order?: number }
export interface CatalogueDetails {
  categoryId?: string; subcategoryId?: string; videoUrl?: string; featured?: boolean;
  material?: string; grade?: string; thickness?: string; packageContents?: string;
  usage?: string; care?: string; warranty?: string; benefits?: string;
  variantGroup?: string; variantLabel?: string; attributes?: { name: string; value: string }[];
}
export interface ProductReview { id?: string; date?: string; name: string; comment: string; rating: number }
export interface Product extends CatalogueDetails {
  reviews?: ProductReview[];
  weight?: string; dimensions?: string; seoTitle?: string; seoDescription?: string; createdAt?: string;
  id: string;
  sku: string;
  slug: string;
  name: string;
  shortDescription: string;
  description: string;
  category: string;
  price: number;
  mrp: number | null;
  images: string[];
  specifications: string;
  available: boolean;
}

export interface Catalogue {
  orderSubmissionEnabled?: boolean;
  storefront?: StorefrontContent;
  categories?: Category[]; bestsellers?: string[]; newArrivals?: string[];
  products: Product[];
  settings: { name: string; email: string; phone: string; whatsapp: string; open: boolean; cod: boolean; online?: boolean;
    privacy?: string; delivery?: string; returns?: string; logo?: string; announcement?: string; deliveryText?: string; pixel?: string };
}

export interface CartLine { productId: string; quantity: number }
export interface QuoteItem extends CartLine { sku: string; name: string; unitPrice: number }
export interface ReceiptTotals { subtotal: number; shipping: number; discount?: number; total: number; items: QuoteItem[] }
export interface Quote extends ReceiptTotals { token: string; couponCode?: string }
export interface Receipt extends ReceiptTotals { orderId: string; paymentMethod: "cod" | "razorpay"; paymentStatus: "pending" | "paid"; codPurchase: boolean }
export interface PaymentOrder { keyId: string; razorpayOrderId: string; orderId: string; amount: number; currency: "INR" }
export function isPaymentOrder(data: unknown): data is PaymentOrder | { receipt: Receipt } {
  return record(data) && (isReceipt(data.receipt) || typeof data.keyId === "string" &&
    typeof data.razorpayOrderId === "string" && /^order_[a-zA-Z0-9]+$/.test(data.razorpayOrderId) &&
    typeof data.orderId === "string" && Number.isSafeInteger(data.amount) && Number(data.amount) > 0 && data.currency === "INR");
}

class CommerceError extends Error {
  readonly status: number;
  readonly requestId?: string;

  constructor(message: string, status: number, requestId?: string) {
    super(message);
    this.status = status;
    this.requestId = requestId;
  }
}

export async function commerceRequest<T>(
  action: "review" | "catalogue" | "quote" | "coupon" | "order" | "payment-order" | "payment-verify",
  validate: (data: unknown) => data is T,
  input?: object,
  signal?: AbortSignal,
): Promise<T> {
  const timeout = AbortSignal.timeout(20000);
  const response = await fetch(`/api/commerce?action=${action}`, {
    credentials: "same-origin",
    redirect: "error",
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    ...(input ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) } : {}),
  });
  const result = await response.json();
  if (response.ok && result?.success === true && validate(result.data)) return result.data;
  throw new CommerceError(
    typeof result?.error?.message === "string" ? result.error.message : "The store is temporarily unavailable.",
    response.status,
    typeof result?.requestId === "string" ? result.requestId : undefined,
  );
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isCatalogue(data: unknown): data is Catalogue {
  return record(data) && record(data.settings) &&
    typeof data.settings.open === "boolean" && typeof data.settings.cod === "boolean" &&
    Array.isArray(data.products) && data.products.every(item =>
      record(item) && typeof item.id === "string" && typeof item.name === "string" &&
      typeof item.category === "string" && typeof item.price === "number" &&
      typeof item.available === "boolean" && Array.isArray(item.images) &&
      item.images.every(image => typeof image === "string")) &&
    (data.categories === undefined || Array.isArray(data.categories) &&
      data.categories.every(item => record(item) && typeof item.name === "string"));
}

function isTotals(data: unknown): data is ReceiptTotals {
  return record(data) && [data.subtotal, data.shipping, data.total, data.discount ?? 0].every(value =>
    typeof value === "number" && Number.isSafeInteger(value) && value >= 0) &&
    Array.isArray(data.items) && data.items.length > 0 && data.items.every(item =>
      record(item) && typeof item.productId === "string" && typeof item.name === "string" &&
      typeof item.quantity === "number" && Number.isSafeInteger(item.quantity) && item.quantity > 0 &&
      typeof item.unitPrice === "number" && Number.isSafeInteger(item.unitPrice) && item.unitPrice >= 0);
}

export function isQuote(data: unknown): data is Quote {
  return record(data) && typeof data.token === "string" && !!data.token && isTotals(data);
}

export function isReceipt(data: unknown): data is Receipt {
  return record(data) && typeof data.orderId === "string" && !!data.orderId &&
    (data.paymentMethod === "cod" && data.paymentStatus === "pending" || data.paymentMethod === "razorpay" && data.paymentStatus === "paid") && isTotals(data);
}
