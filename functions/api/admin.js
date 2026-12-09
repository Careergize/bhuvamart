import { callBackend, failure, readInput, response } from "./commerce.js";

const profile = { id: "public-admin", username: "Store manager", email: "Store manager", role: "OWNER", active: true, revision: 1, openAccess: true };
export function adminResult(result) {
  const statuses = { INVALID: 422, NOT_FOUND: 404, CONFLICT: 409, STOCK: 409, RATE_LIMIT: 429, RETRY: 503, UNAVAILABLE: 503 };
  return response(result, result.error ? statuses[result.error.code] || 502 : 200);
}
export async function readAdminOperation(request) {
  try {
    const { action, input } = await readInput(request, 42000);
    return typeof action === "string" && /^[a-zA-Z]{3,35}$/.test(action) && input && typeof input === "object" && !Array.isArray(input) ? { action, input } : null;
  } catch { return null; }
}
export const onRequest = context => handleAdminRequest(context);
export async function handleAdminRequest({ request, env, clientIp }, { backend = callBackend } = {}) {
  if (env.BHUVAMART_ENABLE_ADMIN !== "true") return failure("NOT_FOUND", "Admin API unavailable.", 404);
  if (request.method !== "POST" || request.headers.get("Content-Type")?.split(";")[0] !== "application/json") return failure("INVALID", "Use a JSON POST request.", 422);
  const operation = await readAdminOperation(request);
  if (!operation) return failure("INVALID", "Invalid admin operation.", 422);
  if (["adminSession", "passwordLogin", "login"].includes(operation.action)) return response({ success: true, data: profile });
  if (operation.action === "logout") return response({ success: true, data: null });
  try {
    return adminResult(await backend(env, "admin:" + operation.action, operation.input, clientIp || "public-admin"));
  } catch {
    return failure("UNAVAILABLE", "The administrator service is temporarily unavailable.", 503);
  }
}
