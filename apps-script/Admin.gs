const ADMIN_ACTIONS = [
  "adminSession", "listAdminProducts", "getAdminProduct", "createProduct", "updateProduct", "archiveProduct",
  "publishProduct", "duplicateProduct", "listAdminCategories", "createCategory", "updateCategory", "listOrders", "exportOrders", "getOrder",
  "updateOrderStatus", "updateTrackingDetails", "updateOrderDetails", "archiveOrder", "restoreOrder", "getInventory", "adjustStock", "getInventoryLogs", "listCustomers",
  "getCustomer", "listCoupons", "createCoupon", "updateCoupon", "archiveCoupon", "getDashboardMetrics", "getSalesReport",
  "getSettings", "updateSettings", "getStorefrontSettings", "updateStorefrontSettings", "recordCodPayment", "archiveCategory", "createBanner", "updateBanner", "archiveBanner", "updateHomepageSections", "listAuditLogs",
];
const WRITE_ACTIONS = new Set(ADMIN_ACTIONS.filter(action => /^(create|update|archive|publish|duplicate|adjust|record|restore)/.test(action)));
const FLOW = {
  Pending: ["Confirmed", "Cancelled"], Confirmed: ["Packed", "Cancelled"], Packed: ["Shipped", "Cancelled"],
  Shipped: ["Delivered", "Returned"], Delivered: ["Returned"], Cancelled: [], Returned: [],
};
const orderStatus = value => value === "received" ? "Pending" : String(value).replace(/^./, letter => letter.toUpperCase());
const paymentStatus = value => value === "collected" ? "Paid" : orderStatus(value || "pending");
const text = (value, max, required = false) => {
  if (typeof value !== "string" || value.length > max || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value) || (required && !value.trim())) {
    fail("INVALID", "Check the text fields.");
  }
  return value.trim();
};
function integer(value, min = 0, max = 100000000) {
  if (!Number.isSafeInteger(value) || value < min || value > max) fail("INVALID", "Enter a valid whole number.");
  return value;
}
function rupees(value) {
  if (money(value) === null || value > 10000000) fail("INVALID", "Enter a valid rupee amount.");
  return value;
}
function flag(value) {
  if (typeof value !== "boolean") fail("INVALID", "Enter a valid setting.");
  return value;
}
function dateField(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail("INVALID", "Enter a valid date.");
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) fail("INVALID", "Enter a valid date.");
  return value;
}
function lookup(rows, id) {
  const index = rows.findIndex(row => String(row[0]) === id);
  if (index < 0) fail("NOT_FOUND", "Record not found.");
  return { index, row: rows[index] };
}
function pagination(items, input) {
  const size = integer(input.size ?? 10, 1, 100);
  const page = Math.min(integer(input.page ?? 1, 1), Math.max(1, Math.ceil(items.length / size)));
  return { items: items.slice((page - 1) * size, page * size), total: items.length, page, size };
}
function searchRecords(query, ...values) {
  return values.join(" ").toLowerCase().includes(text(query ?? "", 160).toLowerCase());
}
function categoryRecord(row) {
  return { id: row[0], name: row[1], slug: row[2], active: row[3] === true, parentId: row[5] || "", ...catalogueDetails(row[6]) };
}
function productRecord(row) {
  return {
    id: String(row[0]), sku: row[1] || "", slug: row[2], name: row[3], summary: row[4] || "", description: row[5] || "",
    category: row[6] || "", mrp: row[7] ?? row[8], price: row[8], stock: row[9],
    images: String(row[10] || "").split(/\s+/).filter(Boolean), specifications: row[11] || "",
    status: row[15] || (row[12] ? "Active" : "Draft"), reserved: Number(row[16] || 0), threshold: Number(row[17] ?? 5),
    weight: row[18] || "", dimensions: row[19] || "", seoTitle: row[20] || "", seoDescription: row[21] || "",
    details: catalogueDetails(row[23]), updated: row[14], version: row[22] || 0,
  };
}
function versionCheck(actual, expected) {
  if (Number(actual || 0) !== expected) fail("CONFLICT", "This record changed. Reload before editing.");
}
function validateProduct(product, rows, id) {
  product.name = text(product.name, 160, true);
  product.slug = text(product.slug, 160, true);
  product.sku = text(product.sku, 64, true);
  product.category = text(product.category, 80, true);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(product.slug) || !/^[a-z0-9][a-z0-9._/-]{0,63}$/i.test(product.sku)) fail("INVALID", "Enter a valid SKU and lowercase hyphenated slug.");
  if (rows.some(row => String(row[0]) !== id && (row[2] === product.slug || String(row[1]).toLowerCase() === product.sku.toLowerCase()))) {
    fail("CONFLICT", "SKU and slug must be unique.");
  }
  product.summary = text(product.summary, 500);
  product.description = text(product.description, 5000);
  product.specifications = text(product.specifications, 2500);
  product.weight = text(product.weight, 64);
  product.dimensions = text(product.dimensions, 100);
  product.seoTitle = text(product.seoTitle, 160);
  product.seoDescription = text(product.seoDescription, 320);
  integer(product.stock, product.reserved);
  integer(product.threshold);
  if (rupees(product.price) > rupees(product.mrp)) fail("INVALID", "Selling price cannot exceed MRP.");
  if (!Array.isArray(product.images) || product.images.length > 10 || product.images.some(url => typeof url !== "string" || url.length > 1024 || !/^https:\/\/[^\s]+$/i.test(url))) {
    fail("INVALID", "Enter up to ten HTTPS image URLs.");
  }
  if (!["Draft", "Active", "Archived"].includes(product.status)) fail("INVALID", "Invalid publication status.");
  return product;
}
function validateCatalogueDetails(input, categories) {
  if (!input || typeof input !== "object" || Array.isArray(input)) fail("INVALID", "Check the catalogue fields.");
  const details = {};
  for (const [key, limit] of Object.entries(CATALOGUE_FIELDS)) {
    if (input[key] !== undefined) details[key] = text(input[key], limit);
  }
  if (details.videoUrl && !/^https:\/\/[^\s]+$/i.test(details.videoUrl)) fail("INVALID", "Enter an HTTPS video URL.");
  if (details.categoryId && lookup(categories, details.categoryId).row[5]) fail("INVALID", "Select a parent category.");
  if (details.subcategoryId && (!details.categoryId || lookup(categories, details.subcategoryId).row[5] !== details.categoryId)) {
    fail("INVALID", "Select a subcategory of the chosen category.");
  }
  if (Boolean(details.variantGroup) !== Boolean(details.variantLabel)) fail("INVALID", "Supply both the variant group and variant label.");
  for (const key of ["featured", "regulated", "approvedClaims"]) {
    if (input[key] !== undefined) details[key] = flag(input[key]);
  }
  if (input.supplierDocumentation !== undefined) details.supplierDocumentation = text(input.supplierDocumentation, 1024);
  if (input.attributes !== undefined) {
    if (!Array.isArray(input.attributes) || input.attributes.length > 20) fail("INVALID", "Enter up to twenty specifications.");
    details.attributes = input.attributes.map(item => ({ name: text(item?.name, 80, true), value: text(item?.value, 240, true) }));
    if (new Set(details.attributes.map(item => item.name.toLowerCase())).size !== details.attributes.length) {
      fail("INVALID", "Specification names must be unique.");
    }
  }
  if (input.reviews !== undefined) {
    if (!Array.isArray(input.reviews) || input.reviews.length > 10) fail("INVALID", "Enter up to ten approved reviews.");
    details.reviews = input.reviews.map(review => ({
      name: text(review?.name, 80, true), comment: text(review?.comment, 800, true),
      rating: integer(review?.rating, 1, 5), source: text(review?.source, 160, true),
    }));
  }
  return details;
}
function inventoryLog(id, previous, change, reason, notes, orderId, ctx) {
  const log = [ctx.uuid(), id, orderId || "", previous, change, previous + change, reason, ctx.now, notes];
  ctx.append("Inventory_Logs", log);
  return movementRecord(log);
}
function movementRecord(row) {
  return { id: row[0], productId: String(row[1]), change: row[4], reason: row[6], notes: row[8] || "", date: row[7] };
}
function writeProduct(action, input, ctx) {
  const rows = ctx.rows.Products;
  const source = action === "createProduct" ? null : lookup(rows, input.id ?? input.product?.id);
  const current = source && productRecord(source.row);
  let product;
  if (action === "duplicateProduct") {
    const suffix = ctx.uuid().slice(0, 8);
    product = { ...current, sku: current.sku.slice(0, 50) + "-" + suffix, slug: current.slug.slice(0, 145).replace(/-$/, "") + "-" + suffix,
      name: current.name.slice(0, 150) + " (copy)", status: "Draft", stock: 0 };
  } else if (action === "archiveProduct" || action === "publishProduct") {
    product = { ...current, status: action === "archiveProduct" ? "Archived" : input.status };
  } else {
    product = { ...input.product };
    if (current) versionCheck(current.version, product.version);
  }
  const create = !source || action === "duplicateProduct";
  const id = create ? ctx.uuid() : current.id;
  product.reserved = create ? 0 : current.reserved;
  if (ctx.role === "STAFF") {
    if (action === "duplicateProduct") Object.assign(product, { price: 0, mrp: 0 });
    const prices = create ? { price: 0, mrp: 0 } : current;
    if (product.price !== prices.price || product.mrp !== prices.mrp ||
        (product.status === "Active" && !prices.price && current?.status !== "Active")) {
      fail("FORBIDDEN", "Only an owner or admin can set prices or publish an unpriced draft.");
    }
  }
  validateProduct(product, rows, id);
  const details = validateCatalogueDetails(product.details ?? current?.details ?? {}, ctx.rows.Categories || []);
  if (!create && current?.details?.customerReviews) details.customerReviews = current.details.customerReviews;
  if (details.categoryId) product.category = lookup(ctx.rows.Categories, details.categoryId).row[1];
  if (product.status === "Active" && needsClaimApproval({ ...product, ...details }, product.category) &&
      !(details.supplierDocumentation && details.approvedClaims)) {
    fail("INVALID", "Record supplier documentation and approve the product claims before publishing.");
  }
  const row = [id, product.sku, product.slug, product.name, product.summary, product.description, product.category, product.mrp,
    product.price, product.stock, product.images.join("\n"), product.specifications, product.status === "Active",
    create ? ctx.now : source.row[13], ctx.now, product.status, product.reserved, product.threshold, product.weight,
    product.dimensions, product.seoTitle, product.seoDescription, create ? 1 : current.version + 1, JSON.stringify(details)];
  if (create) ctx.append("Products", row);
  else ctx.replace("Products", source.index, row);
  const previous = create ? 0 : current.stock;
  if (product.stock !== previous) inventoryLog(id, previous, product.stock - previous, "Product save", "", "", ctx);
  if (product.status === "Active" && previous - product.reserved > product.threshold && product.stock - product.reserved <= product.threshold) {
    ctx.enqueue(id, "low-stock");
  }
  return productRecord(row);
}
function orderRecords(rows) {
  const items = new Map();
  const timeline = new Map();
  for (const row of rows.Order_Items) {
    if (!items.has(row[0])) items.set(row[0], []);
    items.get(row[0]).push({ productId: String(row[1]), name: row[3], quantity: row[4], price: row[5] });
  }
  for (const row of rows.Order_Timeline) {
    if (!timeline.has(row[1])) timeline.set(row[1], []);
    timeline.get(row[1]).push({ status: row[2], date: row[4] });
  }
  return rows.Orders.map(row => ({
    id: row[0], date: row[16], customer: { id: row[20] || "legacy-" + row[3], name: row[2], phone: row[3], email: row[4] || "" },
    archivedAt: row[26] || "", delivery: { name: row[2], phone: row[3], email: row[4] || "", address: row[5], city: row[6], state: row[7], pincode: row[8] },
    address: row.slice(5, 9).filter(Boolean).join(", "), items: items.get(row[0]) || [], shipping: row[10],
    discount: row[22] || 0, total: row[11], method: row[12] === "cod" ? "COD" : "Online", payment: paymentStatus(row[13]),
    fulfilment: orderStatus(row[14]), notes: row[24] || "", tracking: row[15] || "", courier: row[23] || "", version: row[25] || 0,
    timeline: [{ status: "Pending", date: row[16] }, ...(timeline.get(row[0]) || (row[14] !== "received" ? [{ status: orderStatus(row[14]), date: row[17] }] : []))],
  })).sort((a, b) => b.date.localeCompare(a.date));
}
function updateOrder(input, ctx) {
  const { row, index } = lookup(ctx.rows.Orders, input.id);
  if (row[26]) fail("INVALID", "Restore this deleted order before editing it.");
  const previous = orderStatus(row[14]);
  const next = input.update?.fulfilment ?? previous;
  const tracking = text(input.update?.tracking ?? row[15] ?? "", 120);
  const courier = text(input.update?.courier ?? row[23] ?? "", 100);
  const notes = text(input.update?.notes ?? row[24] ?? "", 2000);
  versionCheck(row[25], input.update?.version);
  if (previous !== next && !FLOW[previous]?.includes(next)) fail("INVALID", "Invalid fulfilment transition.");
  if (row[12] === "razorpay" && row[13] !== "paid" && ["Confirmed", "Packed", "Shipped", "Delivered"].includes(next)) fail("INVALID", "Confirm the online payment before fulfilling this order.");
  if (next === "Shipped" && (!tracking || !courier)) fail("INVALID", "Enter tracking and courier before shipping.");
  const fields = { 15: tracking, 17: ctx.now, 23: courier, 24: notes, 25: Number(row[25] || 0) + 1 };
  if (previous !== next) {
    fields[14] = next.toLowerCase();
    ctx.append("Order_Timeline", [ctx.uuid(), row[0], next, ctx.actor, ctx.now]);
    ctx.enqueue(row[0], "status:" + next);
    if (next === "Cancelled" || (next === "Returned" && input.restoreStock === true)) {
      for (const item of ctx.rows.Order_Items.filter(item => item[0] === row[0])) {
        const product = lookup(ctx.rows.Products, String(item[1]));
        const stock = product.row[9];
        integer(stock + item[4]);
        ctx.patch("Products", product.index, { 9: product.row[9] + item[4], 14: ctx.now, 22: Number(product.row[22] || 0) + 1 });
        inventoryLog(String(item[1]), stock, item[4], next, "", row[0], ctx);
      }
    }
  }
  ctx.patch("Orders", index, fields);
  return orderRecords(ctx.rows).find(order => order.id === row[0]);
}
function customerRecords(orders) {
  const records = new Map();
  for (const order of orders) {
    const { id } = order.customer;
    const previous = records.get(id) || { ...order.customer, orders: [], value: 0, lastOrder: order.date };
    previous.orders.push(order);
    previous.value += order.total;
    records.set(id, previous);
  }
  return [...records.values()];
}
function couponRecord(row) {
  return { id: row[0], code: row[1], kind: row[2], value: row[3], minimum: row[4], maximum: row[5],
    start: row[6], end: row[7], limit: row[8], active: row[9] === true };
}
function saveCoupon(action, input, ctx) {
  const source = action === "createCoupon" ? null : lookup(ctx.rows.Discounts, input.id ?? input.coupon?.id);
  if (source?.row[10]) fail("CONFLICT", "This coupon is archived.");
  if (action === "archiveCoupon") {
    ctx.patch("Discounts", source.index, { 9: false, 10: ctx.now });
    return null;
  }
  const coupon = input.coupon || {};
  const code = text(coupon.code, 32, true).toUpperCase();
  if (!/^[A-Z0-9_-]{3,32}$/.test(code) || !["Fixed", "Percentage"].includes(coupon.kind)
    || rupees(coupon.value) === 0 || (coupon.kind === "Percentage" && coupon.value > 100)) fail("INVALID", "Invalid coupon code or discount.");
  if (ctx.rows.Discounts.some(row => row[1] === code && row[0] !== source?.row[0])) fail("CONFLICT", "Coupon code already in use.");
  if (dateField(coupon.start) > dateField(coupon.end)) fail("INVALID", "Expiry must follow the start date.");
  const row = [source?.row[0] || ctx.uuid(), code, coupon.kind, coupon.value, rupees(coupon.minimum),
    coupon.kind === "Percentage" ? rupees(coupon.maximum) : 0, coupon.start, coupon.end, integer(coupon.limit, 1), flag(coupon.active), ""];
  if (source) ctx.replace("Discounts", source.index, row);
  else ctx.append("Discounts", row);
  return couponRecord(row);
}
function adminSettings(row = []) {
  return { storeName: row[0] || "BhuvaMart", businessName: row[14] || "", address: row[15] || "", logo: row[16] || "",
    email: row[1] || "", phone: row[2] || "", whatsapp: row[3] || "", shipping: row[4] ?? 49, freeShipping: row[5] ?? 999,
    cod: row[6] === true, online: row[7] === true, accepting: row[8] === "open", delivery: row[17] || "", shippingEnabled: row[18] !== false,
    shippingPolicy: row[12] || "", returnPolicy: row[13] || "", privacyPolicy: row[11] || "",
    pixel: row[19] || "", ga4: row[20] || "", maintenance: row[21] === true, announcement: row[22] || "" };
}
function saveSettings(input, ctx) {
  const settings = input.settings || {};
  const email = text(settings.email, 160);
  const logo = text(settings.logo, 1024);
  const pixel = text(settings.pixel, 20);
  const ga4 = text(settings.ga4, 32);
  if ((email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) || (logo && !/^https:\/\/[^\s]+$/.test(logo)) ||
      (pixel && !/^\d{5,20}$/.test(pixel)) || (ga4 && !/^G-[A-Z0-9]+$/.test(ga4))) {
    fail("INVALID", "Check the contact details and tracking IDs.");
  }
  const accepting = flag(settings.accepting);
  const cod = flag(settings.cod);
  const online = flag(settings.online);
  if (online && (!ctx.props.getProperty("RAZORPAY_KEY_ID") || !ctx.props.getProperty("RAZORPAY_KEY_SECRET"))) fail("INVALID", "Configure Razorpay API keys in Script Properties first.");
  if (accepting && ((!cod && !online) || !acceptsOrders(ctx.props))) fail("FORBIDDEN", "Order acceptance requires merchant approval and a payment method.");
  ctx.patch("Settings", 0, {
    0: text(settings.storeName, 100, true), 1: email, 2: text(settings.phone, 25), 3: text(settings.whatsapp, 25),
    4: rupees(settings.shipping), 5: rupees(settings.freeShipping), 6: cod, 7: online, 8: accepting ? "open" : "closed",
    14: text(settings.businessName, 140), 15: text(settings.address, 300), 16: logo, 17: text(settings.delivery, 180),
    18: flag(settings.shippingEnabled), 19: pixel, 20: ga4, 21: flag(settings.maintenance), 22: text(settings.announcement, 300),
  });
  const policies = {};
  for (const [index, key] of [[11, "privacyPolicy"], [12, "shippingPolicy"], [13, "returnPolicy"]]) {
    if (settings[key] !== undefined) policies[index] = storefrontUrl(settings[key], false);
  }
  if (Object.keys(policies).length) ctx.patch("Settings", 0, policies);
  return adminSettings(ctx.rows.Settings[0]);
}
function metrics(orders, products, input) {
  const from = dateField(input.from), to = dateField(input.to);
  if (from > to || Date.parse(to) - Date.parse(from) > 366 * 86400000) fail("INVALID", "Choose a date range of up to one year.");
  const zone = "Asia/Kolkata";
  const trend = new Map(), top = new Map();
  const statusCounts = new Map(Object.keys(FLOW).map(status => [status, 0]));
  const methodCounts = new Map([["COD", 0], ["Online", 0]]);
  const recent = [];
  let value = 0, revenue = 0;
  for (const order of orders) {
    const date = Utilities.formatDate(new Date(order.date), zone, "yyyy-MM-dd");
    if (date < from || date > to) continue;
    recent.push(order);
    const collected = order.payment === "Paid" ? money(order.total) : 0;
    const amount = money(order.total);
    value += amount;
    revenue += collected;
    const day = trend.get(date) || { date, value: 0, revenue: 0, count: 0 };
    trend.set(date, { date, value: day.value + amount, revenue: day.revenue + collected, count: day.count + 1 });
    statusCounts.set(order.fulfilment, (statusCounts.get(order.fulfilment) || 0) + 1);
    methodCounts.set(order.method, methodCounts.get(order.method) + 1);
    if (!["Cancelled", "Returned"].includes(order.fulfilment)) for (const item of order.items) {
      const sale = top.get(item.productId) || { name: item.name, value: 0, quantity: 0 };
      top.set(item.productId, { name: sale.name, quantity: sale.quantity + item.quantity, value: sale.value + money(item.price) * item.quantity });
    }
  }
  const active = products.filter(product => product.status === "Active");
  const counts = map => [...map].map(([label, count]) => ({ label, count }));
  return { value: value / 100, revenue: revenue / 100, count: recent.length, pending: statusCounts.get("Pending"),
    confirmed: statusCounts.get("Confirmed"), cancelled: statusCounts.get("Cancelled"), delivered: statusCounts.get("Delivered"), average: recent.length ? value / recent.length / 100 : 0,
    low: active.filter(product => product.stock - product.reserved <= product.threshold).length, active: active.length,
    recent: recent.slice(0, 5), trend: [...trend.values()].reverse().map(day => ({ ...day, value: day.value / 100, revenue: day.revenue / 100 })),
    statuses: counts(statusCounts), methods: counts(methodCounts),
    top: [...top.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 50).map(product => ({ ...product, value: product.value / 100 })) };
}
function dispatchAdmin(action, input, ctx) {
  const { rows } = ctx;
  if (action === "recordCodPayment") return reconcileCodPayment(input, ctx);
  if (action === "listAuditLogs") {
    const events = rows.Audit_Logs.slice().reverse().map(row => ({
      id: row[0], action: row[1], status: row[2], timestamp: row[3], actor: row[5] || "",
    }));
    return pagination(events.filter(event => searchRecords(input.search, event.action, event.actor, event.status)), input);
  }
  if (["createProduct", "updateProduct", "archiveProduct", "publishProduct", "duplicateProduct"].includes(action)) return writeProduct(action, input, ctx);
  if (action === "listAdminProducts") return pagination(rows.Products.map(productRecord).filter(product => searchRecords(input.search, product.name, product.sku, product.category)), input);
  if (action === "getAdminProduct") return productRecord(lookup(rows.Products, input.id).row);
  if (action === "listAdminCategories") return rows.Categories.map(categoryRecord);
  if (action === "archiveCategory") {
    const { row, index } = lookup(rows.Categories, input.id);
    ctx.patch("Categories", index, { 3: false, 4: ctx.now, 6: JSON.stringify({ ...catalogueDetails(row[6]), archived: true }) });
    return categoryRecord(row);
  }
  if (action === "createCategory" || action === "updateCategory") {
    const category = input.category || {};
    const name = text(category.name, 80, true);
    const slug = text(category.slug, 100, true);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) fail("INVALID", "Invalid category slug.");
    const source = action === "updateCategory" ? lookup(rows.Categories, category.id) : null;
    if (rows.Categories.some(row => row[2] === slug && row[0] !== source?.row[0])) fail("CONFLICT", "Category slug already exists.");
    const id = source?.row[0] || ctx.uuid();
    const parentId = text(category.parentId ?? source?.row[5] ?? "", 64);
    if (parentId) {
      const parent = rows.Categories.find(row => row[0] === parentId);
      if (!parent || parentId === id || parent[5] || rows.Categories.some(row => row[5] === id)) {
        fail("INVALID", "Select a top-level parent without creating a category cycle.");
      }
    }
    if (source && parentId !== (source.row[5] || "") && (ctx.rows.Products || []).some(row => {
      const details = catalogueDetails(row[23]);
      return details.categoryId === id || details.subcategoryId === id;
    })) fail("INVALID", "Reassign affected products before moving this category.");
    const previous = catalogueDetails(source?.row[6]);
    const details = {
      image: storefrontUrl(category.image ?? previous.image ?? "", false),
      description: text(category.description ?? previous.description ?? "", 500),
      order: integer(category.order ?? previous.order ?? 0, 0, 999),
      navigation: flag(category.navigation ?? previous.navigation ?? true),
      archived: flag(category.archived ?? previous.archived ?? false),
    };
    const row = [id, name, slug, flag(category.active) && !details.archived, ctx.now, parentId, JSON.stringify(details)];
    if (source) ctx.replace("Categories", source.index, row);
    else ctx.append("Categories", row);
    return categoryRecord(row);
  }
  if (action === "getSettings") return { settings: adminSettings(rows.Settings[0]), integrations: {
    gateway: false, tracking: false, appsScript: true, sheets: true, lastSync: ctx.now, healthy: !ctx.hasPendingWrite,
  } };
  if (action === "getStorefrontSettings") return readStorefrontSettings(rows.Settings[0]);
  if (["updateStorefrontSettings", "createBanner", "updateBanner", "archiveBanner", "updateHomepageSections"].includes(action)) return saveStorefront(action, input, ctx);
  if (action === "updateSettings") return saveSettings(input, ctx);
  if (["createCoupon", "updateCoupon", "archiveCoupon"].includes(action)) return saveCoupon(action, input, ctx);
  if (action === "listCoupons") return rows.Discounts.filter(row => !row[10]).map(couponRecord);
  if (action === "adjustStock") {
    const { row, index } = lookup(rows.Products, input.productId);
    const change = integer(input.change, -100000000);
    if (!change || row[9] + change < Number(row[16] || 0)) fail("STOCK", "Available stock cannot become negative.");
    const reason = text(input.reason, 120, true), notes = text(input.notes ?? "", 1000);
    ctx.patch("Products", index, { 9: integer(row[9] + change), 14: ctx.now, 22: Number(row[22] || 0) + 1 });
    const previous = row[9] - change;
    const threshold = Number(row[16] || 0) + Number(row[17] ?? 5);
    if (row[12] && previous > threshold && row[9] <= threshold) ctx.enqueue(String(row[0]), "low-stock");
    return inventoryLog(String(row[0]), previous, change, reason, notes, "", ctx);
  }
  if (action === "getInventory" || action === "getInventoryLogs") {
    const movements = rows.Inventory_Logs.slice().reverse().map(movementRecord);
    return action === "getInventory" ? { products: rows.Products.map(productRecord), movements: movements.slice(0, 250) } : pagination(movements, input);
  }
  if (action === "updateOrderStatus" || action === "updateTrackingDetails") {
    if (action === "updateTrackingDetails" && input.update?.fulfilment !== undefined) fail("INVALID", "Use the fulfilment operation.");
    return updateOrder(input, ctx);
  }
  if (action === "updateOrderDetails") return editOrderDetails(input, ctx);
  if (action === "archiveOrder" || action === "restoreOrder") return archiveAdminOrder(input, ctx, action === "restoreOrder");
  const orders = orderRecords(rows);
  if (action === "getOrder") {
    const order = orders.find(item => item.id === input.id);
    if (!order) fail("NOT_FOUND", "Order not found.");
    return order;
  }
  if (action === "listOrders" || action === "exportOrders") {
    const filtered = orders.filter(order => Boolean(order.archivedAt) === (input.deleted === true) && searchRecords(input.search, order.id, order.customer.name, order.customer.email, order.customer.phone)
      && (!input.fulfilment || order.fulfilment === input.fulfilment) && (!input.payment || order.payment === input.payment));
    if (action === "exportOrders" && filtered.length > 1000) fail("INVALID", "Narrow your filters to export up to 1,000 orders.");
    return action === "exportOrders" ? filtered : pagination(filtered, input);
  }
  if (action === "listCustomers" || action === "getCustomer") {
    const customers = customerRecords(orders);
    if (action === "listCustomers") return pagination(customers.filter(customer => searchRecords(input.search, customer.name, customer.email, customer.phone)), input);
    const customer = customers.find(item => item.id === input.id);
    if (!customer) fail("NOT_FOUND", "Customer not found.");
    return customer;
  }
  if (action === "getDashboardMetrics" || action === "getSalesReport") return metrics(orders, rows.Products.map(productRecord), input);
  fail("NOT_FOUND", "Operation not available.");
}
function runAdmin(action, input, actor, props, services, role) {
  const execute = () => {
    const writes = WRITE_ACTIONS.has(action);
    const names = [];
    if (/Product|Inventory|Stock|Metrics|Report/.test(action) || /^update(Order|Tracking)/.test(action)) names.push("Products");
    if (/Coupon/.test(action)) names.push("Discounts");
    if (/Categor|Product/.test(action)) names.push("Categories");
    if (action === "updateCategory") names.push("Products");
    if (/Settings|Banner|Homepage/.test(action)) names.push("Settings");
    if (/Order|Tracking|Customer|Metrics|Report/.test(action)) names.push("Orders", "Order_Items", "Order_Timeline");
    if (/Inventory|Stock/.test(action) || /^update(Order|Tracking)/.test(action)) names.push("Inventory_Logs");
    if (action === "listAuditLogs") names.push("Audit_Logs");
    if (action === "recordCodPayment") names.push("Orders", "Payments");
    if (writes) names.push("Write_Receipts");
    const rows = services.read(names);
    const requests = [];
    const ctx = {
      actor, role, props, rows, uuid: services.uuid, now: services.now(),
      hasPendingWrite: action === "getSettings" && Boolean(services.pending()),
      append(name, row) {
        requests.push(appends(services.tabs[name], [row]));
        rows[name]?.push(row);
      },
      patch(name, index, fields) {
        requests.push(...patchCells(services.tabs[name], index, fields));
        for (const [column, value] of Object.entries(fields)) rows[name][index][column] = value;
      },
      replace(name, index, row) { this.patch(name, index, Object.fromEntries(row.entries())); },
      enqueue(id, kind) { this.append("Notification_Queue", [this.uuid(), id, kind, "pending", 0, this.now]); },
    };
    if (!writes) return dispatchAdmin(action, input, ctx);
    const key = input.key;
    if (typeof key !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(key)) fail("INVALID", "Missing mutation key.");
    const hash = services.hash(JSON.stringify(input));
    const prior = rows.Write_Receipts.find(row => row[0] === key);
    recoverPending(services);
    if (prior) {
      if (prior[1] !== actor || prior[2] !== action || prior[3] !== hash) fail("CONFLICT", "Mutation key already used.");
      const result = JSON.parse(prior[4]);
      if (result?.receipt === "order") {
        const current = orderRecords(rows).find(order => order.id === result.id);
        if (!current) fail("UNAVAILABLE", "The saved order could not be read.");
        return current;
      }
      return result;
    }
    if (services.pending()) fail("RETRY", "Writes are paused pending reconciliation.");
    const result = dispatchAdmin(action, input, ctx);
    const saved = ["updateOrderStatus", "updateTrackingDetails", "updateOrderDetails"].includes(action) ? { receipt: "order", id: result.id } : result;
    ctx.append("Write_Receipts", [key, actor, action, hash, JSON.stringify(saved), ctx.now]);
    ctx.append("Audit_Logs", [key, action, "committed", ctx.now, "", actor]);
    services.setPending(key, "Write_Receipts");
    try { services.batch(requests); } catch { fail("RETRY", "Write outcome is uncertain. Retry the same request."); }
    services.setPending(null);
    try { CacheService.getScriptCache().remove("public-catalogue"); } catch { /* Short TTL is the fallback. */ }
    return result;
  };
  return !role && WRITE_ACTIONS.has(action) ? services.lock(execute) : execute();
}

function storefrontUrl(value, internal) {
  const url = text(value, 1024);
  if (url && !/^https:\/\/[^\s\\<>"]+$/i.test(url) &&
      !(internal && /^\/(?![\/\\])[^\s\\<>"]*$/.test(url))) fail("INVALID", "Use a valid HTTPS URL or permitted store path.");
  return url;
}
function validateStorefrontContent(input) {
  if (!input || !Array.isArray(input.banners) || !Array.isArray(input.sections) || !Array.isArray(input.social) ||
      input.banners.length > 8 || input.sections.length > 12 || input.social.length > 6) {
    fail("INVALID", "Check the storefront content and item limits.");
  }
  const media = item => ({
    id: item?.id === undefined ? undefined : storefrontId(item.id),
    heading: text(item?.heading || "", 140), description: text(item?.description || "", 500),
    image: storefrontUrl(item?.image || "", false), mobileImage: storefrontUrl(item?.mobileImage || "", false),
    buttonLabel: text(item?.buttonLabel || "", 60), destination: storefrontUrl(item?.destination || "", true),
    order: integer(item?.order, 0, 999), active: flag(item?.active) && item.archived !== true,
    ...(item.archived === true && { archived: true }),
  });
  const result = {
    announcementText: text(input.announcementText || "", 300), announcementActive: flag(input.announcementActive),
    announcementUrl: storefrontUrl(input.announcementUrl || "", true), tagline: text(input.tagline || "", 200),
    footer: text(input.footer || "", 1000),
    banners: input.banners.map(media),
    sections: input.sections.map(item => {
      if (!["featured", "category", "new", "bestsellers", "banner", "imageText"].includes(item?.type) ||
          !Array.isArray(item.productIds) || item.productIds.length > 20) fail("INVALID", "Check the homepage section type and selections.");
      return { ...media(item), type: item.type, categoryId: text(item.categoryId || "", 64),
        productIds: [...new Set(item.productIds.map(id => text(id, 64, true)))] };
    }),
    social: input.social.map(item => ({ label: text(item?.label, 60, true), url: storefrontUrl(item?.url, false) })),
  };
  if (JSON.stringify(result).length > 35000) fail("INVALID", "Shorten the storefront content before saving.");
  return result;
}
