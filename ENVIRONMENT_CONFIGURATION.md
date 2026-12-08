# Phase 2A environment and hosting configuration

This is an approval-gated setup reference. The current repository has no merchant account, Pages project, configured GIS client or live Apps Script binding. Keep the production storefront and any existing merchant infrastructure outside this setup.

## Runtime and project layout

| Setting | Isolated staging value |
| --- | --- |
| Cloudflare project | Separate client-owned Pages test project and approved test hostname |
| Project root | Recovered repository root |
| Build and output | `npm ci` followed by `npm run build`. Build output `dist`. Use a Node version compatible with the lockfile. Node 26 was used locally. |
| Functions | Root `functions/api/admin.js` and `functions/api/commerce.js` produce same-origin `/api/admin` and `/api/commerce`. Vite copies `public/_routes.json` into `dist`. |
| Browser routes | Keep Pages SPA fallback and verify direct refresh of `/admin/products` and original storefront product URLs. |
| Deployment method after separate approval | Git-integrated Pages with a designated test source, or Wrangler-based direct upload run from the recovered repository root. Dashboard drag-and-drop cannot compile the Functions directory. |

Vite and its preview server serve UI assets locally. The API uses Pages request handlers, Workers Web Crypto and `context.env`; a static upload or another provider requires a compatible server adapter. Provider behavior was reviewed against the documentation. No Pages project was inspected or configured. [Pages Functions routing](https://developers.cloudflare.com/pages/functions/routing/) · [Direct Upload and Functions](https://developers.cloudflare.com/pages/get-started/direct-upload/) · [Pages configuration](https://developers.cloudflare.com/pages/functions/wrangler-configuration/)

## Values and ownership

| Location | Name | Expected value |
| --- | --- | --- |
| Pages build | `VITE_ENABLE_LIVE_ADMIN` | `true` on approved isolated staging build only |
| Pages build | `VITE_ENABLE_ADMIN_PREVIEW` | `false` for every hosted build |
| Pages Functions | `BHUVAMART_ENABLE_ADMIN` | `false` until GIS and the isolated Apps Script target are verified, then `true` in isolated staging |
| Pages Functions | `BHUVAMART_ENABLE_COMMERCE`, `BHUVAMART_ENABLE_ORDER_SUBMISSION` | Both `false` |
| Pages Functions | `BHUVAMART_APPS_SCRIPT_URL` | Isolated Google `https://script.google.com/macros/s/<deployment-id>/exec` |
| Pages Functions encrypted secret | `BHUVAMART_PROXY_SECRET` | Same independently generated secret as test Apps Script `API_SHARED_SECRET` |
| Pages Functions | `BHUVAMART_ADMIN_ORIGIN` | Exact isolated HTTPS origin with no trailing slash |
| Pages Functions | `BHUVAMART_GOOGLE_CLIENT_ID` | Google Identity Services Web OAuth client ID |
| Google Script Properties | Test IDs, first owner and switches | Follow [the client setup guide](CLIENT_GOOGLE_SETUP_GUIDE.md). Keep `ACCEPT_ORDERS`, `ALLOW_ORDER_ACCEPTANCE`, `ALLOW_COD_RECONCILIATION`, `ENABLE_EMAIL_NOTIFICATIONS` false. |

After approval, enter runtime values under **Workers & Pages → test project → Settings → Variables and Secrets**. Select **Encrypt** for the shared secret. Configure preview and production environment settings separately. A Pages project's environment called “production” can still be a test project. Verify which environment each hostname serves. Leave admin disabled on all unintended deploys and omit their credentials. Put only the two public flags in Vite build variables. Store workbook IDs and Google-side configuration privately. The client uses same-origin requests and does not need a Google access token or gateway secret. [Pages variables and secrets](https://developers.cloudflare.com/pages/functions/bindings/)

## Admin sign-in setup

Use the [admin authentication runbook](ADMIN_AUTHENTICATION.md) to configure Google Identity Services, migrate the isolated workbook, and initialize the first owner.

## Local verification only

```powershell
Set-Location -LiteralPath 'D:\WORK\bhuvamart-original'
npm.cmd run test:backend
$env:VITE_ENABLE_LIVE_ADMIN = 'true'
$env:VITE_ENABLE_ADMIN_PREVIEW = 'false'
npm.cmd run build
Get-Content -LiteralPath '.\dist\_routes.json'
Remove-Item Env:VITE_ENABLE_LIVE_ADMIN
Remove-Item Env:VITE_ENABLE_ADMIN_PREVIEW
```

Expect the two API routes in the manifest. No secret values are required for this build. Browser tests use a mocked API for the live UI, and Node tests exercise the gateway with a mock Google JWKS endpoint and mock Apps Script and workbook. Actual Google and Cloudflare checks begin only after the corresponding approval.
