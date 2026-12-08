# BhuvaMart frontend and Apps Script integration

The storefront and administration dashboard use the existing Cloudflare Pages Functions. The Functions sign requests to Apps Script, which reads and writes the existing Google Sheets database. The frontend uses relative API routes. Configure the Apps Script URL and shared secret in the Functions runtime.

## Deployment configuration

Use the supplied [Apps Script web app](https://script.google.com/macros/s/AKfycbyol4wbrGJlLzic1FOzrXHz7XuiP9nSh5rvTqzoLlBPsNZLon56jjBZw3-pGh35kI4v/exec) as the runtime value of `BHUVAMART_APPS_SCRIPT_URL`. This deployment is different from the address in the existing loopback staging configuration.

| Location | Setting | Required value |
| --- | --- | --- |
| Pages runtime | `BHUVAMART_APPS_SCRIPT_URL` | The supplied `/exec` URL |
| Pages encrypted secret | `BHUVAMART_PROXY_SECRET` | The matching Script Property `API_SHARED_SECRET` for that deployment |
| Pages runtime | `BHUVAMART_ADMIN_ORIGIN` | Exact hosted HTTPS origin |
| Pages runtime | `BHUVAMART_GOOGLE_CLIENT_ID` | Google Identity Services Web OAuth client ID configured for that origin |
| Build | `VITE_ENABLE_LIVE_ADMIN` | `true` to include the hosted dashboard |
| Pages runtime | `BHUVAMART_ENABLE_ADMIN`, `BHUVAMART_ENABLE_COMMERCE` | Set each to `true` on the intended environment after configuring its bindings |
| Pages runtime and Apps Script | Order acceptance and COD | Keep `BHUVAMART_ENABLE_ORDER_SUBMISSION=false` until live acceptance is approved. Order creation independently requires Apps Script to accept orders and the store settings to allow COD. |

Use the existing Google client and workbook prerequisites. The OAuth client needs the exact storefront origin, and the backend must recognize the signed-in Google account as an active provisioned `OWNER`, `ADMIN` or `STAFF`. The gateway verifies the credential, establishes an HttpOnly cookie and passes the session hash to Apps Script. The backend remains responsible for authorization. [Authentication setup](./ADMIN_AUTHENTICATION.md) · [Hosting configuration](./ENVIRONMENT_CONFIGURATION.md) · [Environment template](./.env.example)

## API integration matrix

Every row below is connected in local source and awaits signed verification against the supplied deployment. Existing admin integrations were retained. The storefront uses a centralized typed client and the dashboard uses its existing session-aware client.

| Module | Operations | Behavior |
| --- | --- | --- |
| Catalogue and detail | `catalogue` | Published product and category data, detail lookup, search, sort, filtering, inventory availability and backend rankings |
| Homepage and public business information | `catalogue` | Published banners, announcements, sections, branding, contact, policy and social fields |
| Guest bag, checkout and confirmation | `quote`, `coupon`, `order` | Google Sheets determines availability, discounts and totals. Quotes and receipts use paise. Only a validated receipt supplies an order reference. |
| Admin authentication | Gateway `loginChallenge`, `login`, `adminSession`, `logout` | Google identity, backend role and session, expiry and revocation |
| Overview and analytics | `getDashboardMetrics` | Order value, collected revenue, counts, recent orders, stock and trends |
| Products and categories | `listAdminProducts`, `getAdminProduct`, `createProduct`, `updateProduct`, `archiveProduct`, `duplicateProduct`, `listAdminCategories`, `createCategory`, `updateCategory` | Product status controls publication. Existing category forms save publication and archive state as part of editing. |
| Orders and settlement | `listOrders`, `getOrder`, `updateOrderStatus`, `exportOrders`, `recordCodPayment` | Fulfilment, tracking, cancellation and authorized evidence-based COD settlement |
| Inventory | `getInventory`, `adjustStock` | Stock, movement history and adjustment reasons |
| Customers | `listCustomers`, `getCustomer` | Protected administrative records |
| Discounts | `listCoupons`, `createCoupon`, `updateCoupon`, `archiveCoupon` | Protected coupon management |
| Storefront editor and settings | `getStorefrontSettings`, `updateStorefrontSettings`, `getSettings`, `updateSettings` | Protected editing and public projection through the catalogue |
| User management and audit | `listUsers`, `provisionUser`, `updateUser`, `listSecurityAuditLogs`, `listAuditLogs` | Owner-restricted user and security actions. Operational audit follows backend role permissions. |

Admin screens refresh their records after successful writes. The storefront refetches while visible every 30 seconds and on returning to a visible tab. The backend catalogue cache can keep a result for up to 15 seconds. Checkout performs a separate authoritative quote. On an ambiguous response, retry on the same checkout page so the identical input and key are resubmitted. If the page was closed and inventory or pricing has changed, confirm the order status with staff before starting a new submission.

## Unsupported or pending

- The backend exposes guest checkout but has no public order-history, customer account or self-service cancellation API.
- Product media uses public HTTPS URLs. The backend has no upload service.
- Online payment creation and automated capture remain unavailable. COD reconciliation is an admin action that requires settlement evidence.
- Meta Pixel, GA4 and Conversions API events are pending. The dashboard stores the two tracking identifiers. Client consent and an approved Purchase definition, including treatment of unpaid COD, are still needed.

## Integration test report

The public Apps Script health action returned HTTP 200 and `reachable: true` on 8 December 2026. That action confirms transport only. It does not read Google Sheets. The matching shared secret for this deployment was unavailable for signed reads. The public probe did not modify records.

The production build passed and a search of its JavaScript found none of the known storefront fixture markers. Lint completed with existing warnings. Twenty Apps Script and gateway tests, three staging gateway tests and seventeen Chrome browser checks passed. Node suites use a simulated workbook and mocked identity or upstream responses. The production browser checkout, retry and outage checks intercept gateway requests. These tests do not establish the live Google identity, database or hosting configuration.

## Production readiness checklist

- [x] Verify that the supplied Google deployment responds to public health.
- [ ] Configure the matching runtime secret, OAuth client, exact hosted origin and Apps Script runtime properties.
- [ ] Run a signed health check and signed catalogue reads. Check unauthorized admin requests and provisioned Google sessions for the applicable roles.
- [ ] Confirm isolation and obtain explicit approval before running live record mutations. Verify create, publish, reprice and archive for a synthetic product and category, and publish and disable a synthetic banner. Verify the Sheet and storefront reads after each change.
- [ ] On the approved isolated deployment, verify quote, duplicate submission, committed order, dashboard visibility, stock decrement and fulfilment status. Keep production order acceptance closed through this validation.
- [ ] Confirm the actual hosting account and plan before deploying. Approve the tracking consent configuration and Purchase definition before enabling tracking.

[API contract](./apps-script/APPS_SCRIPT_API_CONTRACT.md) · [Google Sheets schema](./apps-script/GOOGLE_SHEETS_SCHEMA.md) · [Live acceptance checklist](./LIVE_INTEGRATION_CHECKLIST.md)
