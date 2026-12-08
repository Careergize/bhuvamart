# BhuvaMart Phase 1 implementation

The recovered storefront remains on its original components, assets, router, cart provider, checkout and browser-local order flows. Phase 1 adds a separate, lazy admin route and local backend validation. Managed catalogue reads and real checkout are outside this phase.

## Recovery checkpoint

The authoritative workspace is `D:\WORK\bhuvamart-original`. The recovered commit is `bd8f8c81d066cb209981a77d3f90d2a76c44e4c6` on `restore-original`. The sole pre-existing change was `package-lock.json`. Its resolved dependency updates were retained and the Playwright entries were merged into that lock.

The worktree's common Git directory is in `D:\WORK\bhuvamart\.git`. Creating a new branch there failed and would have written into the donor's directory. The branch stayed `restore-original` and implementation changes are in the working tree. The recovery checkpoint is a verified Git bundle of the recovered branch plus the original lockfile patch. Restore into a separate directory using `git clone <bundle> <recovery-directory>`, then use `git apply <patch>` from that directory to replay the lockfile changes. The bundle adds no working-tree credentials.

- [Verified Git bundle](C:/Users/HP/.codex/visualizations/2026/12/07/01a250fd-3711-7843-b126-0701f5ff7b27/recovered-storefront.bundle)
- [Pre-existing lockfile patch](C:/Users/HP/.codex/visualizations/2026/12/07/01a250fd-3711-7843-b126-0701f5ff7b27/recovered-package-lock.patch)

## Files and dependencies

| Status | Files |
| --- | --- |
| Modified | `.gitignore`, `package.json`, `package-lock.json`, `src/App.tsx` |
| Created | `.env.example`, `public/_routes.json`, `playwright.config.ts`, `tests/e2e/admin.spec.ts`, `tests/e2e/storefront.spec.ts`, `tests/e2e/origins.ts`, this report |
| Created, admin | `src/admin/AdminApp.tsx`, `Catalogue.tsx`, `Dashboard.tsx`, `Operations.tsx`, `Records.tsx`, `StorefrontEditor.tsx`, `admin.css`, `category-service.ts`, `demo-services.ts`, `fixtures.ts`, `live-services.ts`, `model.ts`, `services.ts`, `ui-state.ts`, `ui.tsx` |
| Created, API | `src/commerce/api.ts`, `src/commerce/storefront-content.ts`, `functions/api/admin.js`, `functions/api/commerce.js` |
| Created, Apps Script | `apps-script/Admin.gs`, `Commerce.gs`, `Config.gs`, `Database.gs`, `Discounts.gs`, `Notifications.gs`, `Payments.gs`, `Server.gs`, `Setup.gs`, `Storefront.gs`, `Tests.gs`, `appsscript.json`, `tests/backend.test.mjs` |
| Created, backend docs | `apps-script/APPS_SCRIPT_API_CONTRACT.md`, `BACKEND_SECURITY.md`, `GOOGLE_SHEETS_SCHEMA.md`, `LOCAL_SETUP.md` |

Added development dependency `@playwright/test@1.65.2` and its locked `playwright` and `playwright-core` dependencies. Registry DNS was unavailable in the execution environment. Local validation used the identical installed donor packages in the target's ignored `node_modules` and system Chrome. The repository records the package versions and integrity metadata for normal `npm ci` on a networked machine. No frontend runtime dependency was added.

## Architecture and security

- The outer app selects the lazy admin tree only for `/admin` and its descendants. The existing storefront keeps its original router and provider. The dashboard has its own router and class-scoped stylesheet that loads with the dashboard.
- Admin routes include login, overview, orders and order detail, products and product create/edit, categories, inventory, customers and customer detail, discounts, storefront settings, analytics and store settings. Direct navigation is supported by the SPA fallback.
- Development fixtures require the Vite dev server and explicit preview flag. Live admin uses the same-origin API and checks `adminSession` before showing administrative screens. Production defaults disable the route even when the preview flag is present.
- Admin gateway authorization uses Access JWT verification and an email allowlist. It sends signed requests to Apps Script, which applies its own allowlist, optional disabled administrator record and nonce checks. The selected implementation uses write receipts, locking and atomic Sheets batches for protected operations.
- Gateway admin and public commerce are independently disabled by default. Public order submission requires its own gateway switch in addition to backend acceptance. Keep COD reconciliation and email notification Script Properties disabled. The migration contains no live bindings, private workbook IDs, or clasp configuration. Treat Sheets records and order CSV exports as private customer data.

## Before-and-after visuals

Chrome produced 16 matching PNG pairs, byte-for-byte. Viewports were 1440 × 1000 and 390 × 844. Routes were home, product, cart, checkout, orders, wishlist, profile and order success. The comparison used a fixed browser clock, fresh browser storage, reduced motion and local build assets, with external fonts and images blocked in both runs. The checkout and order-success snapshots cover their fresh-state screens. The capture verifies static parity under those conditions. Live external assets and motion timing were outside that screenshot test.

[All before-and-after screenshots and capture script](C:/Users/HP/.codex/visualizations/2026/12/07/01a250fd-3711-7843-b126-0701f5ff7b27/storefront-comparison.zip)

## Build and test results

- Original and integrated production builds passed. Vite reports the pre-existing storefront chunk-size advisory. Standalone TypeScript and lint checks over the migration code passed.
- Repository-wide lint reports four pre-existing conditional-hook errors in `CheckoutPage.tsx`, plus existing storefront and scratch warnings. The checkout file is unchanged.
- The canonical Node Apps Script harness passed **13 tests**. Coverage includes schema setup and record preservation, admin product/category/content operations, stock and concurrency, JWT and signed transport, replay and authorization checks, fail-closed gateway defaults, order-write recovery, coupon handling and COD test fixtures. Fixtures simulate Google services and use no live workbook or provider.
- Chrome passed **11 Playwright cases**. Coverage included the fixture dashboard, product publication, categories, inventory, orders and CSV export, customer detail, discounts, analytics, settings and mobile admin navigation. Production builds verified the disabled route and fixture exclusion, and exercised live admin session handling with a mocked API. The original storefront added a product to its cart, retained it across navigation, displayed all four payment choices and completed checkout with a browser-local order and zero API requests.
- The standard Playwright launcher completed assertions but stalled while stopping its child servers in the restricted Windows environment. A repeat run with directly managed Vite servers passed all 11 cases in 31.4 seconds and exited successfully.

## Local commands

Run these from the recovered workspace in PowerShell. Validation used Node 26.13.1 and npm 11.20.0. A normal clean install requires npm registry access.

```powershell
cd D:\WORK\bhuvamart-original
npm ci
npm run dev -- --host 127.0.0.1 --port 5173
```

Open `http://127.0.0.1:5173/` for the original storefront. Stop that server before restarting on the same port with admin fixtures enabled.

```powershell
cd D:\WORK\bhuvamart-original
$env:VITE_ENABLE_ADMIN_PREVIEW = "true"
$env:VITE_ENABLE_LIVE_ADMIN = "false"
npm run dev -- --host 127.0.0.1 --port 5173
```

Open `http://127.0.0.1:5173/admin` and select **Enter admin demo**. The fixture state resets with a full reload. No backend variables are required for either local mode.

```powershell
npm run test:backend
npx playwright install chromium
npm run test:e2e
npm run build
npm run lint
```

With system Chrome already available, set `$env:PLAYWRIGHT_CHANNEL = "chrome"` and skip the Chromium installation. Tests use ports 4316–4318 by default. Set `$env:BHUVAMART_E2E_PORT_OFFSET = "30"` if those ports are occupied.

## Environment and hosting

| Boundary | Variables |
| --- | --- |
| Browser build | `VITE_ENABLE_ADMIN_PREVIEW` for dev fixtures and `VITE_ENABLE_LIVE_ADMIN` for the Access-backed UI. Both default off. |
| Cloudflare runtime | `BHUVAMART_ENABLE_ADMIN`, `BHUVAMART_ENABLE_COMMERCE`, `BHUVAMART_ENABLE_ORDER_SUBMISSION` default off. A live admin requires `BHUVAMART_APPS_SCRIPT_URL`, `BHUVAMART_PROXY_SECRET`, `BHUVAMART_ACCESS_ISSUER`, `BHUVAMART_ACCESS_AUDIENCE`, `BHUVAMART_ADMIN_EMAILS`. |
| Apps Script | `SPREADSHEET_ID`, `ENVIRONMENT`, `ADMIN_ALLOWED_EMAILS`, `API_SHARED_SECRET`, and matching `TEST_SPREADSHEET_ID` in test. Setup owns `SCHEMA_VERSION`, `TAB_IDS`, `ORDER_HASH_SECRET`. Keep `ACCEPT_ORDERS`, `ALLOW_COD_RECONCILIATION`, `ENABLE_EMAIL_NOTIFICATIONS` false. |

The Vite build can serve the original storefront on static hosting with SPA fallback. Vite preview serves UI assets only. The live admin requires a compatible same-origin runtime and identity provider. The API handlers target Cloudflare Pages Functions with Cloudflare Access. The Pages route manifest includes the two API paths. The Access policy must separately cover `/admin`, its descendants and `/api/admin` on intended hostnames. Vercel or other hosting would need an equivalent gateway and identity integration. These hosting conclusions come from source inspection. Real Pages routing, Access, Apps Script redirects, Advanced Sheets authorization and the merchant workbook remain unverified.

## Remaining blockers and proposed Phase 2

1. Obtain approval for isolated Cloudflare and Google testing. Verify the Access policy, separate workbook schema, workbook sharing, gateway health, request budgets and signed live-admin mutations before using merchant infrastructure.
2. Prepare a legacy product ID and size-to-SKU mapping, preserve saved carts and product URLs, handle INR rupees versus paise, and reconcile approved images, category order and banner content. Use the original customer-facing components for all data bindings.
3. Connect staging catalogue reads behind a separate flag. Keep public order submission closed. Verify old browser data, published records, browsing, navigation and visual parity with network-backed fonts and approved images before considering rollout.
4. Treat live checkout as a later decision. Resolve the existing COD, UPI, card and net banking choices and customer order access before any payment or order cutover.

Phase 2 requires explicit approval. No Google Sheets changes, clasp commands, Git push or hosting deployment were performed.
