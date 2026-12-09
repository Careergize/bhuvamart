import assert from "node:assert/strict";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { handleAdminRequest, onRequest as adminGateway, verifyGoogleIdentity } from "../../functions/api/admin.js";
import { onRequest as commerceGateway } from "../../functions/api/commerce.js";


test("Phase 1 gateway defaults disable admin and commerce and gate order submission separately", async () => {
  const origin = "https://shop.example.invalid";
  const admin = new Request(origin + "/api/admin", { method: "POST" });
  assert.equal((await adminGateway({ request: admin, env: {} })).status, 404);
  const catalogue = new Request(origin + "/api/commerce?action=catalogue");
  assert.equal((await commerceGateway({ request: catalogue, env: {} })).status, 404);
  const order = new Request(origin + "/api/commerce?action=order", { method: "POST" });
  const result = await commerceGateway({ request: order, env: { BHUVAMART_ENABLE_COMMERCE: "true" } });
  assert.equal(result.status, 404);
  assert.equal((await result.json()).error.code, "NOT_FOUND");
});

const source = (await Promise.all(["Commerce", "Server", "Setup", "Database", "Auth", "Admin", "Discounts", "Payments", "Notifications", "Config", "Storefront", "Tests"]
  .map(name => readFile(new URL("../" + name + ".gs", import.meta.url), "utf8")))).join("\n");
const hash = value => createHmac("sha256", "isolated-test-secret-at-least-32-characters").update(value).digest("hex");
const actor = "fixture-owner@gmail.com";
const settings = ["Test Store", "", "", "", 50, 1000, true, false, "open", actor, false];
const product = { id: "", name: "Sample pad", slug: "sample-pad", sku: "PAD-1", summary: "Desk pad",
  description: "For fixture use only", category: "Home", mrp: 500, price: 350, images: [], stock: 2,
  specifications: "", reserved: 0, threshold: 1, weight: "", dimensions: "", seoTitle: "", seoDescription: "", status: "Active" };
const customer = { name: "=Sample buyer", phone: "9876543210", email: "buyer@example.invalid",
  address: "Fixture lane", city: "Kochi", state: "Kerala", pincode: "682001" };
const fixedNow = "2026-12-07T08:00:00.000Z";

function harness() {
  let locked = false, failure = "", mailFailure = false, recipientQuota = 1;
  const content = new Map();
  const config = new Map(Object.entries({
    SCHEMA_VERSION: "2", SPREADSHEET_ID: "fixture", API_SHARED_SECRET: "isolated-test-secret-at-least-32-characters",
    ORDER_HASH_SECRET: "isolated-test-secret-at-least-32-characters", ALLOW_ORDER_ACCEPTANCE: "true", ALLOW_COD_RECONCILIATION: "true", ENABLE_EMAIL_NOTIFICATIONS: "true",
  }));
  const props = {
    getProperties: () => Object.fromEntries(config),
    getProperty: name => config.get(name) || null, setProperty: (name, value) => config.set(name, value),
    deleteProperty: name => config.delete(name), setProperties: values => Object.entries(values).forEach(([key, value]) => config.set(key, value)),
  };
  const cache = { put: (k, v) => content.set(k, v), get: key => content.get(key), remove: key => content.delete(key),
    getAll: keys => Object.fromEntries(keys.map(key => [key, content.get(key)])), putAll: values => Object.entries(values).forEach(([k, v]) => content.set(k, v)) };
  const db = {};
  const nameForId = id => Object.keys(tabs).find(name => tabs[name] === id);
  const headers = new Map();
  const sheets = new Map();
  const tabs = {};
  let timezone;
  const sheet = name => ({
    getSheetId: () => tabs[name], getLastRow: () => (headers.has(name) ? 1 : 0) + db[name].length,
    getLastColumn: () => headers.get(name)?.length || 0, getMaxColumns: () => 26, getMaxRows: () => 100,
    setColumnWidth: () => {}, setFrozenRows: () => {}, getProtections: () => [], insertColumnsAfter: () => {},
    getRange: (start, row, count, width) => {
      const range = { getValues: () => [headers.get(name)?.slice(0, width) || []],
        setValues: ([values]) => {
          if (start === 1) headers.set(name, [...structuredClone(values), ...(headers.get(name) || []).slice(values.length)]);
          else if (start === "A2:K2") db[name].push(structuredClone(values));
          return range;
        },
        setBackground: () => range, setFontColor: () => range, setFontWeight: () => range,
        setNumberFormat: () => range, setDataValidation: () => range, getSheet: () => sheets.get(name),
        protect: () => ({ setDescription: () => ({ addEditor() {}, removeEditors() {}, getEditors: () => [], canDomainEdit: () => false }) }),
      };
      return range;
    },
  });
  const file = {
    getId: () => "fixture", getSheetByName: name => sheets.get(name),
    insertSheet: name => {
      tabs[name] ??= Object.keys(tabs).length;
      db[name] ||= [];
      sheets.set(name, sheet(name));
      return sheets.get(name);
    },
    setSpreadsheetTimeZone: value => { timezone = value; },
    getSpreadsheetTimeZone: () => timezone,
  };
  const spreadsheet = {
    openById: () => file, flush() {}, ProtectionType: { RANGE: "range" },
    newDataValidation: () => ({ requireValueInList() { return this; }, setAllowInvalid() { return this; }, build() {} }),
  };
  const lock = { tryLock: () => { if (locked) return false; locked = true; return true; }, releaseLock: () => { locked = false; } };
  const triggers = [];
  const runtime = vm.runInNewContext(source + "\n({ migrateAdminAuthSchema, initializeFirstOwner, reconcileAdminAuthChange, pruneExpiredAdminSessions, setupDatabase, seedTestCatalogue, setupTriggers, validateConfiguration, doGet, doPost, sheetServices, operate, runAdmin, reconcilePendingWrite, processNotificationQueue, runBackendSmokeTests })", {
    Date: class extends Date { constructor(...args) { super(...(args.length ? args : [fixedNow])); } },
    SpreadsheetApp: spreadsheet, Session: { getEffectiveUser: () => ({ getEmail: () => actor }) },
    Utilities: { formatDate: date => new Date(date.getTime() + 19800000).toISOString().slice(0, 10), getUuid: randomUUID,
      computeHmacSha256Signature: value => Array.from(Buffer.from(hash(value), "hex")), Charset: { UTF_8: "UTF-8" } },
    ContentService: { createTextOutput: value => ({ setMimeType: () => JSON.parse(value) }), MimeType: { JSON: "JSON" } },
    PropertiesService: { getScriptProperties: () => props }, CacheService: { getScriptCache: () => cache },
    ScriptApp: { EventType: { CLOCK: "clock" }, getProjectTriggers: () => [...triggers],
      deleteTrigger: trigger => triggers.splice(triggers.indexOf(trigger), 1),
      newTrigger: name => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => triggers.push({
        getHandlerFunction: () => name, getEventType: () => "clock",
      }) }) }) }) },
    LockService: { getScriptLock: () => lock }, console,
    MailApp: { getRemainingDailyQuota: () => recipientQuota--, sendEmail: () => { if (mailFailure) throw Error("mail"); } },
    Sheets: { Spreadsheets: {
      Values: { batchGet: (_, options) => ({ valueRanges: options.ranges.map(range => ({ values: structuredClone(db[range.split("!")[0]]) })) }) },
      batchUpdate: ({ requests }) => {
        assert.equal(locked, true);
        const mode = failure;
        failure = "";
        if (mode === "reject") throw Error("Rejected");
        const next = structuredClone(db);
        const read = entry => Object.values(entry.userEnteredValue || {})[0] ?? "";
        for (const request of requests) {
          if (request.appendCells) {
            const { sheetId, rows } = request.appendCells;
            next[nameForId(sheetId)].push(...rows.map(row => row.values.map(read)));
          } else if (request.deleteDimension) {
            const { sheetId, startIndex, endIndex } = request.deleteDimension.range;
            next[nameForId(sheetId)].splice(startIndex - 1, endIndex - startIndex);
          } else {
            const { start, rows } = request.updateCells;
            next[nameForId(start.sheetId)][start.rowIndex - 1] ||= [];
            rows[0].values.forEach((value, i) => { next[nameForId(start.sheetId)][start.rowIndex - 1][start.columnIndex + i] = read(value); });
          }
        }
        Object.assign(db, next);
        if (mode === "lost") throw Error("Response lost");
      },
    } },
  });
  const admin = (action, input = {}) => runtime.runAdmin(action, input, actor, props, runtime.sheetServices(props));
  const shop = (action, input = {}) => runtime.operate(action, input, runtime.sheetServices(props), "fixture-client");
  const sign = (action, input, options) => {
    const payload = JSON.stringify({ action, at: Date.now(), input, clientKey: "a".repeat(64), ...options });
    return { postData: { contents: JSON.stringify({ payload, signature: hash(payload) }) } };
  };
  function initialize() {
    runtime.setupDatabase();
    runtime.migrateAdminAuthSchema();
    props.setProperty("FIRST_OWNER_EMAIL", actor.toUpperCase());
    runtime.initializeFirstOwner();
    db.Settings[0] = [...settings];
  }
  function api(action, input = {}, sessionHash, clientKey = "a".repeat(64)) {
    return runtime.doPost(sign("admin:" + action, input, { sessionHash, nonce: randomUUID(), clientKey }));
  }
  function login(email = actor, subject = email, extra = {}) {
    const sessionHash = randomBytes(32).toString("hex");
    return { sessionHash, result: api("login", { email, subject: subject.replace(/[^\w-]/g, ""), tokenHash: sessionHash,
      nonceHash: randomBytes(32).toString("hex"), ...extra }) };
  }
  return { runtime, db, props, headers, triggers, clearCache: () => content.clear(), initialize, api, login, timezone: () => timezone, admin, shop, sign,
    fail: mode => { failure = mode; }, mailFailure: () => { mailFailure = true; recipientQuota = 1; } };
}

const key = () => ({ key: randomUUID() });
function orderInput(backend, id, couponCode) {
  const items = [{ productId: id, quantity: 1 }];
  const { token, total } = backend.shop("quote", { items, couponCode });
  return { ...key(), items, customer, token, total, couponCode, paymentMethod: "cod" };
}

test("database setup extends compatible headers, preserves data and rejects incompatible schemas before writes", () => {
  const backend = harness();
  backend.initialize();
  backend.headers.set("Products", backend.headers.get("Products").slice(0, 15));
  backend.db.Products.push(["existing", "SKU"]);
  backend.runtime.setupDatabase();
  assert.equal(backend.headers.get("Products")[22], "version");
  assert.equal(backend.headers.get("Products")[23], "catalogue_details");
  assert.equal(backend.timezone(), "Asia/Kolkata");
  assert.equal(backend.db.Products[0][0], "existing");
  assert.equal(backend.db.Settings.length, 1);
  assert.equal(backend.db.Settings[0][0], "Test Store");
  backend.headers.set("Orders", ["broken"]);
  assert.throws(() => backend.runtime.setupDatabase(), /Unexpected headers in Orders/);
});

test("admin product lifecycle and optimistic inventory edits use atomic writes", () => {
  const backend = harness();
  backend.initialize();
  const create = { ...key(), product };
  const saved = backend.admin("createProduct", create);
  assert.equal(backend.admin("createProduct", create).id, saved.id);
  assert.equal(backend.shop("catalogue").products[0].id, saved.id);
  assert.equal(backend.shop("product", { identifier: saved.id }).rawStock, undefined);
  assert.throws(() => backend.admin("createProduct", { ...key(), product }), { publicCode: "CONFLICT" });
  assert.throws(() => backend.admin("updateProduct", { ...key(), product: { ...saved, price: -1 } }), { publicCode: "INVALID" });
  backend.admin("adjustStock", { ...key(), productId: saved.id, change: -1, reason: "Stock count" });
  assert.throws(() => backend.admin("updateProduct", { ...key(), product: saved }), { publicCode: "CONFLICT" });
  backend.admin("archiveProduct", { ...key(), id: saved.id });
  assert.equal(backend.shop("catalogue").products.length, 0);
});

test("isolated initialization smoke test checks all 15 tabs and preserves existing data and tab mappings", () => {
  const backend = harness();
  for (const [name, value] of Object.entries({
    ENVIRONMENT: "test", TEST_SPREADSHEET_ID: "fixture", ACCEPT_ORDERS: "false",
    ALLOW_COD_RECONCILIATION: "false", ENABLE_EMAIL_NOTIFICATIONS: "false",
  })) backend.props.setProperty(name, value);
  backend.runtime.seedTestCatalogue();
  const snapshot = structuredClone(backend.db);
  const tabIds = backend.props.getProperty("TAB_IDS");
  assert.equal(backend.runtime.runBackendSmokeTests().worksheets, 15);
  assert.deepEqual(structuredClone(backend.db), snapshot);
  assert.equal(backend.props.getProperty("TAB_IDS"), tabIds);
  backend.props.setProperty("TEST_SPREADSHEET_ID", "another-fixture");
  assert.throws(() => backend.runtime.runBackendSmokeTests(), /separate project and spreadsheet/);
});

test("committed COD checkout survives timeout, enforces coupon limits and restores cancellation once", () => {
  const backend = harness();
  backend.initialize();
  const saved = backend.admin("createProduct", { ...key(), product });
  backend.admin("createCoupon", { ...key(), coupon: { code: "DEMO10", kind: "Percentage", value: 10,
    minimum: 0, maximum: 0, start: "2026-12-01", end: "2026-12-09", limit: 1, active: true } });
  const input = orderInput(backend, saved.id, "DEMO10");
  assert.equal(input.total, 36500);
  assert.throws(() => backend.shop("order", { ...input, total: 1 }), { publicCode: "PRICE_CHANGED" });
  backend.fail("lost");
  assert.throws(() => backend.shop("order", input), { publicCode: "RETRY" });
  const receipt = backend.shop("order", input);
  assert.equal(backend.db.Orders.length, 1);
  assert.equal(backend.db.Products[0][9], 1);
  assert.equal(backend.db.Customers[0][1], "=Sample buyer");
  assert.equal(backend.db.Payments[0][3], "Pending");
  assert.throws(() => orderInput(backend, saved.id, "DEMO10"), { publicCode: "INVALID" });
  const cancel = { ...key(), id: receipt.orderId, update: { version: 1, fulfilment: "Cancelled", notes: "Test cancellation" } };
  assert.equal(backend.admin("updateOrderStatus", cancel).fulfilment, "Cancelled");
  assert.equal(backend.admin("updateOrderStatus", cancel).fulfilment, "Cancelled");
  assert.throws(() => backend.admin("updateOrderStatus", { ...cancel, ...key() }), { publicCode: "CONFLICT" });
  assert.equal(backend.db.Products[0][9], 2);
  const failedPayment = backend.admin("recordCodPayment", { ...key(), id: receipt.orderId,
    version: 2, status: "Failed", amountPaise: 0, evidence: "FIXTURE-NOT-COLLECTED" });
  assert.equal(failedPayment.status, "Failed");
  const report = backend.admin("getDashboardMetrics", { from: "2026-12-07", to: "2026-12-07" });
  assert.equal(report.value, 365);
  assert.equal(report.revenue, 0);
  assert.equal(report.statuses.find(item => item.label === "Cancelled").count, 1);
  backend.mailFailure();
  backend.runtime.processNotificationQueue();
  assert.equal(backend.db.Notification_Queue[0][3], "failed");
  assert.equal(backend.db.Orders.length, 1);
});

test("uncommitted uncertainty blocks competing stock changes and signed admin calls reject invalid identity and replays", () => {
  const backend = harness();
  backend.initialize();
  const { sessionHash } = backend.login();
  const signed = backend.sign("admin:adminSession", {}, { sessionHash, nonce: randomUUID() });
  assert.equal(backend.runtime.doPost(signed).data.email, actor);
  backend.clearCache();
  assert.equal(backend.runtime.doPost(signed).error.code, "CONFLICT");
  assert.equal(backend.runtime.doPost(backend.sign("admin:adminSession", {}, { actor: "other@example.invalid", nonce: randomUUID() })).error.code, "UNAUTHORIZED");
  assert.equal(backend.runtime.doPost({ postData: { contents: '{"payload":"x","signature":"bad"}' } }).error.code, "UNAUTHORIZED");
  backend.fail("reject");
  assert.throws(() => backend.admin("createProduct", { ...key(), product }), { publicCode: "RETRY" });
  assert.equal(backend.runtime.reconcilePendingWrite().blocked, true);
  assert.throws(() => backend.admin("createProduct", { ...key(), product }), { publicCode: "RETRY" });
});

test("gateway verifies Google JWT, binds browser nonce and uses a hashed cookie with the signed backend", async t => {
  const backend = harness();
  backend.initialize();
  const signing = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const signingKey = { ...await crypto.subtle.exportKey("jwk", signing.publicKey), kid: "test" };
  const origin = "https://store.example.invalid";
  const clientId = "fixture.apps.googleusercontent.com";
  const env = { BHUVAMART_ENABLE_ADMIN: "true", BHUVAMART_ADMIN_ORIGIN: origin, BHUVAMART_GOOGLE_CLIENT_ID: clientId,
    BHUVAMART_APPS_SCRIPT_URL: "https://script.google.com/macros/s/test/exec", BHUVAMART_PROXY_SECRET: backend.props.getProperty("API_SHARED_SECRET") };
  const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
  const jwt = async (nonce, overrides = {}) => {
    const message = encode({ alg: "RS256", kid: "test" }) + "." + encode({
      sub: "identity", nonce, email: actor, email_verified: true, aud: clientId, iss: "https://accounts.google.com",
      iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 300, ...overrides,
    });
    return message + "." + Buffer.from(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", signing.privateKey, Buffer.from(message))).toString("base64url");
  };
  let downstream, networkFailure = false;
  const forwarded = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url === "https://www.googleapis.com/oauth2/v3/certs") return Response.json({ keys: [signingKey] });
    if (url.startsWith("https://script.google.com/")) {
      if (networkFailure) throw new Error("Simulated network failure");
      forwarded.push(JSON.parse(JSON.parse(options.body).payload));
      downstream = backend.runtime.doPost({ postData: { contents: options.body } });
      return new Response(null, { status: 302, headers: { Location: "https://script.googleusercontent.com/mock" } });
    }
    assert.equal(url, "https://script.googleusercontent.com/mock");
    assert.equal(options.body, undefined);
    return Response.json(downstream);
  });
  const request = (cookie, action, input = {}, from = origin) => new Request(origin + "/api/admin", {
    method: "POST", headers: { Origin: from, "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ action, input }),
  });
  const send = (cookie, action, input, from) => adminGateway({ request: request(cookie, action, input, from), env });
  assert.equal((await send("", "adminSession", { role: "OWNER" })).status, 401);
  assert.equal(forwarded.length, 0);
  const challenge = await send("", "loginChallenge");
  const challengeCookie = challenge.headers.getSetCookie()[0].split(";")[0];
  const { data: { nonce } } = await challenge.json();
  const verify = credential => verifyGoogleIdentity(credential, clientId, nonce, Date.now(), async () => [signingKey]);
  assert.equal(await verify(await jwt(nonce, { aud: "wrong" })), null);
  assert.equal(await verify(await jwt(nonce, { exp: 1 })), null);
  assert.equal(await verify(await jwt(nonce, { email_verified: false })), null);
  assert.equal(await verify(await jwt(nonce, { email: "external@example.invalid" })), null);
  const valid = await jwt(nonce);
  const parts = valid.split(".");
  assert.equal(await verify(parts.slice(0, 2).join(".") + "." + (parts[2][0] === "a" ? "b" : "a") + parts[2].slice(1)), null);
  assert.equal((await send("", "login", { credential: valid })).status, 401);
  const invalid = await send(challengeCookie, "login", { credential: await jwt("another-nonce") });
  assert.equal(invalid.status, 401);
  const unknown = await send(challengeCookie, "login", { credential: await jwt(nonce, { email: "unknown@gmail.com" }) });
  assert.equal(unknown.status, 401);
  assert.deepEqual((await invalid.json()).error, (await unknown.json()).error);
  const login = await send(challengeCookie, "login", { credential: valid, role: "STAFF" });
  assert.equal(login.status, 200);
  assert.equal((await login.json()).data.role, "OWNER");
  const header = login.headers.getSetCookie()[0];
  assert.match(header, /Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=28800/);
  const cookie = header.split(";")[0];
  const token = cookie.split("=")[1];
  assert.equal(backend.db.Sessions[0][0], createHash("sha256").update(token).digest("hex"));
  assert.equal(JSON.stringify(forwarded).includes(token), false);
  assert.equal(JSON.stringify(forwarded).includes(valid), false);
  assert.equal((await send(challengeCookie, "login", { credential: valid })).status, 401);
  assert.equal((await send(challengeCookie, "login", { credential: "invalid" })).status, 401);
  const throttled = await send(challengeCookie, "login", { credential: "invalid" });
  assert.equal(throttled.status, 429);
  assert.equal(throttled.headers.get("Retry-After"), "60");
  const raw = (action, input, from) => send(cookie, action, input, from);
  const run = async (action, input = {}, status = 200) => {
    const response = await raw(action, input);
    assert.equal(response.status, status, action);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    return (await response.json()).data;
  };
  assert.equal((await raw("adminSession", {}, "https://elsewhere.example.invalid")).status, 403);
  await run("adminSession", [], 422);
  await run("unknownAction", {}, 404);
  const category = await run("createCategory", { ...key(), category: { name: "Home", slug: "home", active: true } });
  await run("updateCategory", { ...key(), category: { ...category, name: "Home Goods" } });
  assert.equal((await run("listAdminCategories"))[0].name, "Home Goods");
  const input = { ...key(), product: { ...product, status: "Draft" } };
  networkFailure = true;
  await run("createProduct", input, 503);
  networkFailure = false;
  const created = await run("createProduct", input);
  assert.equal((await run("createProduct", input)).id, created.id);
  await run("createProduct", { ...key(), product: { ...input.product, slug: "different-fixture-slug" } }, 409);
  const edited = await run("updateProduct", { ...key(), product: { ...created, price: 375 } });
  assert.equal(edited.price, 375);
  await run("publishProduct", { ...key(), id: created.id, status: "Active" });
  await run("adjustStock", { ...key(), productId: created.id, change: 2, reason: "Count" });
  assert.equal((await run("getAdminProduct", { id: created.id })).stock, 4);
  await run("archiveProduct", { ...key(), id: created.id });
  await run("archiveCategory", { ...key(), id: category.id });
  const settings = await run("getSettings");
  assert.equal(settings.integrations.gateway, true);
  await run("updateSettings", { ...key(), settings: settings.settings });
  const content = await run("getStorefrontSettings");
  await run("updateStorefrontSettings", { ...key(), content: { ...content, announcementText: "Synthetic notice", announcementActive: true } });
  await run("createBanner", { ...key(), banner: { heading: "Fixture banner", order: 1, active: false } });
  const storefront = await run("getStorefrontSettings");
  assert.equal(storefront.announcementText, "Synthetic notice");
  assert.equal(storefront.banners[0].heading, "Fixture banner");
  const coupon = await run("createCoupon", { ...key(), coupon: { code: "TEST10", kind: "Fixed", value: 10, minimum: 0, start: "2026-12-01", end: "2026-12-30", limit: 1, active: false } });
  assert.equal((await run("listCoupons"))[0].id, coupon.id);
  assert.deepEqual((await run("listOrders")).items, []);
  assert.deepEqual((await run("listCustomers")).items, []);
  await run("getDashboardMetrics", { from: "2026-12-01", to: "2026-12-07" });
  const audit = await run("listAuditLogs", { search: "createProduct" });
  assert.equal(audit.total, 1);
  assert.deepEqual(Object.keys(audit.items[0]).sort(), ["action", "actor", "id", "status", "timestamp"]);
  assert.equal(audit.items[0].id, input.key);
  const publicAudit = await commerceGateway({
    request: new Request("https://store.example.invalid/api/commerce?action=listAuditLogs"),
    env: { BHUVAMART_ENABLE_COMMERCE: "true" },
  });
  assert.equal(publicAudit.status, 404);
  await run("logout");
  await run("listAuditLogs", {}, 401);
});

test("COD evidence gates collected revenue and retries preserve one payment event", () => {
  const backend = harness();
  backend.initialize();
  const saved = backend.admin("createProduct", { ...key(), product });
  const receipt = backend.shop("order", orderInput(backend, saved.id));
  let order = backend.admin("getOrder", { id: receipt.orderId });
  assert.throws(() => backend.admin("recordCodPayment", { ...key(), id: order.id, version: order.version,
    status: "Paid", amountPaise: receipt.total, evidence: "settlement-1" }), { publicCode: "INVALID" });
  for (const fulfilment of ["Confirmed", "Packed", "Shipped", "Delivered"]) {
    order = backend.admin("updateOrderStatus", { ...key(), id: order.id, update: {
      fulfilment, version: order.version, courier: "Test Parcel", tracking: "TRACK-EVIDENCE",
    } });
  }
  const collect = { ...key(), id: order.id, version: order.version, status: "Paid", amountPaise: receipt.total, evidence: "settlement-1" };
  assert.throws(() => backend.admin("recordCodPayment", { ...collect, amountPaise: 500 }), { publicCode: "INVALID" });
  const payment = backend.admin("recordCodPayment", collect);
  assert.equal(backend.admin("recordCodPayment", collect).id, payment.id);
  const range = { from: "2026-12-07", to: "2026-12-07" };
  assert.equal(backend.admin("getSalesReport", range).revenue, receipt.total / 100);
  order = backend.admin("getOrder", { id: order.id });
  order = backend.admin("updateOrderStatus", { ...key(), id: order.id, update: { fulfilment: "Returned", version: order.version }, restoreStock: true });
  backend.admin("recordCodPayment", { ...key(), id: order.id, version: order.version, status: "Refunded", amountPaise: receipt.total, evidence: "refund-1" });
  assert.equal(backend.admin("getSalesReport", range).revenue, 0);
  assert.equal(backend.db.Products[0][9], 2);
  assert.equal(backend.db.Payments.length, 3);
});

test("test catalogue seeding requires a separate configured workbook and repeats safely", () => {
  const backend = harness();
  backend.initialize();
  assert.throws(() => backend.runtime.seedTestCatalogue(), /isolated configured workbook/);
  backend.props.setProperties({ ENVIRONMENT: "test", TEST_SPREADSHEET_ID: "fixture", ALLOW_ORDER_ACCEPTANCE: "false", ENABLE_EMAIL_NOTIFICATIONS: "false" });
  const product = backend.runtime.seedTestCatalogue();
  assert.equal(product.status, "Draft");
  assert.equal(backend.runtime.seedTestCatalogue().id, product.id);
  assert.equal(backend.db.Orders.length, 0);
  assert.equal(backend.shop("catalogue").products.length, 0);
});

test("managed categories, private approval evidence and catalogue rankings survive round trips", () => {
  const backend = harness();
  backend.initialize();
  backend.headers.set("Products", backend.headers.get("Products").slice(0, 23));
  backend.headers.set("Categories", backend.headers.get("Categories").slice(0, 5));
  backend.runtime.setupDatabase();
  assert.equal(backend.headers.get("Categories")[5], "parent_id");

  const addCategory = (name, slug, parentId) => backend.admin("createCategory",
    { ...key(), category: { name, slug, parentId, active: true } });
  const parent = addCategory("Kitchen Tools", "kitchen-tools");
  const child = addCategory("Food prep", "food-prep", parent.id);
  addCategory("Empty collection", "empty");
  assert.equal(backend.admin("listAdminCategories").length, 3);

  const saved = backend.admin("createProduct", { ...key(), product: { ...product, details: {
    categoryId: parent.id, subcategoryId: child.id, material: "Stainless steel", featured: true,
    attributes: [{ name: "Finish", value: "Brushed" }], variantGroup: "fixture", variantLabel: "Large",
  } } });
  const regulated = { ...product, name: "Portable nebulizer", slug: "portable-nebulizer", sku: "NEB-1",
    category: "Health and Personal Care" };
  assert.throws(() => backend.admin("createProduct", { ...key(), product: regulated }), /supplier documentation/);
  const approved = backend.admin("createProduct", { ...key(), product: { ...regulated,
    details: { supplierDocumentation: "internal file", approvedClaims: true } } });

  const order = [];
  order[0] = "delivered-fixture";
  order[14] = "delivered";
  backend.db.Orders.push(order);
  backend.db.Order_Items.push([order[0], saved.id, product.sku, product.name, 2]);
  const catalogue = backend.shop("catalogue");
  assert.equal(catalogue.categories.find(item => item.slug === "food-prep").parentId, parent.id);
  assert.ok(!catalogue.categories.some(item => item.slug === "empty"));
  assert.equal(catalogue.bestsellers.join(","), saved.id);
  assert.ok(catalogue.newArrivals.includes(saved.id));
  assert.equal(catalogue.products.find(item => item.id === saved.id).attributes[0].value, "Brushed");
  assert.equal(catalogue.products.find(item => item.id === approved.id).supplierDocumentation, undefined);
  assert.equal(backend.admin("getAdminProduct", { id: approved.id }).details.supplierDocumentation, "internal file");
});

test("storefront administration publishes ordered content and hides unpublished records", () => {
  const backend = harness();
  backend.initialize();
  backend.headers.set("Settings", backend.headers.get("Settings").slice(0, 23));
  backend.headers.set("Categories", backend.headers.get("Categories").slice(0, 6));
  backend.runtime.setupDatabase();
  assert.equal(backend.headers.get("Settings")[23], "storefront_content");
  assert.equal(backend.headers.get("Categories")[6], "category_details");

  const category = backend.admin("createCategory", { ...key(), category: {
    name: "Accessories", slug: "accessories", active: true, order: 10, description: "Approved category", navigation: false,
  } });
  const published = backend.admin("createProduct", { ...key(), product: { ...product, details: { categoryId: category.id } } });
  const draft = backend.admin("createProduct", { ...key(), product: {
    ...product, name: "Draft item", sku: "DRAFT", slug: "draft-item", status: "Draft",
  } });
  const content = {
    announcementText: "Store announcement", announcementActive: true, announcementUrl: "/shop",
    tagline: "Everyday goods", footer: "Contact the shop",
    banners: [
      { heading: "Later", order: 20, active: true }, { heading: "Hidden", order: 0, active: false },
      { heading: "First", order: 10, active: true, mobileImage: "https://images.example.invalid/mobile.jpg" },
    ],
    sections: [
      { heading: "Selected items", type: "featured", order: 3, active: true, productIds: [published.id, draft.id] },
      { heading: "Private section", type: "new", order: 1, active: false, productIds: [] },
    ], social: [{ label: "Social profile", url: "https://example.invalid/store" }],
  };
  assert.equal(backend.runtime.doPost(backend.sign("admin:updateStorefrontSettings", { ...key(), content }, {
    actor: "unapproved@example.invalid", nonce: randomUUID(),
  })).success, false);
  assert.throws(() => backend.admin("updateStorefrontSettings", { ...key(), content: {
    ...content, announcementUrl: "//example.invalid",
  } }), { publicCode: "INVALID" });
  const mutation = { ...key(), content };
  assert.equal(backend.admin("updateStorefrontSettings", mutation).tagline, content.tagline);
  assert.equal(backend.admin("updateStorefrontSettings", mutation).tagline, content.tagline);
  assert.equal(backend.admin("getStorefrontSettings").banners.length, 3);
  const result = backend.shop("catalogue");
  assert.equal(result.storefront.banners.map(item => item.heading).join(","), "First,Later");
  assert.equal(result.storefront.sections.length, 1);
  assert.equal(result.storefront.sections[0].productIds.join(","), published.id);
  assert.equal(result.categories[0].navigation, false);
  assert.equal(result.storefront.announcementUrl, "/shop");
  backend.admin("updateStorefrontSettings", { ...key(), content: { ...content, announcementActive: false } });
  assert.equal(backend.shop("catalogue").storefront.announcementText, "");
  assert.equal(backend.shop("settings").announcement, "");
  backend.admin("updateCategory", { ...key(), category: { ...category, archived: true } });
  assert.equal(backend.shop("catalogue").products.length, 0);
  assert.equal(backend.shop("categories").length, 0);
  assert.throws(() => backend.shop("product", { identifier: published.id }), { publicCode: "NOT_FOUND" });
  assert.equal(backend.db.Products.length, 2);
});

test("published aliases, banner IDs, archival and finalized cart visibility", () => {
  const backend = harness();
  backend.initialize();
  const { sessionHash } = backend.login();
  const nonce = () => ({ sessionHash, nonce: randomUUID() });
  const api = (action, input = {}, auth) => backend.runtime.doPost(backend.sign(action, input, auth));
  const category = backend.admin("createCategory", { ...key(), category: { name: "Office", slug: "office", active: true } });
  const item = backend.admin("createProduct", { ...key(), product: { ...product, details: { categoryId: category.id, featured: true } } });
  const publicInput = orderInput(backend, item.id);
  assert.equal(api("listFeaturedProducts", { size: 1 }).data.items[0].id, item.id);
  assert.equal(api("getProduct", { id: item.slug }).data.id, item.id);
  assert.equal(api("admin:createBanner").error.code, "FORBIDDEN");
  const banner = api("admin:createBanner", { ...key(), banner: { heading: "Office", active: true, order: 1 } }, nonce()).data;
  assert.ok(banner.id);
  assert.equal(api("getStorefront").data.banners[0].id, banner.id);
  assert.equal(api("admin:updateBanner", { ...key(), id: banner.id, banner: { heading: "Updated" } }, nonce()).data.id, banner.id);
  assert.equal(api("admin:updateHomepageSections", { ...key(), sections: [{ type: "featured", productIds: [item.id], active: true, order: 0 }] }, nonce()).data.sections.length, 1);
  assert.equal(api("admin:archiveBanner", { ...key(), id: banner.id }, nonce()).data.active, false);
  assert.equal(api("getStorefront").data.banners.length, 0);
  assert.equal(api("admin:archiveCategory", { ...key(), id: category.id }, nonce()).data.archived, true);
  assert.equal(api("createOrder", publicInput).error.code, "NOT_FOUND");
  assert.equal(backend.db.Orders.length, 0);
});

test("signed transport fails closed and owner initialization reports property names", () => {
  const backend = harness();
  assert.equal(backend.runtime.doGet({ parameter: { action: "order" } }).error.code, "UNAUTHORIZED");
  assert.equal(backend.runtime.doGet({ parameter: { action: "health" } }).data.reachable, true);
  assert.ok(backend.runtime.validateConfiguration().missing.includes("ENVIRONMENT"));
  backend.props.setProperty("API_SHARED_SECRET", "short");
  assert.ok(backend.runtime.validateConfiguration().invalid.includes("API_SHARED_SECRET"));
  assert.equal(backend.runtime.doPost(backend.sign("health", {})).error.code, "UNAUTHORIZED");
  assert.ok(!JSON.stringify(backend.runtime.validateConfiguration()).includes("short"));
  backend.runtime.setupTriggers();
  backend.runtime.setupTriggers();
  assert.equal(backend.triggers.length, 1);
});

test("a lock contender retries and the next order sees the committed depletion", () => {
  const backend = harness();
  backend.initialize();
  const saved = backend.admin("createProduct", { ...key(), product: { ...product, stock: 1 } });
  const first = orderInput(backend, saved.id);
  const second = { ...first, ...key() };
  const services = backend.runtime.sheetServices(backend.props);
  services.lock(() => {
    assert.throws(() => backend.shop("order", second), { publicCode: "RETRY" });
  });
  assert.ok(backend.shop("order", first).orderId);
  assert.throws(() => backend.shop("order", second), { publicCode: "STOCK" });
  assert.equal(backend.db.Products[0][9], 0);
  assert.equal(backend.db.Orders.length, 1);
});

test("authentication migration preserves existing commerce data and initializes only one first owner", () => {
  const backend = harness();
  backend.initialize();
  const created = backend.admin("createProduct", { ...key(), product });
  const initialTabs = backend.props.getProperty("TAB_IDS");
  backend.headers.set("Users", [...backend.headers.get("Users"), "legacy_note"]);
  backend.db.Users[0][10] = "Preserve this data";
  backend.runtime.migrateAdminAuthSchema();
  backend.runtime.setupDatabase();
  assert.equal(backend.props.getProperty("TAB_IDS"), initialTabs);
  assert.equal(backend.headers.get("Users")[10], "legacy_note");
  assert.equal(backend.db.Users[0][10], "Preserve this data");
  assert.equal(backend.db.Products[0][0], created.id);
  assert.equal(backend.db.AuditLogs.length, 1);
  assert.equal(backend.props.getProperty("FIRST_OWNER_EMAIL"), null);
  backend.props.setProperty("FIRST_OWNER_EMAIL", actor);
  assert.throws(() => backend.runtime.initializeFirstOwner(), /empty Users/);
});

test("staff and admins have distinct explicit permissions through the signed router", () => {
  const backend = harness();
  backend.initialize();
  const { sessionHash: owner } = backend.login();
  const provision = (email, role) => backend.api("provisionUser", { email, role, active: true }, owner).data;
  const staffAccount = provision("STAFF@gmail.com", "STAFF");
  const managerAccount = provision("manager@gmail.com", "ADMIN");
  const { sessionHash: staff } = backend.login(staffAccount.email);
  const { sessionHash: manager } = backend.login(managerAccount.email);
  const request = (action, input, session) => backend.api(action, input, session);
  for (const action of ["listUsers", "provisionUser", "updateUser", "listSecurityAuditLogs", "listAuditLogs", "getSettings", "updateSettings"]) {
    for (const session of [staff, manager]) assert.equal(request(action, { role: "OWNER" }, session).error.code, "FORBIDDEN", action);
  }
  for (const action of ["createCategory", "updateCategory", "archiveCategory", "createCoupon", "getStorefrontSettings", "updateHomepageSections"]) {
    assert.equal(request(action, {}, staff).error.code, "FORBIDDEN", action);
  }
  const category = request("createCategory", { ...key(), category: { name: "Home", slug: "home", active: true } }, manager);
  assert.equal(category.success, true);
  assert.equal(request("getStorefrontSettings", {}, manager).success, true);
  const create = { ...key(), product };
  assert.equal(request("createProduct", create, staff).error.code, "FORBIDDEN");
  const saved = request("createProduct", create, manager).data;
  const update = { ...key(), product: { ...saved, price: 10 } };
  assert.equal(request("updateProduct", update, staff).error.code, "FORBIDDEN");
  assert.equal(request("updateProduct", { ...key(), product: { ...saved, name: "Updated label" } }, staff).success, true);
  assert.equal(request("adjustStock", { ...key(), productId: saved.id, change: 2, reason: "Count" }, staff).success, true);
  const draft = request("duplicateProduct", { ...key(), id: saved.id }, staff).data;
  assert.equal(draft.price, 0);
  assert.equal(draft.status, "Draft");
  assert.equal(request("publishProduct", { ...key(), id: draft.id, status: "Active" }, staff).error.code, "FORBIDDEN");
  const order = backend.shop("order", orderInput(backend, saved.id));
  const listed = request("listOrders", {}, staff);
  assert.equal(listed.data.items[0].id, order.orderId);
  assert.equal(request("updateOrderStatus", { ...key(), id: order.orderId,
    update: { fulfilment: "Confirmed", version: listed.data.items[0].version } }, staff).data.fulfilment, "Confirmed");
  assert.equal(request("listSecurityAuditLogs", { search: "forbidden" }, owner).data.total > 0, true);
});

test("concurrent sessions, independent logout, expiry and account changes revoke access", () => {
  const backend = harness();
  backend.initialize();
  const owner = backend.login().sessionHash;
  const otherOwnerSession = backend.login().sessionHash;
  const ownerProfile = backend.api("adminSession", {}, owner).data;
  assert.equal(backend.api("updateUser", { ...ownerProfile, active: false }, owner).error.code, "CONFLICT");
  assert.equal(backend.api("updateUser", { ...ownerProfile, role: "ADMIN" }, owner).error.code, "CONFLICT");
  assert.equal(backend.api("logout", {}, owner).success, true);
  assert.equal(backend.api("adminSession", {}, owner).error.code, "UNAUTHORIZED");
  assert.equal(backend.api("adminSession", {}, otherOwnerSession).success, true);
  const email = "other@gmail.com";
  const account = backend.api("provisionUser", { email, role: "STAFF", active: false }, otherOwnerSession).data;
  const unknown = backend.login("unknown@gmail.com").result.error;
  assert.deepEqual(backend.login(email).result.error, unknown);
  const active = backend.api("updateUser", { ...account, active: true }, otherOwnerSession).data;
  const session1 = backend.login(email);
  const session2 = backend.login(email);
  assert.equal(session1.result.success && session2.result.success, true);
  assert.deepEqual(backend.login(email, "different-subject").result.error, unknown);
  assert.equal(backend.api("updateUser", { ...active, role: "ADMIN" }, otherOwnerSession).success, true);
  for (const { sessionHash } of [session1, session2]) assert.equal(backend.api("adminSession", {}, sessionHash).error.code, "UNAUTHORIZED");
  const renewed = backend.login(email);
  assert.equal(renewed.result.data.role, "ADMIN");
  const disabled = backend.api("updateUser", { ...renewed.result.data, active: false }, otherOwnerSession);
  assert.equal(disabled.success, true);
  assert.equal(backend.api("adminSession", {}, renewed.sessionHash).error.code, "UNAUTHORIZED");
  assert.deepEqual(backend.login(email).result.error, unknown);
  const expiry = backend.db.Sessions.find(row => row[0] === otherOwnerSession);
  expiry[3] = "2026-12-06T08:00:00.000Z";
  assert.equal(backend.api("adminSession", {}, otherOwnerSession).error.code, "UNAUTHORIZED");
  assert.equal(backend.runtime.pruneExpiredAdminSessions(), 1);
});

test("login throttling survives cache eviction and is scoped to fixed client and global windows", () => {
  const backend = harness();
  backend.initialize();
  for (let i = 0; i < 6; i++) assert.equal(backend.api("loginAttempt").success, true);
  backend.clearCache();
  assert.equal(backend.api("loginAttempt").error.code, "RATE_LIMIT");
  for (let i = 0; i < 34; i++) {
    assert.equal(backend.api("loginAttempt", {}, undefined, i.toString(16).padStart(64, "0")).success, true);
  }
  assert.equal(backend.api("loginAttempt", {}, undefined, "b".repeat(64)).error.code, "RATE_LIMIT");
  const rate = JSON.parse(backend.props.getProperty("AUTH_LOGIN_RATE"));
  rate.minute--;
  backend.props.setProperty("AUTH_LOGIN_RATE", JSON.stringify(rate));
  assert.equal(backend.api("loginAttempt").success, true);
});

test("local sessions require explicit isolated test mode and stop working when disabled", () => {
  const backend = harness();
  backend.initialize();
  const local = () => backend.api("login", { email: actor, local: true, tokenHash: "f".repeat(64) });
  backend.props.setProperties({ ENVIRONMENT: "production", ENABLE_LOCAL_ADMIN: "true", LOCAL_ADMIN_EMAIL: actor });
  assert.equal(local().error.code, "UNAUTHORIZED");
  backend.props.setProperties({ ENVIRONMENT: "test", TEST_SPREADSHEET_ID: "other-workbook" });
  assert.equal(local().error.code, "UNAUTHORIZED");
  backend.props.setProperty("TEST_SPREADSHEET_ID", "fixture");
  assert.equal(local().success, true);
  assert.equal(backend.api("adminSession", {}, "f".repeat(64)).success, true);
  backend.props.deleteProperty("ENABLE_LOCAL_ADMIN");
  assert.equal(backend.api("adminSession", {}, "f".repeat(64)).error.code, "UNAUTHORIZED");
});

test("a lost role-change response fails closed until the committed change is reconciled", () => {
  const backend = harness();
  backend.initialize();
  const owner = backend.login().sessionHash;
  const account = backend.api("provisionUser", { email: "staff@gmail.com", role: "STAFF", active: true }, owner).data;
  const staff = backend.login(account.email).sessionHash;
  backend.fail("lost");
  assert.equal(backend.api("updateUser", { ...account, active: false }, owner).error.code, "RETRY");
  assert.equal(backend.api("adminSession", {}, staff).error.code, "RETRY");
  assert.equal(backend.runtime.reconcileAdminAuthChange().blocked, false);
  assert.equal(backend.api("adminSession", {}, staff).error.code, "UNAUTHORIZED");
});

test("hosted password login uses a Users-sheet verifier and revokes sessions on reset", async () => {
  const store = harness();
  store.initialize();
  const owner = store.login();
  const origin = "https://store.example.invalid";
  const env = { BHUVAMART_ENABLE_ADMIN: "true", BHUVAMART_ADMIN_ORIGIN: origin };
  const sent = [];
  const backend = async (_, action, input, client, hash) => {
    sent.push(input);
    return store.api(action.slice("admin:".length), input, hash);
  };
  const post = (action, input = {}, cookie = "") => handleAdminRequest({
    env, passwordOnly: true,
    request: new Request(origin + "/api/admin", {
      method: "POST", headers: { Origin: origin, Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ action, input }),
    }),
  }, { backend });
  const { id, revision } = owner.result.data;
  const password = "browser-test-password";
  const ownerCookie = "__Host-bhuvamart-admin=" + "e".repeat(64);
  const ownerTokenHash = createHash("sha256").update("e".repeat(64)).digest("hex");
  store.db.Sessions[0][0] = ownerTokenHash;
  assert.equal((await post("loginChallenge")).status, 404);
  assert.equal((await post("passwordLookup", { username: "owner" }, ownerCookie)).status, 404);
  const configured = await post("setUserPassword", { id, revision, username: "owner", password }, ownerCookie);
  assert.equal(configured.status, 200);
  assert.match(store.db.Users[0][9], /^pbkdf2-sha256\$600000\$/);
  assert.equal(JSON.stringify(await configured.json()).includes(store.db.Users[0][9]), false);
  assert.equal((await post("passwordLogin", { username: "owner", password: "incorrect" })).status, 401);
  const result = await post("passwordLogin", { username: "OWNER", password });
  assert.equal(result.status, 200);
  const cookie = result.headers.getSetCookie()[0].split(";")[0];
  assert.equal((await post("adminSession", {}, cookie)).status, 200);
  assert.equal(JSON.stringify(sent).includes(password), false);
  assert.equal((await post("setUserPassword", { id, revision: revision + 1, username: "owner", password: "replacement-password" }, cookie)).status, 200);
  assert.equal((await post("adminSession", {}, cookie)).status, 401);
});

test("admin login recognizes existing auth tabs when registration properties are missing", () => {
  const backend = harness();
  backend.initialize();
  const tabs = JSON.parse(backend.props.getProperty("TAB_IDS"));
  for (const name of ["Users", "Sessions", "AuditLogs"]) delete tabs[name];
  backend.props.setProperty("TAB_IDS", JSON.stringify(tabs));
  backend.props.deleteProperty("AUTH_SCHEMA_VERSION");

  const login = backend.login();
  assert.equal(login.result.success, true);
  assert.equal(backend.api("adminSession", {}, login.sessionHash).data.role, "OWNER");

  backend.headers.get("Users")[9] = "wrong_header";
  const rejected = backend.api("adminSession", {}, login.sessionHash);
  assert.equal(rejected.error.code, "UNAVAILABLE");
  assert.match(rejected.error.message, /Incorrect Users headers/);
});

test("two-column plain password login rejects duplicates and invalidates sessions after sheet changes", async () => {
  const store = harness();
  store.initialize();
  store.headers.set("Users", ["username", "password"]);
  store.db.Users = [["testadmin", "TestPassword!123"]];
  const origin = "https://store.example.invalid";
  const post = (action, input = {}, cookie = "") => handleAdminRequest({
    env: { BHUVAMART_ENABLE_ADMIN: "true", BHUVAMART_ADMIN_ORIGIN: origin }, passwordOnly: true,
    request: new Request(origin + "/api/admin", { method: "POST",
      headers: { Origin: origin, Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ action, input }) }),
  }, { backend: async (_, action, input, client, hash) => store.api(action.slice(6), input, hash) });
  assert.equal((await post("passwordLogin", { username: "testadmin", password: "wrong" })).status, 401);
  const login = await post("passwordLogin", { username: "TESTADMIN", password: "TestPassword!123" });
  assert.equal(login.status, 200);
  const body = await login.json();
  assert.equal(body.data.simpleLogin, true);
  assert.equal(JSON.stringify(body).includes("TestPassword!123"), false);
  const cookie = login.headers.getSetCookie()[0].split(";")[0];
  assert.equal((await post("adminSession", {}, cookie)).status, 200);
  store.db.Users[0][1] = "changed-password";
  assert.equal((await post("adminSession", {}, cookie)).status, 401);
  store.db.Users.push(["testadmin", "changed-password"]);
  assert.equal((await post("passwordLogin", { username: "testadmin", password: "changed-password" })).status, 401);
});

test("simple login setup validates tables before repairing an old schema marker", () => {
  const store = harness();
  store.initialize();
  store.headers.set("Users", ["username", "password"]);
  store.db.Users = [["testadmin", "example-password"]];
  store.props.setProperty("AUTH_SCHEMA_VERSION", "2");
  store.headers.set("Sessions", ["broken"]);
  assert.throws(() => store.runtime.migrateAdminAuthSchema(), /Unexpected headers in Sessions/);
  assert.equal(store.props.getProperty("AUTH_SCHEMA_VERSION"), "2");
  store.headers.set("Sessions", "token_hash user_id created_at expires_at revoked_at login_nonce_hash mode".split(" "));
  store.runtime.migrateAdminAuthSchema();
  assert.equal(store.props.getProperty("AUTH_SCHEMA_VERSION"), "1");
  assert.deepEqual(store.db.Users, [["testadmin", "example-password"]]);
});
