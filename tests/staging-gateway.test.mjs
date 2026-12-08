import assert from "node:assert/strict";
import test from "node:test";
import { createStagingGateway, stagingConfig, stagingOrigin } from "../scripts/staging-gateway.mjs";

const actor = "operator@example.invalid";
const store = "Isolated test fixture";
const key = "a".repeat(64);
const values = {
  BHUVAMART_STAGING_CONFIRMED: "true", BHUVAMART_APPS_SCRIPT_URL: "https://script.google.com/macros/s/test/exec",
  BHUVAMART_PROXY_SECRET: "b".repeat(64), BHUVAMART_STAGING_ADMIN_EMAIL: actor,
  BHUVAMART_STAGING_STORE_NAME: store, BHUVAMART_LOCAL_ADMIN_KEY: key,
};
const request = (path, body, headers = {}) => new Request(stagingOrigin + path, {
  method: "POST", headers: { Origin: stagingOrigin, "Content-Type": "application/json", ...headers },
  body: JSON.stringify(body),
});
const settings = { storeName: store, accepting: false, cod: false, online: false };
const readiness = async (_, action) => {
  if (action === "health") return { success: true, data: { healthy: true } };
  if (action === "admin:getSettings") return { success: true, data: { settings } };
  return { success: true, data: { email: actor } };
};

test("local staging configuration requires explicit staging confirmation and independent keys", () => {
  assert.throws(() => stagingConfig({ ...values, BHUVAMART_STAGING_CONFIRMED: "false" }));
  assert.throws(() => stagingConfig({ ...values, BHUVAMART_LOCAL_ADMIN_KEY: values.BHUVAMART_PROXY_SECRET }));
  assert.throws(() => stagingConfig({ ...values, BHUVAMART_APPS_SCRIPT_URL: "https://example.invalid/test" }));
});

test("loopback login rejects missing, wrong and cross-origin credentials, expires and logs out", async () => {
  let timestamp = 1000;
  let probes = 0;
  const calls = [];
  const route = createStagingGateway(stagingConfig(values), { now: () => timestamp, backend: (...args) => {
    probes++;
    calls.push(args.slice(1));
    return readiness(...args);
  } });
  assert.equal((await route(request("/api/admin", { action: "adminSession", input: {} }))).status, 401);
  assert.equal((await route(new Request(stagingOrigin + "/api/commerce?action=catalogue"))).status, 401);
  assert.equal((await route(request("/api/local/session", { key }, { Origin: "https://example.invalid" }))).status, 403);
  assert.equal((await route(request("/api/local/session", { key: "invalid" }))).status, 401);
  assert.equal((await route(request("/api/local/session", { key }))).status, 429);
  assert.equal(probes, 0);
  timestamp += 1000;
  const login = await route(request("/api/local/session", { key }));
  assert.equal(login.status, 200);
  assert.equal(probes, 3);
  const header = login.headers.get("Set-Cookie");
  assert.match(header, /HttpOnly; SameSite=Strict; Max-Age=3600/);
  const headers = { Cookie: header.split(";")[0] };
  const token = headers.Cookie.split("=")[1];
  assert.equal(calls[0][0], "admin:login");
  assert.deepEqual(calls[0][1], { email: actor, local: true, tokenHash: calls[0][1].tokenHash });
  assert.match(calls[0][1].tokenHash, /^[a-f0-9]{64}$/);
  assert.equal(JSON.stringify(calls).includes(token), false);
  assert.equal((await route(request("/api/commerce", { action: "order" }, headers))).status, 404);
  assert.equal((await route(request("/api/admin", { action: "recordCodPayment", input: {} }, headers))).status, 403);
  assert.equal((await route(request("/api/admin", { action: "updateSettings", input: { settings: { ...settings, cod: true } } }, headers))).status, 403);
  assert.equal((await route(request("/api/admin", { action: "adminSession", input: [] }, headers))).status, 422);
  assert.equal(probes, 3);
  timestamp += 3600000;
  assert.equal((await route(request("/api/admin", { action: "adminSession", input: {} }, headers))).status, 401);
  const renewed = (await route(request("/api/local/session", { key }))).headers.get("Set-Cookie").split(";")[0];
  assert.equal((await route(request("/api/local/logout", {}, { Cookie: renewed }))).status, 200);
  assert.equal(calls.at(-1)[0], "admin:logout");
  assert.equal((await route(request("/api/admin", { action: "adminSession", input: {} }, { Cookie: renewed }))).status, 401);
});

test("login fails closed when the remote store is wrong, open or unavailable", async () => {
  for (const unsafe of [{ ...settings, storeName: "Wrong store" }, { ...settings, accepting: true }]) {
    const route = createStagingGateway(stagingConfig(values), {
      backend: (...args) => args[1] === "admin:getSettings" ? { success: true, data: { settings: unsafe } } : readiness(...args),
    });
    const denied = await route(request("/api/local/session", { key }));
    assert.equal(denied.status, 503);
    assert.equal(denied.headers.has("Set-Cookie"), false);
  }
  const route = createStagingGateway(stagingConfig(values), { backend: async () => { throw new Error("fixture"); } });
  assert.equal((await route(request("/api/local/session", { key }))).status, 503);
});
