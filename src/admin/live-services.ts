import type { AuthService, ProductService, OrderService, InventoryService, CustomerService, DiscountService, AnalyticsService, SettingsService, Result, ServiceError } from "./model";

const codes: Record<string, ServiceError["code"]> = {
  INVALID: "validation", NOT_FOUND: "missing", STOCK: "validation", CONFLICT: "conflict",
  UNAUTHORIZED: "unauthenticated", FORBIDDEN: "unauthenticated",
};
export const adminSessionEnded = "bhuvamart:admin-session-ended";
const pending = new Map<string, string>();

async function mutationSlot(action: string, input: object) {
  const bytes = new TextEncoder().encode(JSON.stringify([action, input]));
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return "bhuva-write:" + Array.from(hash, byte => byte.toString(16).padStart(2, "0")).join("");
}
function clearMutation(slot: string) {
  if (!slot) return;
  pending.delete(slot);
  try { sessionStorage.removeItem(slot); } catch { /* Storage may be disabled. */ }
}

export async function adminRequest<T>(action: string, input: object = {}, mutation = false): Promise<Result<T>> {
  let slot = "";
  try {
    let key;
    if (mutation) {
      slot = await mutationSlot(action, input);
      try { key = sessionStorage.getItem(slot); } catch { /* Use in-memory retry tracking. */ }
      key ||= pending.get(slot) || crypto.randomUUID();
      pending.set(slot, key);
      try { sessionStorage.setItem(slot, key); } catch { /* Storage may be disabled. */ }
    }
    const response = await fetch("/api/admin", {
      method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin",
      redirect: "manual", signal: AbortSignal.timeout(23000),
      body: JSON.stringify({ action, input: mutation ? { ...input, key } : input }),
    });
    if (response.type === "opaqueredirect" || response.status === 401) {
      if (!["login", "passwordLogin", "loginChallenge", "adminSession", "logout"].includes(action)) window.dispatchEvent(new Event(adminSessionEnded));
      return { ok: false, error: { code: "unauthenticated", message: "Sign in with an approved administrator account." } };
    }
    const result = await response.json();
    if (response.ok && result.success === true && Object.hasOwn(result, "data")) {
      if (mutation) clearMutation(slot);
      return { ok: true, data: result.data as T };
    }
    if (mutation && response.status < 500 && response.status !== 429) clearMutation(slot);
    return { ok: false, error: { code: result.error?.code === "FORBIDDEN" && action !== "adminSession" ? "validation" : codes[result.error?.code] ?? "unavailable",
      message: result.error?.message || "The administrator service is unavailable." } };
  } catch {
    return { ok: false, error: { code: "unavailable", message: "The request timed out or the service is unavailable. Retry with the same details." } };
  }
}

export const liveServices: {
  auth: AuthService; products: ProductService; orders: OrderService; inventory: InventoryService;
  customers: CustomerService; discounts: DiscountService; analytics: AnalyticsService; settings: SettingsService;
} = {
  auth: {
    enterDemo: async () => ({ ok: false, error: { code: "unauthenticated", message: "Sign in with your administrator account." } }),
    signOut: async () => {
      if (import.meta.env.DEV && import.meta.env.VITE_LOCAL_STAGING === "true") {
        try {
          const result = await fetch("/api/local/logout", {
            method: "POST", headers: { "Content-Type": "application/json" },
          });
          if (result.ok) return { ok: true, data: undefined };
        } catch { /* Keep the failure visible if the local gateway disconnected. */ }
        return { ok: false, error: { code: "unavailable", message: "Could not sign out. Stop the local staging server to end its session." } };
      }
      const result = await adminRequest("logout");
      if (result.ok || result.error.code === "unauthenticated") return { ok: true, data: undefined };
      return result;
    },
  },
  products: {
    list: input => adminRequest("listAdminProducts", input),
    get: id => adminRequest("getAdminProduct", { id }),
    save: product => adminRequest(product.id ? "updateProduct" : "createProduct", { product }, true),
    archive: id => adminRequest("archiveProduct", { id }, true),
    duplicate: id => adminRequest("duplicateProduct", { id }, true),
  },
  orders: {
    list: input => adminRequest("listOrders", input),
    export: input => adminRequest("exportOrders", input),
    get: id => adminRequest("getOrder", { id }),
    recordCod: input => adminRequest("recordCodPayment", input, true),
    archive: (id, version) => adminRequest("archiveOrder", { id, version }, true),
    restore: (id, version) => adminRequest("restoreOrder", { id, version }, true),
    update: (id, update) => adminRequest("updateOrderDetails", { id, update, restoreStock: update.restoreStock }, true),
  },
  inventory: {
    list: () => adminRequest("getInventory"),
    adjust: (productId, change, reason, notes) => adminRequest("adjustStock", { productId, change, reason, notes }, true),
  },
  customers: {
    list: input => adminRequest("listCustomers", input),
    get: id => adminRequest("getCustomer", { id }),
  },
  discounts: {
    list: () => adminRequest("listCoupons"),
    save: coupon => adminRequest(coupon.id ? "updateCoupon" : "createCoupon", { coupon }, true),
    remove: id => adminRequest("archiveCoupon", { id }, true),
  },
  analytics: { get: input => adminRequest("getDashboardMetrics", input) },
  settings: {
    get: () => adminRequest("getSettings"),
    save: settings => adminRequest("updateSettings", { settings }, true),
  },
};
