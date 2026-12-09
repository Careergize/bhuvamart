import { callBackend, failure, readInput, response } from "./commerce.js";

const statuses = { INVALID: 422, UNAUTHORIZED: 401, FORBIDDEN: 403, NOT_FOUND: 404,
  CONFLICT: 409, STOCK: 409, RATE_LIMIT: 429, RETRY: 503, UNAVAILABLE: 503 };
const sessionCookie = "__Host-bhuvamart-admin";
const challengeCookie = "__Host-bhuvamart-login";
const clientIdPattern = /^[\w-]+\.apps\.googleusercontent\.com$/;
const tokenPattern = /^[a-f0-9]{64}$/;
const usernamePattern = /^[a-z0-9][a-z0-9._-]{2,63}$/;
const passwordHashPattern = /^pbkdf2-sha256\$600000\$([a-f0-9]{32})\$([a-f0-9]{64})$/;
const passwordIterations = 600000;
const encoder = new TextEncoder();
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
export const randomAdminToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const hashAdminToken = async value => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))));
const decode = value => Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), character => character.charCodeAt(0));
const parse = value => JSON.parse(new TextDecoder().decode(decode(value)));
const denied = () => failure("UNAUTHORIZED", "Sign in with an approved administrator account.", 401);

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

let keyCache;
let keyFetch;
async function googleKeys() {
  const now = Date.now();
  if (keyCache?.until > now) return keyCache.keys;
  keyFetch ||= (async () => {
    const result = await fetch("https://www.googleapis.com/oauth2/v3/certs", {
      redirect: "error", signal: AbortSignal.timeout(5000),
    });
    if (!result.ok) throw new Error("Identity verification keys unavailable");
    const { keys } = await result.json();
    if (!Array.isArray(keys)) throw new Error("Identity verification keys unavailable");
    const maxAge = Number(/(?:^|[, ])max-age=(\d+)/i.exec(result.headers.get("Cache-Control") || "")?.[1] || 60);
    const age = Number(result.headers.get("Age") || 0);
    keyCache = { until: now + Math.max(0, Math.min(maxAge - age, 300)) * 1000, keys };
    return keys;
  })();
  try { return await keyFetch; } finally { keyFetch = undefined; }
}

export async function verifyGoogleIdentity(token, clientId, nonce, now = Date.now(), keys = googleKeys) {
  if (!clientIdPattern.test(clientId) || !tokenPattern.test(nonce) ||
      typeof token !== "string" || token.length > 8192 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return null;
  const [header, body, signature] = token.split(".");
  let claims, metadata;
  try { claims = parse(body); metadata = parse(header); } catch { return null; }
  const seconds = Math.floor(now / 1000);
  if (metadata?.alg !== "RS256" || typeof metadata.kid !== "string" ||
      !["accounts.google.com", "https://accounts.google.com"].includes(claims?.iss) ||
      claims.aud !== clientId || (claims.azp !== undefined && claims.azp !== clientId) ||
      claims.nonce !== nonce || claims.email_verified !== true ||
      !Number.isSafeInteger(claims.exp) || claims.exp <= seconds ||
      !Number.isSafeInteger(claims.iat) || claims.iat > seconds + 30 || claims.iat < seconds - 300 ||
      claims.exp <= claims.iat || (claims.nbf !== undefined && (!Number.isSafeInteger(claims.nbf) || claims.nbf > seconds)) ||
      typeof claims.sub !== "string" || !/^[\w-]{1,255}$/.test(claims.sub) ||
      typeof claims.email !== "string") return null;
  const email = claims.email.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      (!email.endsWith("@gmail.com") && !(typeof claims.hd === "string" && claims.hd))) return null;
  const jwk = (await keys()).find(key => key.kid === metadata.kid && key.kty === "RSA" &&
    (!key.alg || key.alg === "RS256") && (!key.use || key.use === "sig"));
  if (!jwk) return null;
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  let bytes;
  try { bytes = decode(signature); } catch { return null; }
  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, bytes, encoder.encode(header + "." + body));
  return valid ? { email, subject: claims.sub } : null;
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

export async function handleAdminRequest({ request, env, clientIp, passwordOnly = false, loopbackOrigin }, { backend = callBackend, verify = verifyGoogleIdentity } = {}) {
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
    if (passwordOnly && (action === "login" || action === "loginChallenge")) return failure("NOT_FOUND", "Operation not available.", 404);
    if (action === "loginChallenge") {
      if (!clientIdPattern.test(env.BHUVAMART_GOOGLE_CLIENT_ID)) throw new Error("Google login unavailable");
      const nonce = randomAdminToken();
      return setCookie(response({ success: true, data: { nonce, clientId: env.BHUVAMART_GOOGLE_CLIENT_ID } }),
        challengeCookie, nonce, 300);
    }
    if (action === "passwordLogin") {
      if (localHttp && (env.BHUVAMART_PROXY_SECRET?.length ?? 0) < 32) {
        return failure("UNAVAILABLE", "Set BHUVAMART_ADMIN_PROXY_SECRET in .env.admin.local to the Apps Script API_SHARED_SECRET (at least 32 characters).", 503);
      }
      const username = typeof input.username === "string" ? input.username.trim().toLowerCase() : "";
      const { password } = input;
      if (!usernamePattern.test(username) || typeof password !== "string" || !password.length || password.length > 128) return denied();
      const limit = await backend(env, "admin:loginAttempt", {}, client);
      if (!limit.success) return adminResult(limit);
      if (limit.data?.simpleLogin) {
      const simpleToken = randomAdminToken();
      const simple = await backend(env, "admin:simplePasswordLogin", {
        username, password, tokenHash: await hashAdminToken(simpleToken),
      }, client);
      if (simple.success) return setCookie(adminResult(simple), sessionCookie, simpleToken, 28800);
      return adminResult(simple);
      }
      const lookup = await backend(env, "admin:passwordLookup", { username }, client);
      if (!lookup.success) return adminResult(lookup);
      if (!await passwordMatches(password, lookup.data?.hash)) return adminResult(await backend(env, "admin:loginDenied", {}, client));
      const token = randomAdminToken();
      const saved = await backend(env, "admin:passwordSession", {
        username, id: lookup.data.id, revision: lookup.data.revision, tokenHash: await hashAdminToken(token),
      }, client);
      if (!saved.success) return adminResult(saved);
      const result = setCookie(adminResult(saved), sessionCookie, token, 28800);
      return setCookie(result, challengeCookie, "", 0);
    }
    if (action === "login") {
      // Charge all attempts before expensive verification or user lookup.
      const limit = await backend(env, "admin:loginAttempt", {}, client);
      if (!limit.success) {
        const result = adminResult(limit);
        if (result.status === 429) result.headers.set("Retry-After", "60");
        return result;
      }
      const nonce = cookie(request, challengeCookie);
      const identity = nonce && await verify(input.credential, env.BHUVAMART_GOOGLE_CLIENT_ID, nonce);
      if (!identity) return adminResult(await backend(env, "admin:loginDenied", {}, client));
      const token = randomAdminToken();
      const saved = await backend(env, "admin:login", {
        ...identity, nonceHash: await hashAdminToken(nonce), tokenHash: await hashAdminToken(token),
      }, client);
      if (!saved.success) return adminResult(saved);
      const result = setCookie(adminResult(saved), sessionCookie, token, 28800);
      return setCookie(result, challengeCookie, "", 0);
    }
    if (["loginAttempt", "loginDenied", "passwordLookup", "passwordSession", "simplePasswordLogin"].includes(action)) return failure("NOT_FOUND", "Operation not available.", 404);
    const token = cookie(request, sessionCookie);
    if (!token) return action === "logout" ? setCookie(response({ success: true, data: null }), sessionCookie, "", 0) : denied();
    const tokenHash = await hashAdminToken(token);
    if (action === "setUserPassword") {
      const owner = await backend(env, "admin:adminSession", {}, client, tokenHash);
      if (!owner.success) return adminResult(owner);
      if (owner.data?.role !== "OWNER") return failure("FORBIDDEN", "Only an owner can set passwords.", 403);
      const username = typeof input.username === "string" ? input.username.trim().toLowerCase() : "";
      const { password } = input;
      if (!usernamePattern.test(username) || typeof password !== "string" || password.length < 15 || password.length > 128) {
        return failure("INVALID", "Use a 3–64 character username and a 15–128 character password.", 422);
      }
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const hash = await derivePassword(password, salt);
      return adminResult(await backend(env, "admin:setUserPassword", {
        id: input.id, revision: input.revision, username,
        passwordHash: `pbkdf2-sha256$${passwordIterations}$${hex(salt)}$${hex(hash)}`,
      }, client, tokenHash));
    }
    const result = adminResult(await backend(env, "admin:" + action, input, client, tokenHash), action);
    if (result.status === 401 || (action === "logout" && result.ok)) return setCookie(result, sessionCookie, "", 0);
    return result;
  } catch {
    return failure("UNAVAILABLE", "The administrator service is temporarily unavailable.", 503);
  }
}
