# Local staging validation

## Live checks

The six staging configuration fields parsed successfully and the explicit local staging marker was set. No values were printed. I started or reused the loopback server for the checks. The private environment file returned HTTP 403. Live checks using the real Apps Script deployment verified public reachability, rejection of unsigned, malformed, expired and unauthorized requests, signed Sheets health, local sign-in and admin access. Admin reads passed for statistics, products, categories, inventory, orders, customers, discounts, storefront settings, store settings and audit logs. The signed health response confirms the deployed schema gate and that the backend can read its Settings row. This is not a full audit of every worksheet header.

**Live synthetic writes were blocked.** Automatic execution review rejected the write suite because the transcript did not establish that the configured deployment and workbook are isolated from production. An environment variable and matching configured IDs are insufficient to prove workbook isolation. No live product, category, stock or settings mutation was executed in this validation. Creating, editing, publishing, unpublishing, archiving and reading back a synthetic SKU from the Sheet therefore remain pending. The backend uses archive behavior for products and categories and preserves their records.

## Storefront scope

The localhost staging launcher uses an authenticated, read-only public catalogue projection for the existing storefront’s product lists, detail pages and category navigation. Refresh the storefront after an admin change. The preview uses staging-only browser storage keys and keeps checkout browser-local. Legacy visual sections and interactions remain in place. Generic staging sizes and the absence of supplier information or a review workflow reflect the limits of the returned contract. Normal storefront builds keep their original data and styling. Hosted Vercel and Cloudflare configuration were left untouched.

The real authenticated catalogue route returned HTTP 200 with **0 published products and 0 categories**. An unauthenticated request to the same route returned 401. Real record rendering and dashboard-to-storefront changes cannot be proven with an empty catalogue. The preview browser test used a simulated catalogue for category/search filtering, product detail, price refresh and browser-local checkout. It verified that its only backend request type was GET catalogue.

## Test results

- Live read-only smoke checks completed successfully. They include transport/authentication negatives and the signed admin and Sheets reads above.
- Both production build modes passed. The builds excluded local staging routes and credentials. All 16 original-storefront offline screenshots matched the recovered baseline byte-for-byte under the same capture conditions.
- Passed 14 backend cases, 3 local-gateway cases and 13 Playwright browser cases. These suites use local fixtures or mocked service responses. They cover validation failures, filtering and browser checkout without constituting live mutation evidence.
- Repository-wide lint still reports four pre-existing conditional-hook errors in `CheckoutPage.tsx`. The checkout implementation was kept intact. The staging browser scenario completed but development React emitted a recoverable concurrent-render warning during the scenario.

## URLs and manual acceptance

Start or restart the local runtime with `npm.cmd run dev:staging` from `D:\WORK\bhuvamart-original`.

- Storefront preview `http://127.0.0.1:4179/`. Sign in to the admin first.
- Admin dashboard `http://127.0.0.1:4179/admin`.
- In the client-owner browser, open the configured deployment’s Apps Script project. Verify `ENVIRONMENT=test`, read the two matching workbook properties privately, and open the exact workbook to confirm that it is the separate Restricted staging sheet. Confirm the sales/COD/email control values in the local setup guide. Report only the confirmation, without sending IDs or secrets.
- Once the target is independently verified and staging writes are approved, create a uniquely marked Draft, adjust price and inventory, publish it and refresh the preview. Verify price, category and availability, search/filter behavior, then unpublish and verify it disappears. Compare the Sheet row and audit event. Archive the synthetic product and category when finished.
- Save and reload a non-sales staging setting, such as the delivery text. Verify the value in Settings and the write event in Audit logs. Keep COD and order acceptance disabled. The original storefront’s promotional layout and static banners do not consume dashboard storefront-content settings in this preview.
- Verify cart and checkout using only synthetic data. Checkout remains browser-local. Confirm no Sheet order appears.

## Deployment readiness

Ready for local read-only preview and validation. Staging write acceptance, live catalogue change propagation, and production hosting/Access acceptance remain open. Payments, real order submission, email and production deployment are outside this validation. See [Windows setup](LOCAL_STAGING_SETUP.md).
