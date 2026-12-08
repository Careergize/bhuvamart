# Phase 1 local backend

Run `npm run test:backend` from the repository root. This executes the canonical Apps Script implementation with a Node VM, in-memory Sheets and Properties fixtures, and mocked gateway requests. No Google credentials or account are required.

`apps-script/` contains the canonical source and manifest. The manifest uses Apps Script V8 and the Advanced Sheets v4 service. The repository intentionally has no clasp project binding or workbook identifier.

When isolated Google-side validation is explicitly approved, use a separate owner-managed test project and Restricted workbook. Configure these Script Properties there.

| Property | Isolated setup |
| --- | --- |
| `ENVIRONMENT` | `test` |
| `SPREADSHEET_ID`, `TEST_SPREADSHEET_ID` | Same isolated workbook ID |
| `FIRST_OWNER_EMAIL` | Approved staging owner email for one-time initialization |
| `API_SHARED_SECRET` | Independent secret of at least 32 characters, matching `BHUVAMART_PROXY_SECRET` |
| `ACCEPT_ORDERS`, `ALLOW_COD_RECONCILIATION`, `ENABLE_EMAIL_NOTIFICATIONS` | `false` |
| `SCHEMA_VERSION`, `TAB_IDS`, `ORDER_HASH_SECRET` | Managed by schema setup |

For authentication table migration and first-owner initialization, follow the [admin authentication runbook](../ADMIN_AUTHENTICATION.md).

See [API and transport](APPS_SCRIPT_API_CONTRACT.md), [worksheet schema](GOOGLE_SHEETS_SCHEMA.md) and [security and write recovery](BACKEND_SECURITY.md). The Phase 1 public gateway is closed by default. Even with public commerce enabled later, order submission also requires its separate gateway switch.
