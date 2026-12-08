# BhuvaMart Phase 2A implementation report

**Local preparation completed. External validation is pending the client's Google authorization.** The original storefront source, data and checkout were preserved. The test admin gateway, initialization checks and security runbooks are ready for the isolated setup.

## Recovery checkpoint

- Authoritative worktree `D:\WORK\bhuvamart-original`, branch `restore-original`, recovered commit `bd8f8c81d066cb209981a77d3f90d2a76c44e4c6`. The approved Phase 1 implementation was present as modified and untracked files. The checkout and storefront files matched the recovered revision.
- The worktree's index and HEAD metadata are under `D:\WORK\bhuvamart\.git\worktrees\bhuvamart-original`, with common objects and refs under `D:\WORK\bhuvamart\.git`. A normal branch, commit or stash from this worktree can write into the donor's shared Git directory. I used a separate Git repository outside both workspaces to commit the reviewed Phase 1 paths and verify a full-history bundle. The integration worktree branch and donor directory were left untouched by these Git operations. The checkpoint excludes local credentials, bindings, build output and dependencies.
- Accepted Phase 1 checkpoint `8b73f8e77edb81e27cdde99fea04fbe235c3fcfa` on `codex/phase1-checkpoint` in the external bundle. Restore into a new local directory with the commands below. Phase 2A changes are in the recovered working tree. [Verified accepted Phase 1 Git bundle](C:/Users/HP/.codex/visualizations/2026/12/07/01a250fd-3711-7843-b126-0701f5ff7b27/accepted-phase1.bundle)

```powershell
$bundle = 'C:\Users\HP\.codex\visualizations\2026\12\07\01a250fd-3711-7843-b126-0701f5ff7b27\accepted-phase1.bundle'
$restore = Join-Path $env:TEMP 'bhuvamart-accepted-phase1'
git clone --branch codex/phase1-checkpoint $bundle $restore
git -C $restore rev-parse HEAD
```

## Apps Script and gateway readiness audit

| Area | Result |
| --- | --- |
| Source and manifest | Canonical `apps-script/` contains all 11 required `.gs` files and the V8 manifest with Advanced Sheets v4 as `Sheets`. Added a clasp filter for only those deployable source files. |
| Properties and separation | `validateConfiguration()` checks workbook, environment, email and secret prerequisites and schema registration. The test initializer requires `ENVIRONMENT=test` and matching test and working workbook IDs. Matching properties are a guard. Actual owner isolation and choice of workbook still require verification. |
| Initialization | `setupDatabase()` preflights recognized headers, registers 15 tab IDs, configures protections, ensures the Settings singleton and preserves rows. The test smoke function now compares data, headers and tab IDs across all 15 tabs on repeated setup. The unseeded starter tab can remain blank. |
| Authentication and signing | Pages checks Access JWT claims and signature, exact origin and request format, then HMAC-signs the authorized actor and request. Script independently verifies allowlist, disabled administrators, nonce, timestamp and action. Error envelopes are mapped to useful gateway status codes. |
| Inventory, retries and audit | Mutations use script locks, business-owned UUIDs, atomic Sheets batches, write receipts and an uncertainty marker. Added protected paginated `listAuditLogs`. It reads existing audit records without exposing payloads or full receipts. Audit records can be inspected through the API or sheet. |
| Live admin coverage | Mocked gateway-to-Script tests exercised session, product create/edit/publish/archive, category create/edit/archive, stock, settings, banner and announcement, coupons, order and customer list reads, analytics and audit. The settings gateway indicator now records a successful gateway round trip, and Apps Script reports pending write recovery as unhealthy. |
| Live fallback | Chrome verifies that configured live admin displays an error and Retry on outage and ignores a saved demo session. Production fixture builds remain excluded. |

## Checkout lint investigation

Repository-wide lint remains nonzero due to four pre-existing `react-hooks/rules-of-hooks` errors in [CheckoutPage.tsx](D:/WORK/bhuvamart-original/src/pages/CheckoutPage.tsx:30).

| Location | Hook |
| --- | --- |
| [Line 48](D:/WORK/bhuvamart-original/src/pages/CheckoutPage.tsx:48) | Address form state |
| [Line 58](D:/WORK/bhuvamart-original/src/pages/CheckoutPage.tsx:58) | Form validation errors |
| [Line 59](D:/WORK/bhuvamart-original/src/pages/CheckoutPage.tsx:59) | Payment method |
| [Line 60](D:/WORK/bhuvamart-original/src/pages/CheckoutPage.tsx:60) | In-progress submission state |

The empty-cart branch at line 30 returns before these four hooks. A cart transition while the same checkout component remains mounted can change its hook count between renders. The browser-local checkout smoke test passed, and the hook-order risk remains. A separate approved repair can move the hooks before the early return or render a separate populated-checkout component, with tests for both cart transitions. No checkout changes were made.

## Verification results

| Check | Actual result |
| --- | --- |
| `npm run test:backend` | **14 passed.** The harness uses generated JWTs, intercepted fetch, canonical Apps Script in a VM, and simulated Google data, locks and faults. |
| Production builds | Admin-disabled and live-admin-enabled TypeScript/Vite builds passed. Vite retained the existing storefront chunk-size advisory. |
| Chrome Playwright | **12 passed**, including the live outage and original browser-local checkout with zero API calls. APIs and Access outcomes were mocked. The run used locally managed Vite servers in the restricted Windows environment. |
| Storefront preservation | Storefront source matched the accepted Phase 1 Git checkpoint. All 16 desktop and mobile offline screenshots matched the Phase 1 captures byte-for-byte under the same fixed-clock, fresh-storage and blocked-external-assets conditions. |
| Scoped lint | Gateway and modified test files passed. Repository-wide lint still reports the four checkout errors listed above. |
| Live Google and Cloudflare tests | Prepared in the checklist and not executed. Actual authorization, DNS, identity policies, Advanced Sheets permissions, external transport and client workbook data still require acceptance. |

## Changes and handoff

Local source changes are confined to the canonical Apps Script/backend test tree, the Pages admin gateway and admin browser coverage. No packages were added. Managed live catalogue and commerce remain disabled. No Google resources, production spreadsheet, checkout or payment flow were changed. No clasp push, deployment or GitHub push occurred.

1. [Client Google setup guide](CLIENT_GOOGLE_SETUP_GUIDE.md) has the exact owner and PowerShell steps for a new bound test project.
2. [Environment configuration](ENVIRONMENT_CONFIGURATION.md) defines the separate Pages and Access configuration and credentials boundary.
3. [Live integration checklist](LIVE_INTEGRATION_CHECKLIST.md) gives approval-gated checks and expected results for provider acceptance.
4. [Security validation report](SECURITY_VALIDATION_REPORT.md) distinguishes tested controls from remaining operational checks.

**First external approval gate:** the client owner signs in to Google and creates the new Restricted test spreadsheet. Stop here until approved. Keep all production services, order acceptance, COD reconciliation and notifications outside this phase.
