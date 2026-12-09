# Current deployment: authentication disabled

As requested, dashboard access and Apps Script API operations are public. The frontend opens /admin without login, and both gateways send unsigned JSON. The Users sheet, AUTH_SCHEMA_VERSION, admin origin, Google client ID, and proxy signing secrets are no longer used for access control. Anyone with the deployment URL can modify store data.

Deploy the updated Server.gs and Config.gs into the existing Apps Script project, retaining the other files. Deploy a new version, configure both gateway deployment URL variables if the URL changes, then redeploy the frontend. Keep SPREADSHEET_ID, SCHEMA_VERSION, TAB_IDS and existing commerce settings. Keep ORDER_HASH_SECRET for checkout integrity; it is separate from login. Restart npm run dev locally.

Verification: node --test tests/open-access.test.mjs. The old authentication test suite documents the removed access-control behavior and is superseded for this deployment.

---

# Simple username and password login

The current gateway supports a Users sheet with exactly these headers in A1:B1:

| username | password |
| --- | --- |
| testadmin | BhuvaTest!2026#Login |

Back up the existing Users tab before replacing its contents. Keep the tab named Users. Remove old column validations and use plain text formatting for both columns, especially passwords with leading zeros. Each username must be unique (case insensitive). Passwords are case sensitive. Every listed account has full dashboard access. No email, role, active flag, or password hash is required. Passwords are visible to workbook editors; use unique passwords.

Deploy the updated Auth.gs, Server.gs and Setup.gs together with the other existing Apps Script files. After entering the two-column headers, run setupAdminLogin once to register Users, Sessions and AuditLogs without changing the two-column layout. Deploy a new Apps Script version, and redeploy the frontend with the updated gateway. Keep the existing signing secret and spreadsheet properties. These steps change authentication only; do not replace commerce tabs.

Deleting a row or changing its password invalidates existing sessions on the next request. The dashboard Users page directs users to edit the sheet and does not display passwords. Login attempts remain throttled, backend calls remain signed, and sessions use secure HTTP-only cookies.

The instructions below describe the older role-based sheet format, which remains supported for workbooks that retain its headers.

# BhuvaMart admin authentication

The Vercel admin dashboard uses usernames and passwords stored as salted hashes in `Users`. Use the [Vercel username and password setup](#vercel-username-and-password) below for the existing Vercel project. The earlier Pages gateway supports Google Identity Services for legacy deployments.

The proxy sends signed requests to Apps Script using the existing timestamp and replay checks. Each hosted session uses a random 256-bit token in a host-only `Secure`, `HttpOnly`, `SameSite=Strict` cookie with an eight-hour absolute lifetime. The proxy forwards only its SHA-256 digest over the signed transport. Apps Script checks the current account and role on every protected request. Logout revokes the current session. Changes to an account's role or active status revoke all its sessions. Every browser request must be an exact-origin JSON POST. Google login also requires the browser challenge cookie and consumes the challenge once after successful verification.

| Capability | OWNER | ADMIN | STAFF |
| --- | --- | --- | --- |
| Products, inventory, order fulfilment and existing COD workflow | Yes | Yes | Yes |
| Set prices, manage coupons and categories | Yes | Yes | Read category choices and existing prices |
| Storefront content, analytics, customer directory and order exports | Yes | Yes | — |
| Store settings, user provisioning, permissions and audit logs | Yes | — | — |

Staff can create and duplicate unpriced drafts. An owner or admin must price them before staff can publish them. Staff can assign product categories from the existing catalogue and view customer data needed for individual orders.

## Isolated staging setup

### 1. Configure Google Identity Services

1. In a client-controlled Google Cloud project, configure Google Auth Platform branding and its audience. Choose Internal if every administrator belongs to the same Workspace organization. For External testing, add the approved staging identities to the consent screen's test users, where required by Google.
2. Create an OAuth client of type **Web application**. Add the exact isolated HTTPS Pages origin under **Authorized JavaScript origins**, with no path or trailing slash. The GIS JavaScript callback posts to the same origin, so this flow needs no OAuth redirect URI or OAuth client secret.
3. For each hosted environment, configure its exact origin and client ID. Keep any optional Cloudflare Access policy compatible with the sign-in page and API. The application authenticates through GIS and has no dependency on Access assertion headers.
4. If the host applies a CSP, allow the Google GIS endpoints according to Google's integration guide. The staging Pages build includes a popup-compatible Cross-Origin-Opener-Policy for the admin HTML paths. Verify the headers on the actual deployed paths. [GIS setup and configuration](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) · [Cloudflare Pages headers](https://developers.cloudflare.com/pages/configuration/headers/)

### 2. Configure Apps Script and migrate

Confirm the staging workbook and Apps Script project IDs with the owner. Back up the workbook and keep it Restricted. Use a distinct shared secret for staging.

| Script property | Value |
| --- | --- |
| `SPREADSHEET_ID`, `TEST_SPREADSHEET_ID` | The same confirmed isolated workbook ID |
| `ENVIRONMENT` | `test` in staging |
| `API_SHARED_SECRET` | Strong, independently generated secret that matches the Pages runtime binding |
| `ACCEPT_ORDERS`, `ALLOW_ORDER_ACCEPTANCE`, `ALLOW_COD_RECONCILIATION`, `ENABLE_EMAIL_NOTIFICATIONS` | `false` in staging |
| `FIRST_OWNER_EMAIL` | Approved Google account email, used once by the bootstrap |
| `ENABLE_LOCAL_ADMIN`, `LOCAL_ADMIN_EMAIL` | Optional for explicit loopback staging. Set to `true` and the active staging operator's email. Leave unset on hosted-only staging and production. |
| `SCHEMA_VERSION`, `TAB_IDS`, `AUTH_SCHEMA_VERSION`, `ORDER_HASH_SECRET` | Managed by setup and migration |
| `AUTH_LOGIN_RATE`, `AUTH_PENDING_CHANGE` | Runtime-managed throttling and recovery state |

Enable Advanced Sheets v4 in Apps Script and the Sheets API in its linked Cloud project where required. For a workbook already on schema 2, run `migrateAdminAuthSchema` in the Apps Script editor. For a fresh isolated workbook, run `setupTestDatabase` first. The auth migration can be rerun. It creates missing auth sheets, extends compatible header prefixes, preserves trailing columns, and stops before modifying sheets with incompatible headers. It leaves commerce records and legacy `Admins` and `Audit_Logs` data in place. Existing `Admins` rows and `ADMIN_ALLOWED_EMAILS` properties do not grant access under the new router.

| Sheet | Columns |
| --- | --- |
| `Users` | `user_id email role active google_subject revision created_at updated_at username password_hash` |
| `Sessions` | `token_hash user_id created_at expires_at revoked_at login_nonce_hash mode` |
| `AuditLogs` | `event_id event outcome timestamp actor target details` |

With `Users` empty, run `initializeFirstOwner` from the Apps Script editor. It writes the first active owner and consumes `FIRST_OWNER_EMAIL`. Sign in as that owner, open **Users**, and provision each approved Google email explicitly. Provisioning can create an active or inactive account. Share the admin URL with the approved user through your normal channel. The dashboard does not send invitation email. Disabling or demoting the last active owner is blocked. Provision a second trusted owner and validate that they can sign in before demoting the first.

### 3. Publish a version to the confirmed staging target

From the repository root, create a local ignored `.clasp.json` with the verified staging `scriptId` and `"rootDir": "./apps-script"`. Back up or diff the remote script in a separate directory first. `clasp push` replaces remote source files. Verify the output of `show-file-status` contains the expected `.gs` files and manifest. Enable the Apps Script API for your clasp account. [clasp commands and deployment options](https://github.com/google/clasp) · [Apps Script deployments](https://developers.google.com/apps-script/concepts/deployments)

```powershell
npx @google/clasp@3 login
npx @google/clasp@3 show-file-status
npx @google/clasp@3 push
# Run the migration and bootstrap in the Apps Script editor.
npx @google/clasp@3 list-deployments
npx @google/clasp@3 create-deployment --deploymentId '<isolated-staging-deployment-id>' --description 'BhuvaMart admin authentication'
```

For a new deployment use **Deploy → New deployment → Web app**, execute as the script owner, and use an access setting that lets the signed server proxy reach the web app. Use the versioned `/exec` URL. The script rejects unsigned calls even when its web URL is reachable. Disable superseded admin deployments as part of staging cutover. For rollback, disable the hosted admin switch first so an earlier admin implementation is never inadvertently exposed.

| Pages setting | Value |
| --- | --- |
| Build `VITE_ENABLE_LIVE_ADMIN` | `true` for verified staging |
| Build `VITE_ENABLE_ADMIN_PREVIEW` | `false` |
| Runtime `BHUVAMART_ADMIN_ORIGIN` | Exact isolated HTTPS origin without a trailing slash |
| Runtime `BHUVAMART_GOOGLE_CLIENT_ID` | Google Web OAuth client ID |
| Runtime `BHUVAMART_APPS_SCRIPT_URL` | Isolated versioned Apps Script `/exec` URL |
| Encrypted runtime `BHUVAMART_PROXY_SECRET` | Matches staging `API_SHARED_SECRET`. Enter as an encrypted secret in Pages. |
| Runtime `BHUVAMART_ENABLE_ADMIN` | `true` after the isolated binding and app identity are verified |
| Runtime `BHUVAMART_ENABLE_COMMERCE`, `BHUVAMART_ENABLE_ORDER_SUBMISSION` | Keep `false` for auth acceptance |

From the repository root, use a dedicated Pages test project and configure the runtime values in its dashboard. Run these commands only with a confirmed isolated project and branch. [Wrangler Pages commands](https://developers.cloudflare.com/workers/wrangler/commands/pages/)

```powershell
npm ci
$env:VITE_ENABLE_LIVE_ADMIN = 'true'
$env:VITE_ENABLE_ADMIN_PREVIEW = 'false'
npm run build
npx wrangler pages deploy dist --project-name '<isolated-pages-project>' --branch '<isolated-staging-branch>'
```

Check that the staging host serves the expected SPA and `/api/admin` function. Use synthetic staging accounts to verify successful GIS login, anonymous and unapproved login, owner provisioning, staff access, same-origin cookies, cross-origin denial, logout, and revocation across two browsers. The optional [loopback smoke checks](LOCAL_STAGING_SETUP.md) use the local test key and verify Apps Script connectivity separately.

## Operations and limitations

- Application sessions remain valid until expiry, user change, or logout. Google sign-out, Google account suspension, and Workspace identity changes do not push revocations into BhuvaMart. Disable the BhuvaMart account for immediate revocation. An owner may need to provision a changed Google email separately because both email and subject are checked.
- Sheets, Apps Script quotas and the shared script lock limit traffic. Each login window admits six attempts per edge client IP and 40 in total per minute. Shared IPs and distributed traffic can temporarily throttle legitimate sign-ins. Use edge rate controls for public-host traffic and monitor quota and audit growth.
- Run `pruneExpiredAdminSessions` periodically from the editor or an owner-managed time trigger. Each run removes up to 500 sufficiently expired rows. Archive security logs before approaching the existing 20,000-row per-table read limit, and retain any pending recovery event until resolved. Workbook and script editors are privileged. Sheet audit rows are not tamper-evident against those editors.
- If a Sheets response is lost during an authentication write, admin requests fail closed. Run `reconcileAdminAuthChange` in the editor. It clears the pending marker if the atomic batch's audit event exists. If it returns `blocked: true`, confirm the Google execution has finished and the event did not commit before removing `AUTH_PENDING_CHANGE` in Script Properties. Keep the audit event until reconciliation finishes.
- The gateway secret authenticates the service, so compromise of that secret permits forged requests. Restrict secret and workbook access, redact any external tracing, and rotate the shared secret if exposed. The product uses its own audit records for login, logout, access denials, provisioning and role/status changes. Invalid login attempts omit submitted identities.
- The last-owner invariant applies to application operations. Project and workbook owners control direct edits and recovery. Use synthetic tests to validate the intended access controls before enabling hosted admin.

## Verification

The backend suite runs Apps Script in a VM with in-memory Sheets, Script Properties, and a simulated lock. The hosted gateway test uses real Web Crypto with a generated RSA key and mocked Google JWKS and Apps Script endpoints. Local gateway tests exercise simulated staging dependencies. Playwright mocks GIS and the admin API for the hosted browser flow. Live Google, Pages and workbook acceptance is pending for the confirmed isolated staging environment.

| Check | Result |
| --- | --- |
| `npm run test:backend` | 20 passed, covering verified and rejected credentials, unknown and disabled accounts, replay, expiry, concurrent sessions, logout, role escalation, last-owner protection, throttling, migration, and product, inventory and order operations. |
| `npm run test:staging` | 3 passed with simulated dependencies. Includes loopback key checks, expiry, signed session use and logout. |
| `npm run test:e2e` with Edge | 15 passed. Includes protected navigation, session restore and expiry, provisioning, production-build secret scan and storefront regressions. |
| `npm run build` | Passed. Vite reports a bundle-size warning. |
| `npm run lint` | Existing conditional React-hook errors in `src/pages/CheckoutPage.tsx`. |
## Vercel username and password

Update the existing Apps Script deployment with the current backend code. Run `migrateAdminAuthSchema` against its configured workbook to append `username` and `password_hash` to `Users`. If there are no users, set `FIRST_OWNER_EMAIL` and run `initializeFirstOwner` first. Update the existing web app deployment to the new version and keep its current URL.

For the first active owner, enter a unique lowercase username in column I of that owner's row. Use 3–64 letters, digits, periods, underscores or hyphens and start with a letter or digit. Run this in PowerShell 7 to create the initial password hash. The prompt conceals the password.

```powershell
$adminPassword = Read-Host 'New admin password (15–128 characters)' -AsSecureString
$adminPlaintext = ConvertFrom-SecureString $adminPassword -AsPlainText
try {
  if ($adminPlaintext.Length -lt 15 -or $adminPlaintext.Length -gt 128) { throw 'Use 15–128 characters.' }
  $adminSalt = [Security.Cryptography.RandomNumberGenerator]::GetBytes(16)
  $adminHash = [Security.Cryptography.Rfc2898DeriveBytes]::Pbkdf2(
    [Text.Encoding]::UTF8.GetBytes($adminPlaintext), $adminSalt, 600000,
    [Security.Cryptography.HashAlgorithmName]::SHA256, 32)
  'pbkdf2-sha256${0}${1}${2}' -f 600000, [Convert]::ToHexString($adminSalt).ToLowerInvariant(), [Convert]::ToHexString($adminHash).ToLowerInvariant()
} finally {
  Remove-Variable adminPassword, adminPlaintext -ErrorAction SilentlyContinue
}
```

Paste the resulting hash into column J of the same owner row. Keep the workbook restricted. Open the Vercel `/admin/login` and sign in with the username and original password. To set or change credentials for any admin afterward, use **Admin → Users → Set sign-in credentials**. Changing a password in the dashboard revokes that account's existing password sessions.

### Test a Users-sheet login on localhost

In the ignored `.env.admin.local` file, set `BHUVAMART_ADMIN_APPS_SCRIPT_URL` to the test deployment's `/exec` URL and `BHUVAMART_ADMIN_PROXY_SECRET` to the matching Apps Script `API_SHARED_SECRET`. Run `npm run dev:admin` and open **http://localhost:4180/login**. Sign in with the username and original password from your test account. The default Vite preview at port 5173 can still be used for demo data.
