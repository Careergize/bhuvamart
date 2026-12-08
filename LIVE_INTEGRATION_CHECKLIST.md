# Isolated live integration acceptance checklist

**Status: prepared, pending authorization.** Execute against the new client-owned Restricted workbook and approved staging hostname only. Real order submission, online payment, COD reconciliation and email remain disabled. The Node and browser runs exercise local mocks. The checks below are actual provider acceptance tests and have not run.

## Gate 1 — Google setup and reproducibility

- Complete the approved [Google setup](CLIENT_GOOGLE_SETUP_GUIDE.md). Record the test project name and deployment version privately. Run `validateConfiguration()`; expect `valid: true`.
- Run `setupTestDatabase()`, seed twice, then run `runBackendSmokeTests()`. Expect 15 named managed tabs and unchanged headers, IDs, data and single Settings data row on repeat. Verify the Draft fixture, stock 3, inventory log and one corresponding receipt and audit row. Leave the starter blank tab if present.
- Run the [authentication migration and first-owner initialization](ADMIN_AUTHENTICATION.md) on the isolated test workbook.
- Run the three direct endpoint probes from the setup guide. Expect shallow reachability only and application-level `UNAUTHORIZED` for catalogue GET and unsigned POST. A 200 status from Google is insufficient by itself.

## Gate 2 — Google sign-in and gateway

Complete [the approved staging configuration](ENVIRONMENT_CONFIGURATION.md). From an unauthenticated PowerShell session, use the exact staging base URL. Do not follow redirects for this check.

```powershell
$staging = (Read-Host 'Approved HTTPS staging origin, no path').TrimEnd('/')
curl.exe --silent --show-error --output NUL --write-out '%{http_code}\n' "$staging/admin"
curl.exe --silent --show-error --output NUL --write-out '%{http_code}\n' "$staging/admin/products"
'{"action":"adminSession","input":{}}' | curl.exe --silent --show-error --output NUL --write-out '%{http_code}\n' -H "Origin: $staging" -H 'Content-Type: application/json' --data-binary '@-' "$staging/api/admin"
curl.exe --silent --show-error --output NUL --write-out '%{http_code}\n' "$staging/api/commerce?action=catalogue"
```

Expect the public sign-in shell on admin HTML paths. The session endpoint should return 401 with no cookie on the allowed origin, 403 for an invalid origin, or 404 when admin is disabled. Anonymous responses must contain no admin data. Public commerce must return 404 when an authorized staging session reaches the function. Repeat across preview, custom and base hostnames, and verify a known unapproved Google identity is denied. A successful owner sign-in must open the dashboard without a demo button.

From the authenticated staging dashboard, use browser DevTools Console for read checks. The browser supplies the current admin session cookie automatically. This helper prints no credentials.

```js
const adminCheck = async (action, input = {}) => {
  const res = await fetch("/api/admin", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, input }),
  });
  const result = await res.json();
  return { status: res.status, cache: res.headers.get("Cache-Control"), ...result };
};
await adminCheck("adminSession");
await adminCheck("getSettings");
await adminCheck("listSecurityAuditLogs", { page: 1, size: 10 });
await adminCheck("listAuditLogs", { page: 1, size: 10, search: "createProduct" });
```

Expect a 200 envelope, the approved actor on session, and Apps Script, Sheets and gateway connected on settings. `healthy` is false while a write marker is pending. Audit records return a short page of event metadata. Use the workbook or this protected API for audit reads. The owner can also view security and store operations events under **Audit logs**.

## Gate 3 — Admin feature and write tests

Use synthetic names and SKUs unique to the test run. Use a new `crypto.randomUUID()` per intended mutation. The UUID identifies a business operation, and must be reused with the exact same input to retry that operation. Approve test writes only on the isolated Sheet.

| Case | Steps | Expected result |
| --- | --- | --- |
| Product lifecycle | Create a Draft from Products with a synthetic SKU, edit its price, publish it, then archive it. Reload details after each operation. | One stable product ID. Current version increases on edits. Archive preserves the row and history. |
| Category lifecycle | Create and edit a category in Categories. Assign it to a synthetic product, then archive the category after testing. | Category retains its ID. Duplicate slug is rejected. Archived category stays in the private sheet. |
| Inventory | Adjust an approved test SKU by +2, reload, then try a reduction below reserved or available stock. | First write increments stock and creates one movement. Second returns `STOCK` with no change. |
| Duplicate and invalid inputs | Submit a second product using the existing SKU but a different slug and key. Try a negative price. Run `await adminCheck("listAdminProducts", [])` in the owner console. | 409 conflict for duplicate SKU, 422 invalid for bad price and malformed input. No extra product or commit audit records. |
| Concurrent mutation | Start from one fetched product version. Prepare two different price updates using that version and different keys. Invoke `Promise.all` on the two console calls below. | One succeeds and one is stale or temporarily retries. Retrying the contender with the same stale version after the first succeeds yields conflict. Exactly one price version is committed. |
| Retry and idempotency | Save the exact input and UUID. Submit twice, then submit with the same UUID and a changed price. For a controlled failure, interrupt the first response using DevTools offline throttling and restore the network before retrying. | Identical requests resolve to one original receipt and one write. Changed input returns 409. A lost response creates at most one stock or product change. If results remain uncertain, stop and reconcile. |
| Store settings and content | Change a safe contact field, add a synthetic banner and toggle an announcement in the test dashboard. Reload each screen. | Settings survive reload. Banner order and announcement persist. Original storefront still uses its original static content. |
| Discounts | Create an inactive coupon, edit its value, then archive it. | Coupon changes persist and the archived record leaves the dashboard list. |
| Order/customer reads and analytics | Open Orders, Customers and Analytics against the seeded test workbook. | Reads return valid empty results for orders and customers, plus an analytics summary. The seed creates no real orders. |
| Audit and privacy | Query `listAuditLogs` after writes and compare the test audit and receipt rows. Repeat without authorization and attempt `/api/commerce?action=listAuditLogs`. | One audit event per committed mutation. Admin response has event ID, action, status, timestamp and actor only. Anonymous and public lanes expose no audit, order, customer or receipt records. |
| Live API outage | After signing into the approved test UI, use DevTools request blocking for `*/api/admin` and reload an admin route. Remove the block and select Retry. | An error and retry appear. No synthetic dashboard content appears. The route recovers when the API responds. |

Concurrency example on the authenticated staging origin. Use a dedicated synthetic record and stop if the read failed.

```js
const read = await adminCheck("getAdminProduct", { id: "<synthetic-product-id>" });
if (!read.success) throw new Error("Test product read failed");
const update = price => ({ key: crypto.randomUUID(), product: { ...read.data, price } });
const competing = [update(401), update(402)];
await Promise.all(competing.map(input => adminCheck("updateProduct", input)));
```

## Exit criteria

Record case, result, environment and time without saving secrets, JWTs, workbook IDs or customer details in source control. Keep sales switches off and confirm no notification trigger exists. On a deployment mismatch, unexpected data, or uncertain write, disable test admin, retain the operation key and consult [write recovery](apps-script/BACKEND_SECURITY.md). Separate approval is required before any production or catalogue cutover.
