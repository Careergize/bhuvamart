import { callBackend, failure, readInput, response } from "./commerce.js";

const statuses = { INVALID: 422, UNAUTHORIZED: 401, FORBIDDEN: 403, NOT_FOUND: 404,
  CONFLICT: 409, STOCK: 409, RATE_LIMIT: 429, RETRY: 503, UNAVAILABLE: 503 };
const sessionCookie = "__Host-bhuvamart-admin";
const tokenPattern = /^[a-f0-9]{64}$/;
const passwordHashPattern = /^pbkdf2-sha256\$600000\$([a-f0-9]{32})\$([a-f0-9]{64})$/;
const passwordIterations = 600000;
const encoder = new TextEncoder();
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
export const randomAdminToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const hashAdminToken = async value => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))));
const denied = () => failure("UNAUTHORIZED", "Sign in with an approved administrator account.", 401);
const normalizedEmail = value => typeof value === "string" ? value.trim().toLowerCase() : "";
const validEmail = email => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
const validPassword = value => typeof value === "string" && value.length >= 15 && value.length <= 128;

async function passwordVerifier(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derivePassword(password, salt);
  return `pbkdf2-sha256$${passwordIterations}$${hex(salt)}$${hex(hash)}`;
}

async function derivePassword(password, salt) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({
    name: "PBKDF2", hash: "SHA-256", salt, iterations: passwordIterations,
  }, key, 256));
}

async function passwordMatches(password, storedHash) {
  const parts = typeof storedHash === "string" && passwordHashPattern.exec(storedHash);
  const salt = parts ? Uint8Array.from(parts[1].match(/../g), value => parseInt(value, 16)) : new Uint8Array(16);
  const expected = parts ? Uint8Array.from(parts[2].match(/../g), value => parseInt(value, 16)) : new Uint8Array(32);
  const actual = await derivePassword(password, salt);
  const difference = actual.reduce((result, byte, index) => result | (byte ^ expected[index]), 0);
  return Boolean(parts) && difference === 0;
}

function cookie(request, name) {
  const values = (request.headers.get("Cookie") || "").split(";").map(part => part.trim())
    .filter(part => part.startsWith(name + "=")).map(part => part.slice(name.length + 1));
  return values.length === 1 && tokenPattern.test(values[0]) ? values[0] : "";
}

function setCookie(result, name, value, maxAge) {
  result.headers.append("Set-Cookie", name + "=" + value + "; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=" + maxAge);
  return result;
}

export function adminResult(result, action) {
  if (action === "getSettings" && result.success === true && result.data?.integrations) {
    result.data.integrations.gateway = true;
  }
  return response(result, result.error ? statuses[result.error.code] || 502 : 200);
}

export async function readAdminOperation(request) {
  let body;
  try { body = await readInput(request, 42000); } catch { return null; }
  const { action, input } = body || {};
  return typeof action === "string" && /^[a-zA-Z]{3,35}$/.test(action) && input &&
    typeof input === "object" && !Array.isArray(input) ? { action, input } : null;
}

export function onRequest(context) {
  return handleAdminRequest(context);
}

export async function handleAdminRequest({ request, env, clientIp, loopbackOrigin }, { backend = callBackend } = {}) {
  const url = new URL(request.url);
  if (env.BHUVAMART_ENABLE_ADMIN !== "true") return failure("NOT_FOUND", "Admin API unavailable.", 404);
  const localHttp = url.origin === loopbackOrigin && url.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((!localHttp && url.protocol !== "https:") || url.origin !== env.BHUVAMART_ADMIN_ORIGIN ||
      request.method !== "POST" || request.headers.get("Origin") !== url.origin ||
      request.headers.get("Content-Type")?.split(";")[0] !== "application/json") {
    return failure("FORBIDDEN", "Invalid request origin or format.", 403);
  }
  try {
    const operation = await readAdminOperation(request);
    if (!operation) return failure("INVALID", "Invalid admin operation.", 422);
    const { action, input } = operation;
    const client = clientIp ?? (request.headers.get("CF-Connecting-IP") || "unknown");
    if (action === "passwordLogin" || action === "resetPassword") {
      if (localHttp && (env.BHUVAMART_PROXY_SECRET?.length ?? 0) < 32) {
        return failure("UNAVAILABLE", "Set BHUVAMART_ADMIN_PROXY_SECRET in .env.admin.local to the Apps Script API_SHARED_SECRET (at least 32 characters).", 503);
      }
      const email = normalizedEmail(input.email);
      const { password, resetCode } = input;
      if (!validEmail(email) || typeof password !== "string" || !password.length || password.length > 128) return denied();
      if (action === "resetPassword" && !validPassword(password)) return failure("INVALID", "Use a 15–128 character password.", 422);
      const limit = await backend(env, "admin:loginAttempt", { accountKey: (await hashAdminToken(email)).slice(0, 16) }, client);
      if (!limit.success) return adminResult(limit);
      if (action === "resetPassword") {
        if (typeof resetCode !== "string" || !tokenPattern.test(resetCode)) return denied();
        const result = adminResult(await backend(env, "admin:resetPassword", {
          email, resetHash: await hashAdminToken(resetCode), passwordHash: await passwordVerifier(password),
        }, client));
        return result.ok ? setCookie(result, sessionCookie, "", 0) : result;
      }
      const lookup = await backend(env, "admin:passwordLookup", { email }, client);
      if (!lookup.success) return adminResult(lookup);
      if (!await passwordMatches(password, lookup.data?.hash)) return adminResult(await backend(env, "admin:loginDenied", {}, client));
      const token = randomAdminToken();
      const saved = await backend(env, "admin:passwordSession", {
        email, id: lookup.data.id, revision: lookup.data.revision, tokenHash: await hashAdminToken(token),
      }, client);
      if (!saved.success) return adminResult(saved);
      return setCookie(adminResult(saved), sessionCookie, token, 28800);
    }
    if (["login", "loginChallenge", "loginAttempt", "loginDenied", "passwordLookup", "passwordSession", "passwordForSession", "setUserPassword"].includes(action)) {
      return failure("NOT_FOUND", "Operation not available.", 404);
    }
    const token = cookie(request, sessionCookie);
    if (!token) return action === "logout" ? setCookie(response({ success: true, data: null }), sessionCookie, "", 0) : denied();
    const tokenHash = await hashAdminToken(token);
    if (action === "issuePasswordReset") {
      const resetCode = randomAdminToken();
      const issued = await backend(env, "admin:issuePasswordReset", {
        id: input.id, revision: input.revision, resetHash: await hashAdminToken(resetCode),
      }, client, tokenHash);
      return issued.success ? response({ success: true, data: { ...issued.data, resetCode } }) : adminResult(issued);
    }
    if (action === "changePassword") {
      const { currentPassword, password } = input;
      if (typeof currentPassword !== "string" || !currentPassword.length || currentPassword.length > 128 || !validPassword(password)) {
        return failure("INVALID", "Enter your current password and a new password of 15–128 characters.", 422);
      }
      const lookup = await backend(env, "admin:passwordForSession", {}, client, tokenHash);
      if (!lookup.success) return adminResult(lookup);
      const limit = await backend(env, "admin:loginAttempt", {
        accountKey: (await hashAdminToken(lookup.data.email)).slice(0, 16),
      }, client);
      if (!limit.success) return adminResult(limit);
      if (!await passwordMatches(currentPassword, lookup.data.hash)) {
        await backend(env, "admin:loginDenied", {}, client);
        return failure("INVALID", "The current password could not be verified.", 422);
      }
      const changed = adminResult(await backend(env, "admin:changePassword", {
        revision: lookup.data.revision, passwordHash: await passwordVerifier(password),
      }, client, tokenHash));
      return changed.ok ? setCookie(changed, sessionCookie, "", 0) : changed;
    }
    const result = adminResult(await backend(env, "admin:" + action, input, client, tokenHash), action);
    if (result.status === 401 || (action === "logout" && result.ok)) return setCookie(result, sessionCookie, "", 0);
    return result;
  } catch {
    return failure("UNAVAILABLE", "The administrator service is temporarily unavailable.", 503);
  }
}
