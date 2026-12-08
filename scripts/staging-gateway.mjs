import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { Readable } from "node:stream";
import { adminResult, readAdminOperation } from "../functions/api/admin.js";
import { callBackend, failure, onRequest as commerceRequest, readInput, response } from "../functions/api/commerce.js";

export const stagingOrigin = "http://127.0.0.1:4179";
const lifetime = 60 * 60;
const cookieName = "bhuvamart_staging_session";
const digest = value => createHash("sha256").update(value).digest();

export function stagingConfig(values) {
  const url = values.BHUVAMART_APPS_SCRIPT_URL;
  const secret = values.BHUVAMART_PROXY_SECRET;
  const operator = values.BHUVAMART_STAGING_ADMIN_EMAIL?.trim().toLowerCase();
  const store = values.BHUVAMART_STAGING_STORE_NAME?.trim();
  const key = values.BHUVAMART_LOCAL_ADMIN_KEY;
  if (values.BHUVAMART_STAGING_CONFIRMED !== "true" ||
      !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url || "") ||
      typeof secret !== "string" || secret.length < 32 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(operator || "") ||
      !store || !/^[a-f0-9]{64}$/.test(key || "") || key === secret) {
    throw new Error("Invalid or incomplete staging configuration. Follow LOCAL_STAGING_SETUP.md.");
  }
  return { operator, store, key, env: {
    BHUVAMART_ENABLE_ADMIN: "true",
    BHUVAMART_APPS_SCRIPT_URL: url,
    BHUVAMART_PROXY_SECRET: secret,
  } };
}

export function createStagingGateway(config, { backend = callBackend, now = Date.now } = {}) {
  const loginHash = digest(config.key);
  let session;
  let retryAfter = 0;
  const cookie = request => request.headers.get("Cookie")?.split(";")
    .map(part => part.trim()).find(part => part.startsWith(cookieName + "="))?.slice(cookieName.length + 1);
  const validSession = request => {
    const value = cookie(request);
    return Boolean(session && value && session.expires > now() &&
      timingSafeEqual(session.hash, digest(value)));
  };
  const setCookie = (result, value, maxAge) => {
    result.headers.set("Set-Cookie", `${cookieName}=${value}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${maxAge}`);
    return result;
  };
  const safeSettings = settings => settings?.storeName === config.store &&
    settings.accepting === false && settings.cod === false && settings.online === false;
  const call = (action, input, hash) => backend(config.env, "admin:" + action, input, "local-staging", hash);
  const sessionHash = request => digest(cookie(request)).toString("hex");
  async function probe(hash) {
    const [status, settings] = await Promise.all([
      backend(config.env, "health", {}, config.operator),
      call("getSettings", {}, hash),
    ]);
    return status.success === true && status.data?.healthy === true &&
      settings.success === true && safeSettings(settings.data?.settings);
  }
  return async function route(request) {
    const url = new URL(request.url);
    if (url.origin === stagingOrigin && url.pathname === "/api/commerce" &&
        url.search === "?action=catalogue" && request.method === "GET") {
      if (!validSession(request)) return failure("UNAUTHORIZED", "Sign in to preview the staging catalogue.", 401);
      const identity = await call("adminSession", {}, sessionHash(request));
      if (!identity.success) return adminResult(identity);
      return commerceRequest({ request, env: { ...config.env, BHUVAMART_ENABLE_COMMERCE: "true" } });
    }
    if (url.origin !== stagingOrigin || request.headers.get("Origin") !== stagingOrigin ||
        request.method !== "POST" || request.headers.get("Content-Type")?.split(";")[0] !== "application/json") {
      return failure("FORBIDDEN", "Use the local staging origin and JSON POST.", 403);
    }
    if (url.pathname === "/api/local/session") {
      if (now() < retryAfter) return failure("RATE_LIMIT", "Wait before trying again.", 429);
      retryAfter = now() + 1000;
      let body;
      try { body = await readInput(request, 512); } catch { return failure("INVALID", "Invalid sign-in request.", 422); }
      if (typeof body?.key !== "string" || !timingSafeEqual(loginHash, digest(body.key))) {
        return failure("UNAUTHORIZED", "Invalid local access key.", 401);
      }
      const token = randomBytes(32).toString("hex");
      const hash = digest(token).toString("hex");
      try {
        const login = await call("login", { email: config.operator, local: true, tokenHash: hash });
        if (!login.success || login.data?.email !== config.operator || !await probe(hash)) {
          if (login.success) await call("logout", {}, hash);
          return failure("UNAVAILABLE", "Staging identity, store name, checkout flags or Sheets health could not be verified.", 503);
        }
        if (session && session.expires > now()) {
          const prior = await call("logout", {}, session.hash.toString("hex"));
          if (!prior.success && prior.error?.code !== "UNAUTHORIZED") return adminResult(prior);
        }
      } catch {
        return failure("UNAVAILABLE", "Staging Apps Script is unavailable.", 503);
      }
      session = { hash: digest(token), expires: now() + lifetime * 1000 };
      return setCookie(response({ success: true, data: null }), token, lifetime);
    }
    if (url.pathname === "/api/local/logout") {
      if (validSession(request)) {
        const result = await call("logout", {}, sessionHash(request));
        if (!result.success && result.error?.code !== "UNAUTHORIZED") return adminResult(result);
        session = undefined;
      }
      return setCookie(response({ success: true, data: null }), "", 0);
    }
    if (url.pathname !== "/api/admin") return failure("NOT_FOUND", "Operation not available in staging.", 404);
    if (!validSession(request)) return failure("UNAUTHORIZED", "Sign in to the local staging gateway.", 401);
    const operation = await readAdminOperation(request);
    if (!operation) return failure("INVALID", "Invalid admin operation.", 422);
    const { action, input } = operation;
    if (["login", "loginAttempt", "loginDenied", "passwordLogin", "passwordLookup", "passwordSession", "passwordForSession",
      "setUserPassword", "changePassword", "issuePasswordReset", "resetPassword",
      "recordCodPayment", "updateOrderStatus", "updateTrackingDetails"].includes(action) ||
        (action === "updateSettings" && !safeSettings(input.settings))) {
      return failure("FORBIDDEN", "This operation is disabled in local staging.", 403);
    }
    return adminResult(await call(action, input, sessionHash(request)), action);
  };
}

export function stagingPlugin(route, { origin = stagingOrigin, matches = path => path?.startsWith("/api/") } = {}) {
  const expectedHost = new URL(origin).host;
  return {
    name: "bhuvamart-loopback-staging",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = req.url?.split("?")[0];
        if (!matches(path)) return next();
        let result;
        try {
          if (!["127.0.0.1", "::1"].includes(req.socket.remoteAddress) || req.headers.host !== expectedHost ||
              !path.startsWith("/") || path.startsWith("//")) {
            result = failure("FORBIDDEN", "Loopback requests only.", 403);
          } else {
            const method = req.method || "GET";
            result = await route(new Request(origin + req.url, {
              method, headers: req.headers,
              ...(!["GET", "HEAD"].includes(method) && { body: Readable.toWeb(req), duplex: "half" }),
            }));
          }
        } catch {
          result = failure("UNAVAILABLE", "The local staging gateway could not complete this request.", 503);
        }
        const headers = Object.fromEntries(result.headers);
        const cookies = result.headers.getSetCookie();
        if (cookies.length) headers["set-cookie"] = cookies;
        res.writeHead(result.status, headers);
        res.end(await result.text());
      });
    },
  };
}
