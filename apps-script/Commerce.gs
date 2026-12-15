const TABLES = {
  Products: "product_id sku slug name short_description description category mrp selling_price stock_quantity image_urls specifications active created_at updated_at",
  Orders: "order_id idempotency_key customer_name phone email address city state pincode subtotal shipping_charge total_amount payment_method payment_status order_status tracking_number created_at updated_at request_hash cod_purchase_approved",
  Order_Items: "order_id product_id sku product_name quantity unit_price total_price",
  Inventory_Logs: "log_id product_id order_id previous_stock quantity_change remaining_stock reason timestamp",
  Settings: "store_name support_email support_phone whatsapp_number shipping_charge free_shipping_threshold cod_enabled online_payment_enabled store_status order_email cod_purchase_enabled privacy_policy_url shipping_policy_url returns_policy_url",
  Audit_Logs: "event_id action status timestamp error_message",
};

function fail(code, message) {
  const error = new Error(message);
  error.publicCode = code;
  throw error;
}

function field(value, max, required = true) {
  if (typeof value !== "string" || value.length > max || /[\x00-\x1f\x7f]/.test(value)) {
    fail("INVALID", "Check the information entered.");
  }
  const result = value.trim();
  if (required && !result) fail("INVALID", "Complete all required fields.");
  return result;
}

function normalizeLines(lines) {
  if (!Array.isArray(lines) || !lines.length || lines.length > 20) {
    fail("INVALID", "Add between 1 and 20 different products.");
  }
  const seen = new Set();
  return lines.map((line) => {
    const { productId, quantity } = line || {};
    if (typeof productId !== "string" || !/^[\w-]{1,64}$/.test(productId) ||
        seen.has(productId) || !Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      fail("INVALID", "Check the products and quantities in your cart.");
    }
    seen.add(productId);
    return { productId, quantity };
  }).sort((a, b) => a.productId.localeCompare(b.productId));
}

function customerDetails(customer) {
  const input = customer || {};
  const result = {
    name: field(input.name, 100),
    phone: field(input.phone, 18).replace(/\s/g, "").replace(/^\+91/, ""),
    email: field(input.email ?? "", 160, false),
    address: field(input.address, 300),
    city: field(input.city, 80),
    state: field(input.state, 80),
    pincode: field(input.pincode, 6),
  };
  if (!/^[6-9]\d{9}$/.test(result.phone) || !/^[1-9]\d{5}$/.test(result.pincode) ||
      (result.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email))) {
    fail("INVALID", "Enter a valid Indian mobile number, PIN code and email if supplied.");
  }
  return result;
}

function money(value) {
  if (typeof value !== "number" || value < 0) return null;
  const cents = Math.round(value * 100);
  return Number.isSafeInteger(cents) && Math.abs(value * 100 - cents) < 0.000001 ? cents : null;
}

const CATALOGUE_FIELDS = {
  categoryId: 64, subcategoryId: 64, videoUrl: 1024, material: 100, grade: 100,
  thickness: 100, packageContents: 1000, usage: 2000, care: 2000, warranty: 1000,
  benefits: 2000, variantGroup: 100, variantLabel: 100,
};
function catalogueDetails(value) {
  try {
    const data = JSON.parse(value || "{}");
    return data && typeof data === "object" && !Array.isArray(data) ? data : {};
  } catch (_) { return {}; }
}
function publicDetails(data) {
  const result = {};
  for (const key of Object.keys(CATALOGUE_FIELDS)) {
    if (typeof data[key] === "string" && data[key] && (key !== "videoUrl" || /^https:\/\/[^\s]+$/i.test(data[key]))) result[key] = data[key];
  }
  if (data.featured === true) result.featured = true;
  if (Array.isArray(data.attributes)) result.attributes = data.attributes.filter(item =>
    item && typeof item.name === "string" && typeof item.value === "string");
  if (Array.isArray(data.reviews) || Array.isArray(data.customerReviews)) result.reviews = [...(data.reviews || []), ...(data.customerReviews || [])]
    .filter(review => review && typeof review.source === "string" && review.source.trim() &&
      typeof review.name === "string" && typeof review.comment === "string" &&
      Number.isInteger(review.rating) && review.rating >= 1 && review.rating <= 5)
    .map(({ name, comment, rating, id, date }) => ({ name, comment, rating, ...(id ? { id, date } : {}) }));
  return result;
}
function needsClaimApproval(product, category) {
  return product.regulated === true || /health|personal[ -]care|nebuli[sz]/i.test([category, product.name, product.slug].join(" "));
}
function publicProducts(rows) {
  return rows.flatMap((row, index) => {
    const [id, sku, slug, name, shortDescription, description, category, mrp, price, stock, images, specifications, active] = row;
    const details = catalogueDetails(row[23]);
    if (needsClaimApproval({ ...details, name, slug }, category) &&
        !(typeof details.supplierDocumentation === "string" && details.supplierDocumentation.trim() && details.approvedClaims === true)) return [];
    if (active !== true || (row[15] && row[15] !== "Active")) return [];
    if (!(typeof id === "string" || Number.isSafeInteger(id)) || !/^[\w-]{1,64}$/.test(String(id)) ||
        !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(slug)) || !sku || !name ||
        money(price) === null || !Number.isSafeInteger(stock) || stock < 0) {
      fail("UNAVAILABLE", "The catalogue is temporarily unavailable.");
    }
    return [{
      row: index + 2, id: String(id), sku: String(sku), slug: String(slug), name: String(name),
      shortDescription: String(shortDescription || ""), description: String(description || ""),
      category: String(category || ""), mrp: money(mrp) !== null && mrp >= price ? mrp : null,
      price, stock: Math.max(0, stock - Number(row[16] || 0)), rawStock: stock, threshold: Number(row[17] ?? 5), version: row[22], images: String(images || "").split(/\s+/).filter(storeHttps).slice(0, 10),
      specifications: String(specifications || ""), ...publicDetails(details),
      weight: String(row[18] || ""), dimensions: String(row[19] || ""),
      seoTitle: String(row[20] || ""), seoDescription: String(row[21] || ""), createdAt: String(row[13] || ""),
    }];
  });
}

function storeSettings(row = []) {
  const [name, email, phone, whatsapp, shipping, threshold, cod, , status, orderEmail, codPurchase, privacy, delivery, returns] = row;
  const secureUrl = storeHttps;
  return {
    announcement: catalogueDetails(row[23]).announcementActive === false ? "" : String(row[22] || ""), deliveryText: String(row[17] || ""),
    name: String(name || "BhuvaMart"), email: String(email || ""), phone: String(phone || ""),
    whatsapp: String(whatsapp || "").replace(/\D/g, ""), shipping: money(shipping),
    threshold: money(threshold), cod: cod === true && row[18] !== false, online: row[7] === true, open: status === "open" && row[21] !== true,
    orderEmail: String(orderEmail || ""), codPurchase: codPurchase === true,
    privacy: secureUrl(privacy), delivery: secureUrl(delivery), returns: secureUrl(returns),
  };
}

function getProducts(rows) {
  const products = publicProducts(rows);
  if (new Set(products.map((item) => item.id)).size !== products.length ||
      new Set(products.map((item) => item.slug)).size !== products.length) {
    fail("UNAVAILABLE", "The catalogue is temporarily unavailable.");
  }
  return products;
}

function quoteCart(lines, products, settings, coupon) {
  const items = lines.map(({ productId, quantity }) => {
    const product = products.find((item) => item.id === productId);
    if (!product) fail("NOT_FOUND", "A product in your cart is no longer available.");
    if (product.stock < quantity) fail("STOCK", "Stock changed. Please update your cart.");
    return { productId, sku: product.sku, name: product.name, quantity, unitPrice: money(product.price), product };
  });
  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const shipping = 0;
  if (!Number.isSafeInteger(subtotal + shipping)) fail("UNAVAILABLE", "The order quote is temporarily unavailable.");
  const discount = coupon ? discountFor(coupon, subtotal) : 0;
  return { items, subtotal, shipping, total: subtotal + shipping - discount,
    ...(coupon && { couponCode: coupon.code, couponId: coupon.id, discount }) };
}

function publicQuote(quote) {
  const { subtotal, shipping, total } = quote;
  return { subtotal, shipping, total, ...(quote.couponCode && { couponCode: quote.couponCode, discount: quote.discount }), items: quote.items.map(({ product, ...item }) => item) };
}

function quoteToken(quote, services) {
  return services.hash("quote:" + JSON.stringify(quote.couponId ? { ...publicQuote(quote), couponId: quote.couponId } : publicQuote(quote)));
}

function receiptFrom(order, rows) {
  return {
    orderId: order[0], subtotal: money(order[9]), shipping: money(order[10]), total: money(order[11]),
    ...(order[21] && { discount: money(order[22]) }), paymentMethod: order[12], paymentStatus: order[13], codPurchase: order[19] === true,
    items: rows.filter((row) => row[0] === order[0]).map((row) => ({
      productId: row[1], sku: row[2], name: row[3], quantity: row[4], unitPrice: money(row[5]),
    })),
  };
}

function createOrder(input, services, clientKey) {
  const { key, total, token } = input;
  if (typeof key !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(key) ||
      !Number.isSafeInteger(total) || total < 0 || typeof token !== "string" ||
      !/^[a-f0-9]{64}$/.test(token) || !["cod", "razorpay"].includes(input.paymentMethod)) {
    fail("INVALID", "The order request is invalid.");
  }
  const lines = normalizeLines(input.items);
  const customer = customerDetails(input.customer);
  const couponCode = input.couponCode ? normalizeCoupon(input.couponCode) : "";
  const fingerprint = services.hash(JSON.stringify({ lines, customer, total, token, ...(input.paymentMethod === "razorpay" && { paymentMethod: "razorpay" }), ...(couponCode && { couponCode }) }));
  const result = services.lock(() => {
    const rows = services.read(["Orders", "Products", "Settings", ...(services.schema2 ? ["Customers", "Discounts", "Categories"] : [])]);
    const pending = services.pending();
    if (services.schema2) recoverPending(services);
    else if (pending && (rows.Orders.some((order) => order[0] === pending) ||
        services.read(["Inventory_Logs"]).Inventory_Logs.some((log) => log[0] === pending))) {
      services.setPending(null);
    }
    const existing = rows.Orders.find((order) => order[1] === key);
    if (existing) {
      if (existing[18] !== fingerprint) fail("CONFLICT", "An order already uses this submission key.");
      return { receipt: receiptFrom(existing, services.read(["Order_Items"]).Order_Items) };
    }
    if (services.pending()) fail("RETRY", "Order processing is temporarily paused. Retry this submission later.");
    if (services.schema2 && !services.accepting) fail("CLOSED", "Checkout is currently unavailable.");
    services.limit(clientKey);
    const settings = storeSettings(rows.Settings[0]);
    if (!settings.open) fail("CLOSED", "Checkout is currently unavailable.");
    if (input.paymentMethod === "cod" ? !settings.cod : !settings.online || !services.razorpayEnabled) fail("CLOSED", "This payment method is currently unavailable.");
    let coupon = null;
    if (couponCode) {
      try { coupon = enabledCoupon(couponCode, rows, services.now()); }
      catch (error) {
        if (error.publicCode === "INVALID") fail("PRICE_CHANGED", "Your coupon is no longer available. Refresh your quote.");
        throw error;
      }
    }
    let quote;
    try { quote = quoteCart(lines, availableCatalogue(rows.Products, rows.Categories || []), settings, coupon); }
    catch (error) {
      if (coupon && error.publicCode === "INVALID") fail("PRICE_CHANGED", "Your coupon no longer applies to this order.");
      throw error;
    }
    if (quote.total !== total || quoteToken(quote, services) !== token) {
      fail("PRICE_CHANGED", "Your quote changed. Review the current quote.");
    }
    const id = services.uuid();
    const now = services.now();
    const { name, phone, email, address, city, state, pincode } = customer;
    const order = [id, key, name, phone, email, address, city, state, pincode, quote.subtotal / 100,
      quote.shipping / 100, quote.total / 100, input.paymentMethod, "pending", "received", "", now, now, fingerprint, input.paymentMethod === "cod" && settings.codPurchase];
    const extras = [];
    if (services.schema2) {
      const customerIndex = rows.Customers.findIndex(row => String(row[2]) === phone);
      const customerId = customerIndex < 0 ? services.uuid() : rows.Customers[customerIndex][0];
      if (customerIndex < 0) extras.push(appends(services.tabs.Customers, [[customerId, name, phone, email, now]]));
      else extras.push(...patchCells(services.tabs.Customers, customerIndex, { 1: name, 3: email, 4: now }));
      order.push(customerId, quote.couponId || "", (quote.discount || 0) / 100, "", "", 1);
      extras.push(appends(services.tabs.Payments, [[services.uuid(), id, input.paymentMethod === "cod" ? "COD" : "Razorpay", "Pending", quote.total, "", now]]));
      const jobs = [[email, "customer"], [services.notificationEmail || settings.orderEmail, "owner"]].filter(([recipient]) => recipient)
        .map(([, kind]) => [services.uuid(), id, kind, "pending", 0, now]);
      for (const { product, quantity } of quote.items) {
        if (product.stock > product.threshold && product.stock - quantity <= product.threshold) {
          jobs.push([services.uuid(), product.id, "low-stock", "pending", 0, now]);
        }
      }
      if (jobs.length) extras.push(appends(services.tabs.Notification_Queue, jobs));
    }
    const items = quote.items.map((item) => [
      id, item.productId, item.sku, item.name, item.quantity, item.unitPrice / 100, item.quantity * item.unitPrice / 100,
    ]);
    const changes = quote.items.map(({ product, quantity }) => ({
      row: product.row, version: services.schema2 ? Number(product.version || 0) + 1 : undefined, log: [services.uuid(), product.id, id, product.rawStock, -quantity, product.rawStock - quantity, input.paymentMethod + " order received", now],
    }));
    services.setPending(id, "Orders");
    try {
      services.commit(order, items, changes, [services.uuid(), "create_order", "committed", now, ""], extras);
    } catch {
      // A failed response does not prove that Sheets rejected the batch.
      fail("RETRY", "This order may have been saved. Retry this same submission later.");
    }
    services.setPending(null);
    return { receipt: receiptFrom(order, items), email, orderEmail: settings.orderEmail };
  });
  if (!services.schema2 && (result.email || result.orderEmail)) {
    try {
      services.notify(result.receipt, result.email, result.orderEmail);
    } catch {
      // Notifications are best effort after the order is committed.
    }
  }
  return result.receipt;
}

function operate(action, input, services, clientKey) {
  if (action === "payment-order") return prepareRazorpayOrder(input, services, clientKey);
  if (action === "payment-verify") return verifyRazorpayPayment(input, services);
  if (action === "order" && input.paymentMethod !== "cod") fail("INVALID", "Use the payment checkout to pay online.");
  if (action === "order") return createOrder(input, services, clientKey);
  const rows = services.read(["Products", "Settings", ...(services.schema2 && (input.couponCode || action === "coupon") ? ["Orders", "Discounts"] : []), ...(services.schema2 && ["categories", "catalogue", "product", "quote", "coupon"].includes(action) ? ["Categories"] : []), ...(services.schema2 && action === "catalogue" ? ["Orders", "Order_Items"] : [])]);
  const settings = storeSettings(rows.Settings[0]);
  const categoryRows = rows.Categories || [];
  const products = availableCatalogue(rows.Products, categoryRows);
  if (services.schema2 && !services.accepting) { settings.cod = false; settings.online = false; }
  let categories, bestsellers, newArrivals;
  if (["categories", "catalogue"].includes(action)) {
    const legacy = new Map(products.filter(product => product.category).map(product => [product.category.toLowerCase(), { name: product.category }]));
    for (const row of rows.Categories || []) {
      const key = String(row[1]).toLowerCase();
      legacy.delete(key);
    }
    const managed = categoryRows.filter(row => row[3] === true && !catalogueDetails(row[6]).archived &&
      products.some(product => product.categoryId === row[0] || product.subcategoryId === row[0] ||
        (!product.categoryId && product.category.toLowerCase() === String(row[1]).toLowerCase())))
      .map(row => {
        const details = catalogueDetails(row[6]);
        return { id: row[0], name: row[1], slug: row[2], parentId: row[5] || "",
          image: storeHttps(details.image), description: details.description || "", order: details.order || 0, navigation: details.navigation !== false };
      }).sort((a, b) => a.order - b.order);
    categories = [...managed.filter(item => !item.parentId || managed.some(parent => parent.id === item.parentId)),
      ...[...legacy.values()].flatMap(category => {
        const slug = category.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        return slug && !(rows.Categories || []).some(row => row[2] === slug) ? [{ ...category, slug }] : [];
      })];
    if (action === "categories") return categories;
    const delivered = new Set((rows.Orders || []).filter(row => row[14] === "delivered").map(row => row[0]));
    const sales = new Map();
    for (const row of rows.Order_Items || []) {
      if (delivered.has(row[0]) && Number.isSafeInteger(row[4]) && row[4] > 0) {
        sales.set(String(row[1]), (sales.get(String(row[1])) || 0) + row[4]);
      }
    }
    const now = Date.parse(services.now());
    newArrivals = products.filter(product => {
      const age = now - Date.parse(product.createdAt);
      return age >= 0 && age < 30 * 86400000;
    }).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).map(product => product.id);
    bestsellers = products.filter(product => sales.has(product.id))
      .sort((a, b) => sales.get(b.id) - sales.get(a.id)).slice(0, 4).map(product => product.id);
  }
  if (action === "quote" || action === "coupon") {
    const coupon = input.couponCode || action === "coupon" ? enabledCoupon(normalizeCoupon(input.couponCode), rows, services.now()) : null;
    const quote = quoteCart(normalizeLines(input.items), products, settings, coupon);
    return { ...publicQuote(quote), token: quoteToken(quote, services) };
  }
  if (action === "catalogue" || action === "settings") {
    const result = {
      categories, bestsellers, newArrivals,
      storefront: publicStorefrontContent(rows.Settings[0], products, categories || []),
      products: products.map(({ row, stock, rawStock, threshold, version, ...product }) => ({ ...product, available: stock > 0 })),
      settings: { name: settings.name, email: settings.email, phone: settings.phone, whatsapp: settings.whatsapp,
        open: settings.open, cod: settings.cod, pixel: String(rows.Settings[0]?.[19] || ""),
        online: settings.online && !!services.razorpayEnabled,
        privacy: settings.privacy, delivery: settings.delivery, returns: settings.returns,
        announcement: settings.announcement, deliveryText: settings.deliveryText, logo: storeHttps(rows.Settings[0]?.[16]) },
    };
    return action === "settings" ? result.settings : result;
  }
  if (action === "product") {
    const product = products.find((item) => item.id === input.identifier || item.slug === input.identifier);
    if (!product) fail("NOT_FOUND", "Product not found.");
    const { row, stock, rawStock, threshold, version, ...details } = product;
    return { ...details, available: stock > 0 };
  }
  fail("NOT_FOUND", "Operation not available.");
}

function storeHttps(value) {
  return typeof value === "string" && /^https:\/\/[^\s\\<>"]+$/i.test(value) ? value : "";
}
function storeLink(value) {
  return storeHttps(value) || (typeof value === "string" && /^\/(?![\/\\])[^\s\\<>"]*$/.test(value) ? value : "");
}
function publicStorefrontContent(row, products, categories) {
  const content = readStorefrontSettings(row);
  const ordered = values => (Array.isArray(values) ? values : []).filter(item => item?.active === true && item.archived !== true).sort((a, b) => a.order - b.order);
  const media = ({ id, heading, description, image, mobileImage, buttonLabel, destination, order }) =>
    ({ id, heading, description, image: storeHttps(image), mobileImage: storeHttps(mobileImage), buttonLabel, destination: storeLink(destination), order });
  return {
    announcementText: (content.announcementActive === true || content.announcementActive === undefined) ? String(row?.[22] || "") : "",
    announcementUrl: content.announcementActive ? storeLink(content.announcementUrl) : "", tagline: content.tagline || "", footer: content.footer || "",
    social: (Array.isArray(content.social) ? content.social : []).filter(item => storeHttps(item?.url)).map(({ label, url }) => ({ label, url })),
    banners: ordered(content.banners).map(media),
    sections: ordered(content.sections)
      .filter(item => (item.type !== "category" || categories.some(category => category.id === item.categoryId)) &&
        (!item.productIds?.length || products.some(product => item.productIds.includes(product.id))))
      .map(item => ({ ...media(item), type: item.type, categoryId: item.categoryId,
        productIds: (Array.isArray(item.productIds) ? item.productIds : []).filter(id => products.some(product => product.id === id)) })),
  };
}

function submitProductReview(input, services, clientKey) {
  const productId = field(input.productId, 64);
  const name = field(input.name, 80);
  const comment = typeof input.comment === "string" ? input.comment.trim() : "";
  field(comment.replace(/[\r\n\t]/g, " "), 800);
  if (comment.length < 10 || !Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) fail("INVALID", "Choose a rating and write at least 10 characters.");
  const rows = services.read(["Products", "Categories"]);
  if (!availableCatalogue(rows.Products, rows.Categories).some(product => product.id === productId)) fail("NOT_FOUND", "Product is unavailable.");
  const index = rows.Products.findIndex(row => row[0] === productId);
  const details = catalogueDetails(rows.Products[index][23]);
  const reviews = details.customerReviews || [];
  if (reviews.length >= 40) fail("UNAVAILABLE", "This product is not accepting more reviews right now.");
  const fingerprint = services.hash(clientKey + ":" + productId);
  if (reviews.some(review => review.fingerprint === fingerprint)) fail("CONFLICT", "You have already reviewed this product.");
  services.limit(clientKey);
  const review = { id: services.uuid(), name, comment, rating: input.rating, date: services.now() };
  details.customerReviews = [...reviews, { ...review, source: "customer", fingerprint }];
  const serialized = JSON.stringify(details);
  if (serialized.length > 45000) fail("UNAVAILABLE", "This product is not accepting more reviews right now.");
  services.batch(patchCells(services.tabs.Products, index, { 23: serialized, 22: Number(rows.Products[index][22] || 0) + 1 }));
  return review;
}
