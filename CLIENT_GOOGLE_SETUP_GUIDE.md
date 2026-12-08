# Client setup for the isolated Google workbook

**Approval stops here.** The next external step is for the client owner to sign in and create a new test spreadsheet. The steps below are an operator runbook for the approved isolated setup. Use a separate browser profile for the client account and keep the test workbook Restricted. Do not reuse a merchant production spreadsheet, script ID or deployment.

## 1. Create the test workbook and script

1. In the client owner's Google Drive, select **New → Google Sheets → Blank spreadsheet**. Name it **BhuvaMart Isolated Admin Test**. Under **Share**, confirm **General access → Restricted**. Keep real customer records out of this workbook.
2. Record the spreadsheet ID privately from the segment between `/d/` and `/edit` in the Sheets URL.
3. In that same workbook select **Extensions → Apps Script** and name the new project **BhuvaMart Isolated Admin Test**. This creates a bound project. Binding makes it easy for the owner to reopen the matching test project. The gateway runtime opens the workbook by explicit ID because the active-container methods are unavailable in web app execution. A standalone project would also work with that ID. [Bound scripts](https://developers.google.com/apps-script/guides/bound)
4. Open **Project Settings**, copy the **Script ID** privately and distinguish it from the workbook ID and the eventual deployment ID. Enable **Show "appsscript.json" manifest file in editor**.

## 2. Authenticate clasp and bind the local directory

After approval, enable Apps Script API access in [the client's Apps Script user settings](https://script.google.com/home/usersettings). In PowerShell on the client's machine, use the current clasp 3 CLI. Login opens Google OAuth in the browser. Check the selected Google account during consent and confirm the project that opens belongs to the test workbook. The authorization-status command reports OAuth status, which by itself does not prove which workbook was selected. [clasp command reference](https://github.com/google/clasp)

```powershell
Set-Location -LiteralPath 'D:\WORK\bhuvamart-original\apps-script'
npm.cmd install --global '@google/clasp@3'
clasp.cmd --version
clasp.cmd login
clasp.cmd show-authorized-user

$binding = Join-Path (Get-Location).Path '.clasp.json'
if (Test-Path -LiteralPath $binding) { throw 'Existing binding found. Verify it before proceeding.' }
$scriptId = (Read-Host 'Script ID from the NEW isolated bound project').Trim()
if ($scriptId -notmatch '^[A-Za-z0-9_-]+$') { throw 'Unexpected Script ID format.' }
$json = @{ scriptId = $scriptId; rootDir = '.' } | ConvertTo-Json
[IO.File]::WriteAllText($binding, $json, [Text.UTF8Encoding]::new($false))
git check-ignore -- .clasp.json
clasp.cmd --project $binding show-file-status
clasp.cmd --project $binding open-script
```

Expected file status is the 11 canonical `.gs` files and `appsscript.json`. Verify the opened project title and bound spreadsheet. The tracked `.claspignore` excludes Markdown and tests. Keep `.clasp.json` and clasp OAuth credentials private. These commands do not upload source.

## 3. Install the canonical source in the new test project

After Google-side edits are approved, use the Apps Script editor in the new test project. Create the files **Admin, Commerce, Config, Database, Discounts, Notifications, Payments, Server, Setup, Storefront, Tests** and paste the corresponding local `.gs` content into each. The unused Google-generated `myFunction` in the new project can be left empty. Replace the new project's manifest with the local manifest. Save. The current restriction prohibits clasp push and clasp deployment commands. This runbook uses the editor after approval.

The manifest declares V8, Asia/Kolkata, and **Google Sheets API v4** under identifier `Sheets`. Confirm it appears in **Services**. If it does not, select **Services → + → Google Sheets API → Add** with v4 and identifier `Sheets`. For a default Apps Script Cloud project Google enables the API when the service is added. For a standard Cloud project, enable **Google Sheets API** in that exact associated Cloud project under **APIs & Services → Library**. [Advanced services](https://developers.google.com/apps-script/guides/services/advanced)

## 4. Set Script Properties and initialize

Generate one independent 256-bit test secret on the owner's Windows machine. The command copies the hex value to the clipboard without printing it. Paste it into the private Apps Script property and the encrypted Cloudflare binding at the later hosting gate, using the owner's password manager to transfer it if needed. Clear the clipboard after use.

```powershell
$secretBytes = New-Object byte[] 32
$secureRng = [Security.Cryptography.RandomNumberGenerator]::Create()
try {
    $secureRng.GetBytes($secretBytes)
    $testSecret = [BitConverter]::ToString($secretBytes).Replace('-','').ToLowerInvariant()
    Set-Clipboard -Value $testSecret
} finally {
    $secureRng.Dispose()
    [Array]::Clear($secretBytes, 0, $secretBytes.Length)
}
# After pasting into the approved secret stores
Set-Clipboard -Value ''
Remove-Variable testSecret
```

Under **Project Settings → Script Properties**, enter these values. Replace example values with that owner's approved test values.

| Key | Test value |
| --- | --- |
| `SPREADSHEET_ID`, `TEST_SPREADSHEET_ID` | The same ID of the new Restricted workbook |
| `ENVIRONMENT` | `test` |
| `FIRST_OWNER_EMAIL` | Approved staging owner email for one-time initialization. See the [admin authentication runbook](ADMIN_AUTHENTICATION.md). |
| `API_SHARED_SECRET` | The generated 64-character hex secret |
| `STORE_NAME` | `BhuvaMart Isolated Admin Test` |
| `ACCEPT_ORDERS`, `ALLOW_ORDER_ACCEPTANCE`, `ALLOW_COD_RECONCILIATION`, `ENABLE_EMAIL_NOTIFICATIONS` | `false` for each |

Leave `SCHEMA_VERSION`, `TAB_IDS`, `STORE_TIMEZONE`, and `ORDER_HASH_SECRET` for setup. Leave the notification override unset and skip `setupTriggers()`. The manifest declares Sheets read/write, sending mail, trigger management and email identity. Running editor functions can prompt for these project scopes even though notification execution remains disabled. Confirm the consent is for the newly created client-owned project. Resolve any Google Workspace restrictions with the owner before continuing.

1. Select **setupTestDatabase** in the editor and click **Run**. Its guard checks that the project has `ENVIRONMENT=test` and matching workbook IDs. Confirm the new workbook now has the 15 managed tabs listed below, one Settings data row, store status closed and COD disabled. A blank starter tab may remain.
2. Run **validateConfiguration**. For an explicit output in the execution log, temporarily add `function verifyTestConfig() { console.log(JSON.stringify(validateConfiguration())); }` to the new test project's editor, run it, and remove that temporary helper before deployment. Expect `{"valid":true,"missing":[],"invalid":[]}`. Never log raw Script Properties.
3. Run **seedTestCatalogue** twice. Expect exactly one Draft product with SKU `ISOLATED-TEST-TRAY`, price ₹400 and stock 3, plus its committed write receipt, inventory and audit records. This ships a catalogue fixture only. Orders and customers should be empty.
4. Run **runBackendSmokeTests** after seeding. It runs the guarded setup twice, checks data equality across all managed tables, verifies headers and stable tab IDs, and checks timezone. To print the return value, use the same temporary wrapper pattern with `console.log(JSON.stringify(runBackendSmokeTests()))`. Expect `passed: true`, schema `"2"`, and `worksheets: 15` with matching names. Remove the temporary helper. [Exact header reference](apps-script/GOOGLE_SHEETS_SCHEMA.md)

The 15 managed tabs are `Products`, `Orders`, `Order_Items`, `Inventory_Logs`, `Settings`, `Audit_Logs`, `Categories`, `Customers`, `Discounts`, `Payments`, `Admins`, `System_Logs`, `Order_Timeline`, `Write_Receipts`, and `Notification_Queue`.

## 5. Create and check the approved test web app

After separate approval for the test deployment, use **Deploy → New deployment → Web app** in the new project only. Use a description such as `Isolated admin test v1`, **Execute as → Me** under the client owner, and the **Anyone** option that permits requests without Google sign-in. The gateway authenticates to Apps Script with HMAC and cannot follow a Google account sign-in flow. If anonymous access is disallowed by the client's policy, stop and treat that as an architecture blocker. Copy the versioned `/exec` URL privately. The editor-only `/dev` URL is unsuitable. [Google web app deployment](https://developers.google.com/apps-script/guides/web) · [Web app access levels](https://developers.google.com/apps-script/manifest/web-app-api-executable)

```powershell
$testExec = (Read-Host 'Approved isolated Apps Script /exec URL').Trim()
if ($testExec -notmatch '^https://script\.google\.com/macros/s/[A-Za-z0-9_-]+/exec$') { throw 'Expected a versioned Apps Script URL.' }
curl.exe --fail --silent --show-error --location "$($testExec)?action=health"
curl.exe --fail --silent --show-error --location "$($testExec)?action=catalogue"
'{}' | curl.exe --fail --silent --show-error --location -H 'Content-Type: application/json' --data-binary '@-' "$testExec"
```

Health returns `success: true` with `data.reachable: true`. The other two requests return application-level `UNAUTHORIZED` in JSON. Inspect the JSON because Content Service may return HTTP 200 for a rejected action. Successful reachability alone does not prove Sheets connectivity. A successful smoke test and protected admin reads provide that evidence. If these checks pass, continue only through the separately approved [Cloudflare setup](ENVIRONMENT_CONFIGURATION.md) and [live checklist](LIVE_INTEGRATION_CHECKLIST.md).
