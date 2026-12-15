function doGet(event) {
  if (event?.parameter?.action === "health") return envelope(Utilities.getUuid(), { reachable: true });
  return envelope(Utilities.getUuid(), null, { code: "UNAUTHORIZED", message: "Use the store gateway." });
}

function doPost(event) {
  const requestId = Utilities.getUuid();
  try {
    const contents = event?.postData?.contents;
    if (typeof contents !== "string" || contents.length > 90000 || Number(event.postData.length || 0) > 90000) fail("INVALID", "Invalid request body.");
    let signed;
    try { signed = JSON.parse(contents); } catch { fail("INVALID", "Invalid request body."); }
    const props = PropertiesService.getScriptProperties();
    let decoded = signed;
    // Accept the older envelope during frontend cutover; no signature is required.
    if (typeof signed?.payload === "string") {
      try { decoded = JSON.parse(signed.payload); } catch { fail("INVALID", "Invalid request payload."); }
    }
    const { at, action: requested, input, clientKey } = decoded || {};
    const action = Object.prototype.hasOwnProperty.call(PUBLIC_ALIASES, requested) ? PUBLIC_ALIASES[requested] : requested;
    if (!Number.isSafeInteger(at) || Math.abs(Date.now() - at) > 90000 || !/^[a-f0-9]{64}$/.test(clientKey)) {
      fail("UNAUTHORIZED", "Request expired.");
    }
    if (typeof action !== "string" || !input || typeof input !== "object" || Array.isArray(input)) fail("INVALID", "Invalid request.");
    const cache = CacheService.getScriptCache();
    if (action.startsWith("admin:")) {
      const name = action.slice(6);
      const operation = Object.prototype.hasOwnProperty.call(ADMIN_ALIASES, name) ? ADMIN_ALIASES[name] : name;

      if (![...ADMIN_ACTIONS, "loginAttempt", "loginDenied", "login", "logout", "listUsers",
        "provisionUser", "updateUser", "setUserPassword", "passwordLookup", "passwordSession", "simplePasswordLogin", "listSecurityAuditLogs"].includes(operation)) fail("NOT_FOUND", "Operation not available.");
      if (props.getProperty("SCHEMA_VERSION") !== SCHEMA_VERSION) fail("UNAVAILABLE", "Initialize the database before using the admin API.");
      const data = scriptLock(() => {
        const rateKey = "admin-rate:" + clientKey + ":" + Math.floor(Date.now() / 60000);
        const count = Number(cache.get(rateKey) || 0);
        if (count >= 90) fail("RATE_LIMIT", "Too many administrator requests.");

        cache.put(rateKey, String(count + 1), 65);
        return runOpenAdmin(operation, input, props, sheetServices(props));
      });
      return envelope(requestId, data);
    }
    if (!["review", "catalogue", "product", "quote", "order", "payment-order", "payment-verify", "categories", "settings", "coupon", "health"].includes(action)) fail("NOT_FOUND", "Operation not available.");
    if (["quote", "coupon", "payment-order", "payment-verify", "health", "catalogue", "product", "categories", "settings"].includes(action)) {
      const rateKey = "public-rate:" + clientKey + ":" + Math.floor(Date.now() / 60000);
      const count = Number(cache.get(rateKey) || 0);
      if (count >= 90) fail("RATE_LIMIT", "Too many requests.");
      cache.put(rateKey, String(count + 1), 65);
    }
    if (props.getProperty("SCHEMA_VERSION") !== SCHEMA_VERSION) fail("UNAVAILABLE", "Initialize the database first.");
    if (action === "health") {
      const services = sheetServices(props);
      const { Settings } = services.read(["Settings"]);
      return envelope(requestId, { healthy: Settings.length === 1 && Boolean(Settings[0][0]) && !services.pending() });
    }
    const cached = action === "catalogue" ? cache.get("public-catalogue") : null;
    if (cached) return envelope(requestId, publicResult(requested, input, JSON.parse(cached)));
    const args = requested === "getProduct" ? { identifier: input.identifier ?? input.id } : input;
    const data = action === "review" ? scriptLock(() => submitProductReview(args, sheetServices(props), clientKey)) : operate(action, args, sheetServices(props), clientKey);
    if (action === "catalogue") {
      const serialized = JSON.stringify(data);
      if (serialized.length < 30000) cache.put("public-catalogue", serialized, 15);
    }
    if (["review", "order", "payment-order", "payment-verify"].includes(action)) {
      try { cache.remove("public-catalogue"); } catch { /* The public cache expires shortly. */ }
    }
    return envelope(requestId, publicResult(requested, input, data));
  } catch (error) {
    if (!error.publicCode) console.error("BhuvaMart request failed: " + requestId);
    return envelope(requestId, null, { code: error.publicCode || "UNAVAILABLE",
      message: error.publicCode ? error.message : "The store is temporarily unavailable." });
  }
}
function envelope(requestId, data, error) {
  return jsonResponse({ success: !error, data: error ? null : data, error: error || null,
    requestId, timestamp: new Date().toISOString() });
}
function jsonResponse(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

function bytesHex(bytes) {
  return bytes.map((byte) => (byte & 255).toString(16).padStart(2, "0")).join("");
}

function hmac(message, secret) {
  return bytesHex(Utilities.computeHmacSha256Signature(message, secret, Utilities.Charset.UTF_8));
}

function equalSignature(actual, expected) {
  if (typeof actual !== "string" || actual.length !== expected.length) return false;
  let difference = 0;
  for (let i = 0; i < expected.length; i++) difference |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return difference === 0;
}

function scriptLock(work) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(8000)) fail("RETRY", "The store is busy. Try again shortly.");
  try {
    return work();
  } finally {
    lock.releaseLock();
  }
}

function cell(value) {
  // Explicit stringValue keeps leading =, +, - and @ literal rather than writing formulas.
  if (typeof value === "string") return { userEnteredValue: { stringValue: value } };
  if (typeof value === "number") return { userEnteredValue: { numberValue: value } };
  if (typeof value === "boolean") return { userEnteredValue: { boolValue: value } };
  return {};
}

function appends(sheetId, rows) {
  return { appendCells: { sheetId, rows: rows.map((row) => ({ values: row.map(cell) })), fields: "userEnteredValue" } };
}

function stockUpdate(sheetId, row, stock, timestamp, version) {
  const productColumns = tableColumnIndexes("Products");
  return patchCells(sheetId, row - 2, {
    [productColumns.stock_quantity]: stock,
    [productColumns.updated_at]: timestamp,
    ...(version !== undefined && { [productColumns.version]: version }),
  });
}

function sheetServices(props) {
  const spreadsheetId = props.getProperty("SPREADSHEET_ID");
  if (!spreadsheetId) fail("UNAVAILABLE", "The store is temporarily unavailable.");
  const tabs = JSON.parse(props.getProperty("TAB_IDS") || "{}");
  return {
    lock: scriptLock,
    schema2: props.getProperty("SCHEMA_VERSION") === SCHEMA_VERSION,
    accepting: acceptsOrders(props),
    razorpayEnabled: !!(props.getProperty("RAZORPAY_KEY_ID") && props.getProperty("RAZORPAY_KEY_SECRET")),
    razorpayKeyId: props.getProperty("RAZORPAY_KEY_ID"),
    razorpay: (path, body) => razorpayRequest(props, path, body),
    razorpaySignature: message => hmac(message, props.getProperty("RAZORPAY_KEY_SECRET")),
    tabs,
    notificationEmail: props.getProperty("NOTIFICATION_EMAIL"),
    batch: requests => Sheets.Spreadsheets.batchUpdate({ requests }, spreadsheetId),
    uuid: () => Utilities.getUuid(),
    now: () => new Date().toISOString(),
    hash: (value) => hmac(value, props.getProperty("ORDER_HASH_SECRET") || props.getProperty("API_SHARED_SECRET") || props.getProperty("PROXY_SECRET")),
    pending: () => props.getProperty("UNCERTAIN_ORDER"),
    setPending: (id, table) => id ? props.setProperty("UNCERTAIN_ORDER", JSON.stringify({ id, table, at: new Date().toISOString() })) : props.deleteProperty("UNCERTAIN_ORDER"),
    limit: (clientKey) => {
      const cache = CacheService.getScriptCache();
      const window = Math.floor(Date.now() / 600000);
      const key = "orders:" + window + ":" + clientKey;
      const global = "order-total:" + window;
      const counts = cache.getAll([key, global]);
      const count = Number(counts[key] || 0);
      const total = Number(counts[global] || 0);
      if (count >= 8 || total >= 60) fail("RATE_LIMIT", "Too many submissions. Try again later.");
      cache.putAll({ [key]: String(count + 1), [global]: String(total + 1) }, 600);
    },
    read: (names) => {
      const { valueRanges } = Sheets.Spreadsheets.Values.batchGet(spreadsheetId, {
        ranges: names.map((name) => name + "!A2:" + columnLetters(tableColumns(name).length)),
        valueRenderOption: "UNFORMATTED_VALUE",
      });
      if (valueRanges.some(item => (item.values?.length || 0) > 20000)) fail("UNAVAILABLE", "The store data needs archival.");
      return Object.fromEntries(names.map((name, index) => [name, valueRanges[index]?.values || []]));
    },
    commit: (order, items, changes, audit, extras = []) => {
      Sheets.Spreadsheets.batchUpdate({ requests: [
        appends(tabs.Orders, [order]), appends(tabs.Order_Items, items),
        ...changes.flatMap(({ row, log, version }) => stockUpdate(tabs.Products, row, log[5], log[7], version)),
        appends(tabs.Inventory_Logs, changes.map(({ log }) => log)), appends(tabs.Audit_Logs, [audit]), ...extras,
      ] }, spreadsheetId);
    },
    notify: (receipt, customerEmail, ownerEmail) => {
      const recipients = [[customerEmail, "customer"], [ownerEmail, "owner"]];
      for (const [to, recipient] of recipients) {
        if (!to) continue;
        try {
          MailApp.sendEmail(to, "BhuvaMart order " + receipt.orderId,
            "Order received: " + receipt.orderId + "\nTotal payable on delivery: INR " + (receipt.total / 100).toFixed(2));
        } catch {
          try {
            Sheets.Spreadsheets.batchUpdate({ requests: [appends(tabs.Audit_Logs, [
              [receipt.orderId, "notify_" + recipient, "failed", new Date().toISOString(), "Email was not sent"],
            ])] }, spreadsheetId);
          } catch {
            console.warn("Could not record order notification failure.");
          }
        }
      }
    },
  };
}

// All dashboard operations are intentionally public, as requested by the store owner.
function runOpenAdmin(action, input, props, services) {
  const profile = { id: "public-admin", username: "Store manager", email: "Store manager", role: "OWNER", active: true, revision: 1, openAccess: true };
  if (["adminSession", "login", "simplePasswordLogin"].includes(action)) return profile;
  if (action === "logout") return null;
  if (action === "listUsers") return [];
  if (["provisionUser", "updateUser", "setUserPassword", "passwordLookup", "passwordSession", "loginAttempt", "loginDenied"].includes(action)) fail("NOT_FOUND", "User accounts are disabled.");
  if (action === "listSecurityAuditLogs") return pagination([], input);
  return runAdmin(action, input, "public-admin", props, services, "OWNER");
}
