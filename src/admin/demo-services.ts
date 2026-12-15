import { demoCoupons, demoMovements, demoOrders, demoProducts } from "./fixtures";
import { validImage } from "./model";
import { defaultSettings, now, orderTotal, statuses, transitions, type Analytics, type AnalyticsService, type AuthService, type Coupon, type Customer, type CustomerService, type DiscountService, type InventoryService, type Order, type OrderQuery, type OrderService, type Page, type PageRequest, type Product, type ProductService, type Result, type ServiceError, type SettingsService } from "./model";

const products = structuredClone(demoProducts);
const orders = structuredClone(demoOrders);
const movements = structuredClone(demoMovements);
const coupons = structuredClone(demoCoupons);
let settings = { ...defaultSettings };

async function success<T>(data: T): Promise<Result<T>> {
  const snapshot = structuredClone(data);
  await new Promise(resolve => setTimeout(resolve, 120));
  return { ok: true, data: snapshot };
}
async function failure(code: ServiceError["code"], message: string): Promise<Result<never>> { return { ok: false, error: { code, message } }; }
function find<T>(value?: T) { return value ? success(value) : failure("missing", "This record could not be found."); }
function page<T>(items: T[], request: PageRequest = {}): Page<T> {
  const size = Math.max(1, request.size ?? 10);
  const current = Math.max(1, Math.min(request.page ?? 1, Math.ceil(items.length / size)));
  return { items: items.slice((current - 1) * size, current * size), total: items.length, size, page: current };
}
const matches = (query: string | undefined, ...values: string[]) => values.join(" ").toLowerCase().includes((query ?? "").trim().toLowerCase());
const nonnegative = (value: number) => Number.isFinite(value) && value >= 0;
const whole = (value: number) => Number.isSafeInteger(value) && value >= 0;
function saveProduct(product: Product) {
  const index = products.findIndex(item => item.id === product.id);
  if (product.id && index < 0) return failure("missing", "Product could not be found.");
  if (![product.name, product.category, product.sku, product.summary, product.description].every(value => value.trim()) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(product.slug))
    return failure("validation", "Enter the required details and a lowercase, hyphenated slug.");
  if (!nonnegative(product.price) || !nonnegative(product.mrp) || product.price > product.mrp || !whole(product.stock) || !whole(product.threshold) || product.stock < product.reserved)
    return failure("validation", "Check pricing, stock and reserved quantities.");
  if (!product.images.every(validImage)) return failure("validation", "Enter valid HTTP or HTTPS image URLs.");
  if (products.some(item => item.id !== product.id && (item.slug === product.slug || item.sku.toUpperCase() === product.sku.toUpperCase())))
    return failure("conflict", "SKU and URL slug must be unique.");
  const record = { ...product, id: product.id || crypto.randomUUID(), updated: now() };
  if (index < 0) products.unshift(record);
  else {
    const change = record.stock - products[index].stock;
    if (change) movements.unshift({ id: crypto.randomUUID(), productId: record.id, change, reason: "Product edit", notes: "", date: record.updated });
    products[index] = record;
  }
  return success(record);
}
function filteredOrders(query: OrderQuery = {}) {
  return orders.filter(order => Boolean(order.archivedAt) === (query.deleted === true) && matches(query.search, order.id, order.customer.name, order.customer.email, order.customer.phone)
    && (!query.fulfilment || order.fulfilment === query.fulfilment) && (!query.payment || order.payment === query.payment));
}
function customers() {
  const records = new Map<string, Customer>();
  for (const order of orders) {
    const contact = order.customer;
    const customer = records.get(contact.id) ?? { ...contact, orders: [], value: 0, lastOrder: order.date };
    customer.orders.push(order);
    customer.value += orderTotal(order);
    records.set(contact.id, customer);
  }
  return [...records.values()];
}

export const demoServices: {
  auth: AuthService; products: ProductService; orders: OrderService; inventory: InventoryService;
  customers: CustomerService; discounts: DiscountService; analytics: AnalyticsService; settings: SettingsService;
} = {
  auth: { enterDemo: () => success(undefined), signOut: () => success(undefined) },
  products: {
    list: (request) => success(page(products.filter(item => matches(request?.search, item.name, item.sku, item.category)), request)),
    get: id => find(products.find(item => item.id === id)),
    save: saveProduct,
    archive(id) {
      const product = products.find(item => item.id === id);
      return product ? saveProduct({ ...product, status: "Archived" }) : find<Product>();
    },
    duplicate(id) {
      const product = products.find(item => item.id === id);
      if (!product) return find<Product>();
      let suffix = 1;
      while (products.some(item => item.slug === product.slug + "-copy-" + suffix || item.sku.toUpperCase() === product.sku.toUpperCase() + "-COPY-" + suffix)) suffix++;
      return saveProduct({ ...product, id: "", name: product.name + " (copy)", sku: product.sku + "-COPY-" + suffix, slug: product.slug + "-copy-" + suffix, status: "Draft", stock: 0, reserved: 0 });
    },
  },
  orders: {
    list: query => success(page(filteredOrders(query), query)),
    export: query => success(filteredOrders(query)),
    get: id => find(orders.find(order => order.id === id)),
    archive(id, version) {
      const order = orders.find(item => item.id === id);
      if (!order) return find();
      if ((order.version || 0) !== version) return failure("conflict", "Refresh this order and try again.");
      order.archivedAt = now(); order.version = version + 1;
      return success({id, archived: true});
    },
    restore(id, version) {
      const order = orders.find(item => item.id === id);
      if (!order) return find();
      if ((order.version || 0) !== version) return failure("conflict", "Refresh this order and try again.");
      order.archivedAt = ""; order.version = version + 1;
      return success({id, archived: false});
    },
    update(id, update) {
      const order = orders.find(item => item.id === id);
      if (!order) return find<Order>();
      if (order.fulfilment !== update.fulfilment) {
        if (!transitions[order.fulfilment].includes(update.fulfilment)) return failure("validation", "That fulfilment transition is unavailable.");
        if (update.fulfilment === "Shipped" && (!update.tracking.trim() || !update.courier.trim())) return failure("validation", "Enter a tracking number and courier before shipping.");
        order.timeline.push({ status: update.fulfilment, date: now() });
      }
      if (order.archivedAt) return failure("validation", "Restore this order before editing.");
      if (update.delivery) { Object.assign(order.customer, update.delivery); order.address = [update.delivery.address, update.delivery.city, update.delivery.state, update.delivery.pincode].join(", "); }
      Object.assign(order, update, {version: (order.version || 0) + 1});
      order.total = order.items.reduce((sum, item) => sum + item.price * item.quantity, 0) + order.shipping - (order.discount || 0);
      return success(order);
    },
  },
  inventory: {
    list: () => success({ products, movements }),
    adjust(productId, change, reason, notes) {
      const product = products.find(item => item.id === productId);
      if (!product) return find();
      if (!Number.isSafeInteger(change) || !change || !reason.trim()) return failure("validation", "Enter a nonzero whole quantity and a reason.");
      if (!whole(product.stock + change) || product.stock + change < product.reserved) return failure("validation", "Available stock cannot become negative.");
      const movement = { id: crypto.randomUUID(), productId, change, reason, notes, date: now() };
      product.stock += change;
      product.updated = movement.date;
      movements.unshift(movement);
      return success(movement);
    },
  },
  customers: {
    list: request => success(page(customers().filter(customer => matches(request?.search, customer.name, customer.email, customer.phone)), request)),
    get: id => find(customers().find(item => item.id === id)),
  },
  discounts: {
    list: () => success(coupons),
    save(coupon) {
      const code = coupon.code.trim().toUpperCase();
      if (!/^[A-Z0-9_-]{3,32}$/.test(code) || !nonnegative(coupon.value) || coupon.value === 0
        || (coupon.kind === "Percentage" && coupon.value > 100) || !nonnegative(coupon.minimum)
        || !nonnegative(coupon.maximum) || !whole(coupon.limit) || coupon.limit === 0 || !coupon.start || !coupon.end || coupon.end < coupon.start)
        return failure("validation", "Check the code, discount value, dates and usage limit. Percentage discounts must be between 0 and 100.");
      if (coupons.some(item => item.code === code && item.id !== coupon.id)) return failure("conflict", "This coupon code is already in use.");
      const record: Coupon = { ...coupon, code, id: coupon.id || crypto.randomUUID(), maximum: coupon.kind === "Fixed" ? 0 : coupon.maximum };
      const position = coupons.findIndex(item => item.id === record.id);
      if (position < 0) coupons.unshift(record);
      else coupons[position] = record;
      return success(record);
    },
    remove(id) {
      const index = coupons.findIndex(item => item.id === id);
      if (index < 0) return failure("missing", "Coupon could not be found.");
      coupons.splice(index, 1);
      return success(undefined);
    },
  },
  analytics: {
    get(range) {
      if (!range.from || !range.to || range.from > range.to) return failure("validation", "Choose a valid start and end date.");
      const selected = orders.filter(order => order.date >= range.from && order.date <= range.to);
      const trend = new Map<string, Analytics["trend"][number]>();
      const top = new Map<string, Analytics["top"][number]>();
      let value = 0;
      let revenue = 0;
      for (const order of selected) {
        const amount = orderTotal(order);
        const confirmed = order.payment === "Paid" ? amount : 0;
        value += amount;
        revenue += confirmed;
        const entry = trend.get(order.date) ?? { date: order.date, value: 0, revenue: 0, count: 0 };
        entry.count++;
        entry.value += amount;
        entry.revenue += confirmed;
        trend.set(order.date, entry);
        if (order.fulfilment !== "Cancelled" && order.fulfilment !== "Returned") for (const item of order.items) {
          const sale = top.get(item.productId) ?? { name: item.name, quantity: 0, value: 0 };
          sale.quantity += item.quantity;
          sale.value += item.quantity * item.price;
          top.set(item.productId, sale);
        }
      }
      return success({
        value, revenue, count: selected.length, pending: selected.filter(item => item.fulfilment === "Pending").length,
        delivered: selected.filter(item => item.fulfilment === "Delivered").length, average: selected.length ? value / selected.length : 0,
        low: products.filter(item => item.status === "Active" && item.stock - item.reserved <= item.threshold).length,
        active: products.filter(item => item.status === "Active").length, recent: selected.slice(0, 5),
        trend: [...trend.values()].sort((a, b) => a.date.localeCompare(b.date)),
        statuses: statuses.map(label => ({ label, count: selected.filter(item => item.fulfilment === label).length })),
        methods: ["COD", "Online"].map(label => ({ label, count: selected.filter(item => item.method === label).length })),
        top: [...top.values()].sort((a, b) => b.quantity - a.quantity),
      });
    },
  },
  settings: {
    get: () => success({ settings, integrations: { gateway: false, tracking: false, appsScript: false, sheets: false, lastSync: null, healthy: false } }),
    save(next) {
      if (!next.storeName.trim() || !nonnegative(next.shipping) || !nonnegative(next.freeShipping)
        || (next.logo && !validImage(next.logo)) || (next.pixel && !/^\d{5,20}$/.test(next.pixel)) || (next.ga4 && !/^G-[A-Z0-9]+$/i.test(next.ga4)))
        return failure("validation", "Check the store name, shipping amounts, logo URL and tracking IDs.");
      settings = { ...next };
      return success(settings);
    },
  },
};
