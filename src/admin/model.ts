import type { CatalogueDetails, ProductReview } from "../commerce/api";

export type ProductDetails = CatalogueDetails & { regulated?: boolean; approvedClaims?: boolean; supplierDocumentation?: string; reviews?: (ProductReview & { source: string })[] };
export interface AdminCategory { id: string; name: string; slug: string; active: boolean; parentId: string; image?: string; description?: string; order?: number; navigation?: boolean; archived?: boolean }
export type Publication = "Draft" | "Active" | "Archived";
export type Fulfilment = "Pending" | "Confirmed" | "Packed" | "Shipped" | "Delivered" | "Cancelled" | "Returned";
export type Payment = "Pending" | "Paid" | "Failed" | "Refunded";
export interface Product {
  details?: ProductDetails;
  id: string; name: string; slug: string; sku: string; summary: string; description: string;
  category: string; mrp: number; price: number; images: string[]; specifications: string;
  stock: number; reserved: number; threshold: number; weight: string; dimensions: string;
  seoTitle: string; seoDescription: string; status: Publication; updated: string; version?: number;
}
export interface Contact { id: string; name: string; email: string; phone: string }
export interface OrderDelivery { name: string; phone: string; email: string; address: string; city: string; state: string; pincode: string }
export interface OrderUpdate extends Pick<Order, "notes" | "tracking" | "courier" | "fulfilment" | "version"> { restoreStock?: boolean; delivery?: OrderDelivery; items?: Order["items"]; shipping?: number; discount?: number }
export interface Order {
  archivedAt?: string; delivery?: OrderDelivery;
  id: string; date: string; customer: Contact; address: string;
  items: { productId: string; name: string; quantity: number; price: number }[];
  discount?: number; total?: number; version?: number;
  shipping: number; method: "COD" | "Online"; payment: Payment; fulfilment: Fulfilment;
  notes: string; tracking: string; courier: string;
  timeline: { status: Fulfilment; date: string }[];
}
export interface Movement { id: string; productId: string; change: number; reason: string; notes: string; date: string }
export interface Coupon {
  id: string; code: string; kind: "Percentage" | "Fixed"; value: number; minimum: number;
  maximum: number; start: string; end: string; limit: number; active: boolean;
}
export const defaultSettings = {
  storeName: "BhuvaMart", businessName: "", address: "", email: "", phone: "", whatsapp: "", logo: "",
  shippingPolicy: "", returnPolicy: "", privacyPolicy: "",
  shipping: 49, freeShipping: 999, delivery: "3–7 business days", shippingEnabled: true,
  cod: true, online: false, pixel: "", ga4: "", maintenance: false, accepting: false, announcement: "",
};
export type Settings = typeof defaultSettings;
export interface Integrations {
  gateway: boolean; tracking: boolean; appsScript: boolean; sheets: boolean; lastSync: string | null; healthy: boolean;
}
export interface DateRange { from: string; to: string }
export interface PageRequest { page?: number; size?: number; search?: string }
export interface Page<T> { items: T[]; total: number; page: number; size: number }
export type ServiceError = { code: "validation" | "missing" | "conflict" | "unavailable" | "unauthenticated"; message: string };
export type Result<T> = { ok: true; data: T } | { ok: false; error: ServiceError };
export interface AuthService { enterDemo(): Promise<Result<void>>; signOut(): Promise<Result<void>> }
export interface ProductService {
  list(request?: PageRequest): Promise<Result<Page<Product>>>;
  get(id: string): Promise<Result<Product>>;
  save(product: Product): Promise<Result<Product>>;
  archive(id: string): Promise<Result<Product>>;
  duplicate(id: string): Promise<Result<Product>>;
}
export interface OrderQuery extends PageRequest { fulfilment?: Fulfilment; payment?: Payment; deleted?: boolean }
export interface OrderService {
  list(request?: OrderQuery): Promise<Result<Page<Order>>>;
  export(request?: OrderQuery): Promise<Result<Order[]>>;
  get(id: string): Promise<Result<Order>>;
  recordCod?(input: { id: string; version: number; status: "Paid" | "Refunded"; amountPaise: number; evidence: string }): Promise<Result<unknown>>;
  archive(id: string, version: number): Promise<Result<{id: string; archived: boolean}>>;
  restore(id: string, version: number): Promise<Result<{id: string; archived: boolean}>>;
  update(id: string, update: OrderUpdate): Promise<Result<Order>>;
}
export interface InventoryService {
  list(): Promise<Result<{ products: Product[]; movements: Movement[] }>>;
  adjust(productId: string, change: number, reason: string, notes: string): Promise<Result<Movement>>;
}
export interface Customer extends Contact { orders: Order[]; value: number; lastOrder: string }
export interface CustomerService {
  list(request?: PageRequest): Promise<Result<Page<Customer>>>;
  get(id: string): Promise<Result<Customer>>;
}
export interface DiscountService {
  list(): Promise<Result<Coupon[]>>;
  save(coupon: Coupon): Promise<Result<Coupon>>;
  remove(id: string): Promise<Result<void>>;
}
export interface Analytics {
  value: number; revenue: number; count: number; pending: number; delivered: number; average: number;
  low: number; active: number; recent: Order[];
  trend: { date: string; value: number; revenue: number; count: number }[];
  statuses: { label: string; count: number }[];
  methods: { label: string; count: number }[];
  top: { name: string; quantity: number; value: number }[];
}
export interface AnalyticsService { get(range: DateRange): Promise<Result<Analytics>> }
export interface SettingsService {
  get(): Promise<Result<{ settings: Settings; integrations: Integrations }>>;
  save(settings: Settings): Promise<Result<Settings>>;
}
export const statuses: Fulfilment[] = ["Pending", "Confirmed", "Packed", "Shipped", "Delivered", "Cancelled", "Returned"];
export const payments: Payment[] = ["Pending", "Paid", "Failed", "Refunded"];
export const transitions: Record<Fulfilment, Fulfilment[]> = {
  Pending: ["Confirmed", "Cancelled"], Confirmed: ["Packed", "Cancelled"],
  Packed: ["Shipped", "Cancelled"], Shipped: ["Delivered", "Returned"],
  Delivered: ["Returned"], Cancelled: [], Returned: [],
};
export const subtotal = (order: Order) => order.items.reduce((sum, item) => sum + item.price * item.quantity, 0);
export const orderTotal = (order: Order) => order.total ?? subtotal(order) + order.shipping - (order.discount ?? 0);
export const money = (amount: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(amount);
export const dayKey = (date: Date) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
export function relativeDay(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return dayKey(date);
}
export const readableDate = (date: string) => new Date(date.length === 10 ? date + "T12:00:00" : date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
export const now = () => new Date().toISOString();
export const blankProduct = (): Product => ({
  id: "", name: "", slug: "", sku: "", summary: "", description: "", category: "",
  mrp: 0, price: 0, images: [], specifications: "", stock: 0, reserved: 0,
  threshold: 5, weight: "", dimensions: "", seoTitle: "", seoDescription: "", status: "Draft", updated: "",
});
export function validImage(url: string) {
  return /^\/(?![/\\])/.test(url) || /^https?:\/\/[^\s]+$/i.test(url);
}
