# BhuvaMart administrator authentication

The admin dashboard signs in with the email in `Users` and an application password. There is no public registration. `OWNER` can provision accounts, change roles or activation, and issue a one-time password setup or reset code. `ADMIN` retains management permissions and `STAFF` retains the existing fulfilment, product and inventory permissions.

Vercel applies PBKDF2-HMAC-SHA-256 with 600,000 iterations and a fresh 128-bit random salt per password. It verifies passwords before sending signed session requests to Apps Script. Apps Script authorizes each session against the current account and role. It stores password verifiers and reset-code digests in the restricted workbook and SHA-256 session-token digests in `Sessions`. The eight-hour cookie is host-only, Secure, HttpOnly and SameSite=Strict. Same-origin JSON POST checks protect authenticated requests from CSRF. Reset and password changes revoke sessions. Account changes revoke sessions and clear pending reset codes. Sign-in and reset attempts are limited per client, globally and per normalized account, and failed authentications are audited.

## Upgrade the existing Sheets workbook

1. Use the confirmed isolated Apps Script project and workbook first. Verify `SPREADSHEET_ID`, and for staging verify `ENVIRONMENT=test` and `TEST_SPREADSHEET_ID` matches the isolated workbook. Keep orders, COD reconciliation and email notifications disabled during verification.
2. Install the updated Apps Script source into that same project. Run `setupAdminLogin` from the editor and check its execution log. It appends the two reset columns and revokes OAuth sessions. It preserves existing password verifiers, roles, commerce records, and legacy columns. Existing users sign in with column **B** using the password already associated with column **J**.
3. The migration accepts matching older header layouts. If there are custom columns immediately after the former auth headers, back up the workbook and move those custom columns after the required schema before retrying.

| Tab | Columns in order |
| --- | --- |
| `Users` | `user_id email role active google_subject revision created_at updated_at username password_hash reset_token_hash reset_expires_at` |
| `Sessions` | `token_hash user_id created_at expires_at revoked_at login_nonce_hash mode` |
| `AuditLogs` | `event_id event outcome timestamp actor target details` |

Keep the legacy `google_subject`, `username`, and `login_nonce_hash` columns in place. The new login ignores them.

## First-owner password setup

If an active owner already has a password hash, use that account's email and existing password. For a workbook with no users, set `FIRST_OWNER_EMAIL` in Script Properties and run `initializeFirstOwner`. The function creates the owner row and removes the bootstrap property.

For the first active owner without a password, use the restricted workbook editor to paste a verifier into column J of the verified owner row. Generate it locally in PowerShell 7. The prompt conceals the password and the command copies the verifier to the clipboard without printing it.

```powershell
$adminPassword = Read-Host 'New admin password (15–128 characters)' -AsSecureString
$adminPlaintext = ConvertFrom-SecureString $adminPassword -AsPlainText
try {
  if ($adminPlaintext.Length -lt 15 -or $adminPlaintext.Length -gt 128) { throw 'Use 15–128 characters.' }
  $adminSalt = [Security.Cryptography.RandomNumberGenerator]::GetBytes(16)
  $adminHash = [Security.Cryptography.Rfc2898DeriveBytes]::Pbkdf2(
    [Text.Encoding]::UTF8.GetBytes($adminPlaintext), $adminSalt, 600000,
    [Security.Cryptography.HashAlgorithmName]::SHA256, 32)
  ('pbkdf2-sha256${0}${1}${2}' -f 600000, [Convert]::ToHexString($adminSalt).ToLowerInvariant(), [Convert]::ToHexString($adminHash).ToLowerInvariant()) | Set-Clipboard
} finally {
  Remove-Variable adminPassword, adminPlaintext, adminHash, adminSalt -ErrorAction SilentlyContinue
}
```

Paste the verifier into column J. Then clear that clipboard value with `Set-Clipboard -Value ''`.

After sign-in, an owner can use **Admin → Users → Issue reset code** for an active account. Share the code privately with the intended user. It expires in 15 minutes, can be used once, and is replaced when a new code is issued. The user opens **Forgot password?** and submits their email, code and new password. Signed-in users can use **Change password** with their current password.

## Push and update the existing Apps Script deployment

Use the **Script ID** from the existing Apps Script project's settings, separately from the web app **deployment ID** in its `/exec` URL. Back up and compare existing project source first. The project files must match the intended repository backend before using `clasp push`, which replaces remote files.

1. Enable Apps Script API access for the authorized account and run `npx @google/clasp@3 login`.
2. At the repository root, set up the ignored `.clasp.json` with `{"scriptId":"YOUR_EXISTING_STAGING_SCRIPT_ID","rootDir":"./apps-script"}`. Use the already configured staging project and confirm the script ID before pushing.
3. Run `npx @google/clasp@3 show-file-status` and inspect the file list. It should contain the Apps Script source and manifest. Run `npx @google/clasp@3 push`, then run `setupAdminLogin` and the first-owner steps in the Apps Script editor.
4. Run `npx @google/clasp@3 list-deployments` and identify the existing web app deployment. Run `npx @google/clasp@3 create-deployment --deploymentId YOUR_EXISTING_DEPLOYMENT_ID --description "BhuvaMart native admin authentication"`, or use **Deploy → Manage deployments → Edit → New version → Deploy**. The existing `/exec` URL stays the same. Use the deployer identity and access setting already required by the signed gateway.
5. Set Preview environment variables using the manifest below and redeploy the verification branch on the existing Vercel project. Verify native sign-in, reset, change, logout, expiry, permission checks and public catalogue reads against the isolated workbook. Run checkout persistence only under the existing approved isolated test procedure.
6. After approved staging verification, repeat against the existing production project and workbook during the auth cutover. Existing OAuth sessions will be revoked. Ensure an owner has a password verifier before sending traffic to the new login page.

[clasp deployment documentation](https://github.com/google/clasp) · [Apps Script deployment versions](https://developers.google.com/apps-script/concepts/deployments)

## Vercel variables

| Variable | Required value |
| --- | --- |
| `VITE_ENABLE_LIVE_ADMIN` | `true` at build time |
| `BHUVAMART_ENABLE_ADMIN` | `true` |
| `BHUVAMART_ADMIN_ORIGIN` | The exact HTTPS origin serving admin, without a path or trailing slash |
| `BHUVAMART_ADMIN_APPS_SCRIPT_URL` | The intended existing admin web app `/exec` URL. Set explicitly per environment to target the isolated workbook in Preview. |
| `BHUVAMART_ADMIN_PROXY_SECRET` | Server-only Secret matching that admin Apps Script project's `API_SHARED_SECRET` |
| `BHUVAMART_ENABLE_COMMERCE` | `true` when connecting the existing storefront |
| `BHUVAMART_APPS_SCRIPT_URL` | The existing commerce web app `/exec` URL |
| `BHUVAMART_PROXY_SECRET` | Server-only Secret matching the commerce project’s `API_SHARED_SECRET` |
| `BHUVAMART_ENABLE_ORDER_SUBMISSION` | `false` during authentication verification and until order persistence is approved |

For local testing against the approved test project, use the ignored `.env.admin.local` with `BHUVAMART_ADMIN_APPS_SCRIPT_URL` and `BHUVAMART_ADMIN_PROXY_SECRET`. Run `npm run dev:admin` and open http://localhost:4180/login.
