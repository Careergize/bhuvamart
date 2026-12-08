# BhuvaMart frontend and Apps Script integration

Vercel hosts the React storefront and administration dashboard. The browser calls same-origin `/api/commerce` and `/api/admin`. Vercel functions sign requests to the existing Apps Script web app, which uses the existing Google Sheets database. The Cloudflare Pages entry points and configuration remain available as an inactive alternative.

## Deployment configuration

Open the existing BhuvaMart project in the Careergize team. In **Settings → Git**, check that it is connected to `Careergize/bhuvamart` and identify its Production Branch. In **Settings → Build and Deployment**, use the repository root, the Vite preset, build command `npm run build`, output directory `dist`, and Node.js 24.x. The root `vercel.json` defines the build and SPA fallback and excludes `/api` from that fallback. Both functions are in the root `api/` directory.

In **Settings → Environment Variables**, add the values below to the deployment's actual environment. Confirm that environment in **Deployments**, since a Git branch alias can point to a Production deployment. Use branch-scoped Preview values when testing on a separate preview branch.

Use the supplied [Apps Script web app](https://script.google.com/macros/s/AKfycbyol4wbrGJlLzic1FOzrXHz7XuiP9nSh5rvTqzoLlBPsNZLon56jjBZw3-pGh35kI4v/exec) as the runtime value of `BHUVAMART_APPS_SCRIPT_URL`. This deployment is different from the address in the existing loopback staging configuration.

| Location | Setting | Required value |
| --- | --- | --- |
| Server runtime | `BHUVAMART_APPS_SCRIPT_URL` | The supplied `/exec` URL |
| Server runtime, Secret | `BHUVAMART_PROXY_SECRET` | Exact existing Apps Script `API_SHARED_SECRET` for that deployment, at least 32 characters |
| Server runtime | `BHUVAMART_ADMIN_ORIGIN` | `https://bhuvamart-git-main-careergize.vercel.app` for the supplied alias, or the exact HTTPS origin used for that deployment's admin sign-in, with no path or trailing slash |
| Server runtime | `BHUVAMART_GOOGLE_CLIENT_ID` | Existing Google Web OAuth client ID ending in `.apps.googleusercontent.com` |
| Build | `VITE_ENABLE_LIVE_ADMIN` | `true` to include the hosted dashboard |
| Server runtime | `BHUVAMART_ENABLE_ADMIN`, `BHUVAMART_ENABLE_COMMERCE` | `true` for each |
| Server runtime | `BHUVAMART_ENABLE_ORDER_SUBMISSION` | `false` throughout verification |

Set the signing secret only as `BHUVAMART_PROXY_SECRET` in Vercel. The functions use it to sign server-to-server requests. The browser receives the public OAuth client ID through the login challenge. The popup callback requires no OAuth client secret or redirect URI for this application. In Google Cloud **Google Auth Platform → Clients → existing Web application → Authorized JavaScript origins**, add the exact origin used for admin sign-in. The gateway accepts one admin origin per deployment environment, and Apps Script must recognize the signed-in Google account as an active provisioned `OWNER`, `ADMIN` or `STAFF`. [Authentication setup](./ADMIN_AUTHENTICATION.md) · [Google Identity setup](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid)

The Vercel admin function validates the Google credential's audience with `BHUVAMART_GOOGLE_CLIENT_ID` and sends a signed identity payload to Apps Script. The OAuth client ID has no corresponding Apps Script property. The existing deployment can be reused if it already supports signed catalogue and admin operations, points to the initialized workbook, and has an active administrator.

Commit the root Vercel config, both `api/` entry points, the shared gateway changes under `functions/api/`, and this guide. Push a verification branch to the connected repository for a Preview deployment or merge into the project's Production Branch after verification. For an env-only change, open **Deployments → target deployment → ⋯ → Redeploy**, select the intended environment if prompted, and confirm. Select a deployment from the updated commit so redeploying picks up both the application changes and current environment values.

### Read-only verification

1. Open the stable alias while signed into Vercel if Deployment Protection is enabled. Reload storefront and admin deep links directly. The app and its JS/CSS should load. Unauthenticated admin routes should show the sign-in page.
2. Open `/api/commerce?action=health` on that origin. Expect HTTP 200 and `data.healthy: true`. This is a signed check of the workbook Settings tab. The direct Apps Script GET health probe only shows transport reachability.
3. Open `/api/commerce?action=catalogue`. Expect published products, categories, storefront content and settings, with `data.orderSubmissionEnabled: false`. Compare visible products, category navigation, banners and business information on the storefront with the returned data.
4. In a signed-out admin session, check that a same-origin JSON POST to `/api/admin` with `{"action":"adminSession","input":{}}` returns JSON HTTP 401. The login challenge should return HTTP 200 and a public client ID. Sign in using an existing authorized Google account and confirm read access to dashboard metrics and catalogue/settings screens permitted for that role. Sign-in itself creates authentication session and audit entries.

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
