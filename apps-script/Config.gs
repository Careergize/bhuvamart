const PUBLIC_ALIASES = Object.freeze({
  listProducts: "catalogue", getProduct: "product", listCategories: "categories",
  getPublicSettings: "settings", getStorefront: "catalogue", listFeaturedProducts: "catalogue",
  validateCart: "quote", validateCoupon: "coupon", createOrder: "order",
});
const ADMIN_ALIASES = Object.freeze({
  getStorefrontConfiguration: "getStorefrontSettings",
  updateStorefrontConfiguration: "updateStorefrontSettings",
});

function isUuid(value) {
  return typeof value === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
}

function claimAdminNonce(props, nonce, now) {
  const minute = Math.floor(now / 60000);
  const prefix = "admin_nonce_";
  const current = prefix + nonce.toLowerCase();
  // The caller holds the script lock. Cache eviction cannot bypass this check.
  for (const [key, value] of Object.entries(props.getProperties())) {
    if (!key.startsWith(prefix)) continue;
    if (Number(value) < minute - 3) props.deleteProperty(key);
    else if (key === current) fail("CONFLICT", "Request already processed.");
  }
  props.setProperty(current, String(minute));
}

function publicResult(action, input, data) {
  if (action === "getStorefront") return { ...data.storefront, settings: data.settings };
  if (action === "listProducts" || action === "listFeaturedProducts") {
    const items = data.products.filter(item => (action === "listProducts" || item.featured) &&
      searchRecords(input.search, item.name, item.sku, item.category));
    return pagination(items, input);
  }
  return data;
}

function acceptsOrders(props) {
  return (props.getProperty("ACCEPT_ORDERS") ?? props.getProperty("ALLOW_ORDER_ACCEPTANCE")) === "true";
}

function validateConfiguration() {
  const props = PropertiesService.getScriptProperties();
  const missing = ["SPREADSHEET_ID", "ENVIRONMENT"].filter(key => !props.getProperty(key));
  const invalid = [];
  const secret = props.getProperty("API_SHARED_SECRET") || props.getProperty("PROXY_SECRET");
  if (!secret) missing.push("API_SHARED_SECRET");
  else if (secret.length < 32) invalid.push("API_SHARED_SECRET");
  const environment = props.getProperty("ENVIRONMENT");
  if (environment && !["production", "test"].includes(environment)) invalid.push("ENVIRONMENT");
  if (environment === "test" && props.getProperty("TEST_SPREADSHEET_ID") !== props.getProperty("SPREADSHEET_ID")) {
    invalid.push("TEST_SPREADSHEET_ID");
  }
  if (props.getProperty("SCHEMA_VERSION") !== SCHEMA_VERSION || !props.getProperty("TAB_IDS")) {
    invalid.push("SCHEMA_VERSION");
  }
  for (const key of ["ACCEPT_ORDERS", "ALLOW_ORDER_ACCEPTANCE", "ALLOW_COD_RECONCILIATION", "ENABLE_EMAIL_NOTIFICATIONS"]) {
    const value = props.getProperty(key);
    if (value !== null && !["true", "false"].includes(value)) invalid.push(key);
  }
  return { valid: missing.length === 0 && invalid.length === 0, missing, invalid };
}
