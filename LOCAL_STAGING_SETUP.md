# Local staging admin on Windows

This runtime is for the isolated Google Apps Script web app already created for staging. The Vercel storefront and the hosted Cloudflare gateway are outside this setup. Use Node 22.19+ or the Node 26 version used for local validation.

## 1. Verify the isolated target in Google

Open the intended web app deployment in the client-owned Apps Script project and verify that its `/exec` URL belongs to that project. Verify that the project is bound to the Restricted staging sheet or that its configured workbook ID points to that sheet. In the staging project's **Project Settings → Script Properties** verify:

- `ENVIRONMENT=test`, with `SPREADSHEET_ID` equal to `TEST_SPREADSHEET_ID` and matching the client-owned staging sheet.
- `ACCEPT_ORDERS=false`, `ALLOW_ORDER_ACCEPTANCE=false`, `ALLOW_COD_RECONCILIATION=false`, and `ENABLE_EMAIL_NOTIFICATIONS=false`. Check that checkout is closed and COD disabled in the workbook Settings row. Confirm there is no email trigger.
- `SCHEMA_VERSION=2` and `TAB_IDS` is set. Use the storefront name from the Settings data row, not the spreadsheet document title. Run the [admin authentication migration](ADMIN_AUTHENTICATION.md) and initialize an active staging owner. Set `ENABLE_LOCAL_ADMIN=true` and `LOCAL_ADMIN_EMAIL` to the normalized owner email in the isolated Apps Script project.

Repeat those checks when the deployment or properties change. The existing remote API does not expose the Script Properties or trigger list to a browser. The local gateway requires this owner attestation and also verifies the expected store name, closed checkout, COD disabled, authorized operator and signed Sheets health on sign-in.

## 2. Supply the private local configuration

From PowerShell in the recovered workspace, verify that the file is ignored, then open it in a local editor. Do not put secrets into the terminal command, a chat, a screenshot or source control.

```powershell
Set-Location -LiteralPath 'D:\WORK\bhuvamart-original'
git check-ignore -- .env.staging.local
notepad.exe .env.staging.local
```

Save the following names with your verified staging values. The marker must be `true` only after the owner verifies staging in step 1. The HMAC value must match the deployed script's `API_SHARED_SECRET` and stay in this ignored server-side file.

```dotenv
BHUVAMART_STAGING_CONFIRMED=true
BHUVAMART_APPS_SCRIPT_URL=
BHUVAMART_PROXY_SECRET=
BHUVAMART_STAGING_ADMIN_EMAIL=
BHUVAMART_STAGING_STORE_NAME=
BHUVAMART_LOCAL_ADMIN_KEY=
```

Generate an independent local key in PowerShell and paste it into `BHUVAMART_LOCAL_ADMIN_KEY`. You will also enter this key in the local sign-in form. The form never asks for the remote HMAC secret.

```powershell
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))" | Set-Clipboard
```

Keep this clipboard value only as long as needed. Clear it with `Set-Clipboard -Value ''`. Avoid sharing the ignored file. Anyone with filesystem access to it can read the values.

## 3. Start the frontend and gateway together

```powershell
npm.cmd run dev:staging
```

Open **http://127.0.0.1:4179/admin** and enter the local key. Use the exact loopback address and port. This command runs one Vite dev process with a programmatically attached loopback-only gateway. It will refuse to start without validated local configuration. It issues an opaque, HttpOnly, SameSite=Strict cookie with a one-hour server-side expiry. A new login replaces the previous session. Stop the process with Ctrl+C when finished.

There are no Vite-exposed credential values. The launch command forces live admin and turns development fixtures off. Hosted builds use Google Identity Services for administrator sign-in. Keep this listener on loopback. Do not port-forward or tunnel it.

If sign-in rejects the key, confirm the 64 lowercase hex characters match and wait a second before retrying. A staging verification error means the gateway could not verify the configured operator, closed sales settings, expected store name, or signed Sheets connectivity. Check the target, local-only Script Properties, and active owner record privately. Do not disable the checks to continue.

## 4. Verify the actual staging backend

Keep the local server running. Open a second PowerShell in the same directory.

```powershell
npm.cmd run smoke:staging
```

This checks raw Google reachability, rejection of unsigned, expired, malformed and unauthorized requests, authenticated local access, signed Sheets health, and reads for every supported admin module. It closes its local session when finished. A fresh browser login is needed after this check. If the check stops on `listAuditLogs`, confirm that the approved staging web app version contains that action. The dashboard shows the failure if the deployed version lacks it. Select **Store operations** to inspect business actions on the Audit logs page.

Once read-only checks pass, run the opt-in synthetic write suite against the verified staging sheet:

```powershell
npm.cmd run smoke:staging -- --write
```

It creates a uniquely named synthetic category and product, retries the same create request, checks duplicate-SKU rejection, edits pricing, publishes, adjusts stock, reads the stored values, unpublishes, checks a rejected stock underflow and verifies one committed audit event for the retry UUID. It archives both synthetic records on success and prints the SKU for spreadsheet verification. If it stops after a SKU is assigned, inspect that SKU and the audit/receipt rows before rerunning. The test does not delete records or create orders.

For browser acceptance, sign in again, open **Products**, find the reported SKU, and verify Archived status, price ₹425 and stock 5. Refresh the browser and verify the same data. Compare the row in the client-owned staging sheet and select **Store operations** under **Audit logs** for the product actions. To exercise the admin UI's write controls as well, create a separate Draft with a new synthetic SKU, edit it, change publication from Draft to Active and back to Draft, adjust stock, and compare the updated row and audit events. Archive it when finished.

## Scope and future hosting

Live mode uses the existing API for statistics, products, categories, inventory, order/customer reads, discounts, storefront content, settings and audit logs. Orders and customers remain empty unless the isolated workbook has synthetic history. The local gateway allows one authenticated storefront read, `GET /api/commerce?action=catalogue`. It blocks public order submission, fulfilment mutations, COD reconciliation, and settings changes that would open sales or change the attested store name. Sign in to the admin, then use **View storefront** and refresh after any catalogue change. The original layout remains in use. Browse, search and filters use the staged catalogue while checkout remains browser-local. Normal development and deployed storefront builds still use their original catalogue. Dashboard fixture mode remains explicitly separate.

The loopback launcher uses the same signed Apps Script transport and workbook session validation as the hosted gateway. It keeps the local-key workflow confined to explicit test configuration. Follow the [admin authentication runbook](ADMIN_AUTHENTICATION.md) for hosted deployment.

## Repository audit and verification status

The original storefront still uses its recovered static catalogue, browser-local cart, checkout and order flows. The administrative fixtures in `src/admin/demo-services.ts`, `fixtures.ts`, `category-service.ts` and `StorefrontEditor.tsx` are used by explicit demo mode only. The local launcher sets the live client and disables that mode. The audit screen uses the protected `listAuditLogs` operation. There is no local audit fixture. Customer-account editing and payment processing are outside the supported admin scope. Order and customer screens read staging records, and fulfilment and COD writes are deliberately disabled in this runtime.

| Check | Evidence |
| --- | --- |
| Production build and local authentication exclusion | Tested admin-disabled and live-admin production builds. The hosted output did not contain the local sign-in client, even when the local flag was present in the build environment. |
| Local HTTP and browser behavior | Exercised configuration-file access denial, loopback sign-in, refresh, audit display and logout with simulated Apps Script. |
| Code regression checks | Ran the existing 14 backend and 12 browser cases and three local gateway tests using simulated service dependencies. These checks provide no evidence of a live spreadsheet write. |
| Actual staging connectivity and mutations | Pending the private staging configuration. The public health result is operator-reported. Signed health, qualified administrator access, test/notification verification, real request rejection, persisted writes and browser-to-Sheets acceptance remain unverified. |

## Local storefront using Apps Script

Run `npm run dev` and open http://localhost:5173. The local server now provides both `/api/commerce` and `/api/admin`, and the storefront reads live products/categories instead of mock data. `npm run dev:admin` provides the same integration at port 4180. `npm run dev:demo` retains the static fixture preview.

Set `BHUVAMART_ADMIN_PROXY_SECRET` in the ignored `.env.admin.local` file to the current Apps Script `API_SHARED_SECRET`. The deployment URL is prefilled in that file. The commerce gateway uses the same deployment/secret unless `BHUVAMART_APPS_SCRIPT_URL` and `BHUVAMART_PROXY_SECRET` explicitly override them. Credentials stay server-side. Restart the server after changing frontend flags. Checkout submission remains disabled locally.
