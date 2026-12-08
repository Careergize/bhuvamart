const limits = { INVALID: 400, UNAUTHORIZED: 502, NOT_FOUND: 404, CONFLICT: 409,
  STOCK: 409, PRICE_CHANGED: 409, CLOSED: 503, RETRY: 503, UNAVAILABLE: 503, RATE_LIMIT: 429 };

export function response(value, status = 200) {
  return Response.json(value, { status, headers: {
    "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
  } });
}

export function failure(code, message, status) { return response({ success: false, data: null, error: { code, message }, requestId: crypto.randomUUID(), timestamp: new Date().toISOString() }, status);
}

export async function readInput(request, limit = 8000) {
  if (!request.body) throw new Error("Missing body");
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new Error("Body too large");
    }
    text += decoder.decode(value, { stream: true });
  }
  return JSON.parse(text + decoder.decode());
}

export async function callBackend(env, action, input, client = "public", sessionHash) {
  const upstream = env.BHUVAMART_APPS_SCRIPT_URL;
  const secret = env.BHUVAMART_PROXY_SECRET;
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(upstream || "") ||
      typeof secret !== "string" || secret.length < 32) {
    throw new Error("Store API is not configured");
  }
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sign = async (value) => Array.from(new Uint8Array(
    await crypto.subtle.sign("HMAC", key, encoder.encode(value)),
  ), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const payload = JSON.stringify({ at: Date.now(), action, input, clientKey: await sign("client:" + client), ...(action.startsWith("admin:") && { sessionHash, nonce: crypto.randomUUID() }) });
  const signal = AbortSignal.timeout(15000);
  let upstreamResponse = await fetch(upstream, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ payload, signature: await sign(payload) }),
    signal, redirect: "manual",
  });
  if ([301, 302, 303].includes(upstreamResponse.status)) {
    const target = new URL(upstreamResponse.headers.get("Location"));
    if (target.origin !== "https://script.googleusercontent.com" || target.username || target.password) throw new Error("Unexpected Apps Script redirect");
    upstreamResponse = await fetch(target.href, { signal, redirect: "error" });
  }
  if (!upstreamResponse.ok) throw new Error("Upstream unavailable");
  const result = await upstreamResponse.json();
  if (!result || (!Object.hasOwn(result, "data") && !result.error)) throw new Error("Invalid upstream response");
  return result;
}

export async function onRequest({ request, env, clientIp }) {
  const { method } = request;
  const url = new URL(request.url);
  const action = url.searchParams.get("action") || "catalogue";
  if (env.BHUVAMART_ENABLE_COMMERCE !== "true" ||
      (action === "order" && env.BHUVAMART_ENABLE_ORDER_SUBMISSION !== "true")) {
    return failure("NOT_FOUND", "Operation not available.", 404);
  }
  let input = {};
  if (method === "GET" && ["catalogue", "product", "health", "categories", "settings"].includes(action)) {
    input = action === "product" ? { identifier: url.searchParams.get("id")?.slice(0, 160) } : {};
  } else if (method === "POST" && ["quote", "order", "coupon"].includes(action)) {
    if (request.headers.get("Origin") !== url.origin ||
        request.headers.get("Content-Type")?.split(";")[0] !== "application/json") {
      return failure("INVALID", "Invalid request origin or content type.", 403);
    }
    try {
      input = await readInput(request);
      if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Invalid JSON");
    } catch {
      return failure("INVALID", "Invalid order data.", 400);
    }
  } else {
    return failure("NOT_FOUND", "Operation not available.", 404);
  }
  try {
    const client = clientIp ?? (request.headers.get("CF-Connecting-IP") || "unknown");
    const result = await callBackend(env, action, input, client);
    if (result.error) return response(result, limits[result.error.code] || 502);
    if (action === "catalogue" && result.success === true) {
      return response({ ...result, data: {
        ...result.data, orderSubmissionEnabled: env.BHUVAMART_ENABLE_ORDER_SUBMISSION === "true",
      } });
    }
    return response(result);
  } catch {
    return failure("UNAVAILABLE", "The store is temporarily unavailable. Please try again.", 503);
  }
}
