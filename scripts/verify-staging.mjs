import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import { stagingConfig, stagingOrigin } from "./staging-gateway.mjs";
import { callBackend } from "../functions/api/commerce.js";

let step = "read the private staging configuration";
let testSku;
try {
  const config = stagingConfig(parseEnv(await readFile(new URL("../.env.staging.local", import.meta.url), "utf8")));
  const upstream = config.env.BHUVAMART_APPS_SCRIPT_URL;
  async function direct(body) {
    const signal = AbortSignal.timeout(15000);
    let reply = await fetch(upstream, {
      method: "POST", headers: { "Content-Type": "application/json" }, body, redirect: "manual", signal,
    });
    if ([301, 302, 303].includes(reply.status)) {
      const next = new URL(reply.headers.get("Location"));
      assert(next.origin === "https://script.googleusercontent.com" && !next.username && !next.password);
      reply = await fetch(next.href, { redirect: "error", signal });
    }
    assert(reply.ok);
    return reply.json();
  }

  step = "verify public reachability and unsigned, malformed and expired request rejection";
  const reachable = await fetch(upstream + "?action=health", { signal: AbortSignal.timeout(15000) });
  assert(reachable.ok && (await reachable.json()).data?.reachable === true);
  assert.equal((await direct("{}")).error?.code, "UNAUTHORIZED");
  assert.equal((await direct("{")).error?.code, "INVALID");
  const payload = JSON.stringify({ action: "health", input: {}, at: Date.now() - 300000, clientKey: "a".repeat(64) });
  const signature = createHmac("sha256", config.env.BHUVAMART_PROXY_SECRET).update(payload).digest("hex");
  assert.equal((await direct(JSON.stringify({ payload, signature }))).error?.code, "UNAUTHORIZED");
  const denied = await callBackend(config.env, "admin:adminSession", {}, "staging-auth-probe", "0".repeat(64));
  assert.equal(denied.error?.code, "UNAUTHORIZED");
  console.log("Live Apps Script reachability and request rejection passed.");

  let cookie;
  async function local(path, body, expected = 200) {
    const result = await fetch(stagingOrigin + path, {
      method: "POST", headers: { Origin: stagingOrigin, "Content-Type": "application/json", ...(cookie && { Cookie: cookie }) },
      body: JSON.stringify(body), signal: AbortSignal.timeout(25000),
    });
    assert.equal(result.status, expected);
    if (path === "/api/local/session" && expected === 200) cookie = result.headers.get("Set-Cookie").split(";")[0];
    return result.json();
  }
  async function admin(action, input = {}, expected = 200) {
    step = action;
    const result = await local("/api/admin", { action, input }, expected);
    assert.equal(result.success, expected === 200);
    return result;
  }

  step = "verify unauthenticated local admin rejection and authenticated staging login";
  await admin("adminSession", {}, 401);
  step = "verify local login, remote identity and signed Sheets health";
  assert.equal((await local("/api/local/session", { key: config.key })).success, true);
  assert.equal((await admin("adminSession")).data.email, config.operator);
  const { settings, integrations } = (await admin("getSettings")).data;
  assert(settings.storeName === config.store && !settings.accepting && !settings.cod && settings.online === false);
  assert(integrations.gateway && integrations.appsScript && integrations.sheets && integrations.healthy);
  for (const action of ["listAdminProducts", "listAdminCategories", "getInventory", "listOrders", "listCustomers",
    "listCoupons", "getStorefrontSettings", "listAuditLogs", "listSecurityAuditLogs", "listUsers"]) await admin(action);
  const day = new Date().toISOString().slice(0, 10);
  await admin("getDashboardMetrics", { from: day, to: day });
  console.log("Live admin reads, signed Sheets health and local access checks passed.");

  if (process.argv.includes("--write")) {
    const suffix = randomUUID().slice(0, 8);
    testSku = "LOCAL-TEST-" + suffix.toUpperCase();
    const category = (await admin("createCategory", { key: randomUUID(), category: {
      name: "Local test " + suffix, slug: "local-test-" + suffix, active: true,
    } })).data;
    const input = { key: randomUUID(), product: {
      id: "", sku: testSku, slug: "local-test-product-" + suffix, name: "Local test product " + suffix,
      category: category.name, details: { categoryId: category.id }, summary: "Synthetic staging verification.",
      description: "Synthetic staging verification.", mrp: 500, price: 400, stock: 3, reserved: 0,
      threshold: 1, images: [], status: "Draft", specifications: "", weight: "", dimensions: "",
      seoTitle: "", seoDescription: "",
    } };
    const product = (await admin("createProduct", input)).data;
    assert.equal((await admin("createProduct", input)).data.id, product.id);
    assert.equal((await admin("createProduct", { ...input, key: randomUUID(), product: {
      ...input.product, slug: input.product.slug + "-duplicate",
    } }, 409)).error.code, "CONFLICT");
    const edited = (await admin("updateProduct", { key: randomUUID(), product: { ...product, price: 425 } })).data;
    assert.equal(edited.price, 425);
    const published = (await admin("publishProduct", { key: randomUUID(), id: product.id, status: "Active" })).data;
    assert.equal(published.status, "Active");
    await admin("adjustStock", { key: randomUUID(), productId: product.id, change: 2, reason: "Staging count" });
    const saved = (await admin("getAdminProduct", { id: product.id })).data;
    assert.equal(saved.stock, 5);
    const draft = (await admin("updateProduct", { key: randomUUID(), product: { ...saved, status: "Draft" } })).data;
    assert.equal(draft.status, "Draft");
    assert.equal(draft.price, 425);
    await admin("adjustStock", { key: randomUUID(), productId: product.id, change: -100, reason: "Staging invalid count" }, 409);
    await admin("updateCategory", { key: randomUUID(), category: { ...category, description: "Verified staging category." } });
    await admin("archiveProduct", { key: randomUUID(), id: product.id });
    await admin("archiveCategory", { key: randomUUID(), id: category.id });
    const logs = (await admin("listAuditLogs", { search: "createProduct", size: 100 })).data.items;
    assert.equal(logs.filter(item => item.id === input.key && item.status === "committed").length, 1);
    console.log(`Live write, read-back, publication, stock, idempotency and audit checks passed. Archived synthetic SKU: ${testSku}`);
  }
  step = "close the verifier session";
  await local("/api/local/logout", {});
} catch {
  console.error(`Staging verification stopped at: ${step}.${testSku ? ` Inspect synthetic SKU ${testSku} before retrying.` : ""}`);
  process.exitCode = 1;
}
