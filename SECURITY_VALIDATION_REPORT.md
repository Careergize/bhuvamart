# Phase 2A security validation

The gateway and Apps Script controls were exercised locally with generated RSA JWTs, intercepted HTTP requests and an in-memory workbook. The production admin build was exercised in Chrome with mocked API responses. No actual Access token, merchant workbook, Google endpoint or Pages deployment was used.

| Control | Local evidence | Live acceptance |
| --- | --- | --- |
| Identity | RS256 signature, issuer, audience, expiry, malformed token and named-email allowlist checks. Tests reject bad audience, expiry, mismatched signature and an unapproved email. | Verify approved and denied Google identities in separate browser sessions. Confirm deployed hostname, issuer, audience and both name lists match. |
| Browser request restrictions | Admin requires same-origin JSON POST and a bounded body. Test rejects cross-origin POST and invalid input. Backend allowlist rejects an unknown action. | Verify actual Access behavior and no readable admin payload on any unauthorized hostname or request. |
| Gateway-to-Script trust | HMAC-SHA256 on the exact serialized JSON, signed identity, pseudonymous key, 90-second freshness and unique admin nonce. Test validates the signed request against canonical Apps Script, rejects unsigned business actions and replays, and verifies the redirect follow-up leaves the signed body behind. | Check the approved versioned Apps Script URL and permitted Google redirect. The endpoint must be anonymously reachable for HMAC ingress, with only a shallow direct health response. Unsigned POST and non-health direct GET must fail in JSON. |
| Independent Apps Script authorization | Script Properties allowlist and disabled `Admins` entries. A disabled account receives a denial even with a valid gateway identity. | Confirm client owners understand the disable flag and can revoke an identity from Access and both allowlists. |
| Output isolation | Admin responses use `no-store`. The public allowlist rejects audit actions. Existing tests check public product data excludes stock internals and private approval evidence. New audit reads expose only ID, action, status, timestamp and actor. | Confirm platform cache rules preserve the no-store responses and repeat public/private checks anonymously. Keep audit output and order CSV files private. |
| Production UI fallback | Chrome verifies that a fake persisted demo session cannot grant live entry. A simulated 503 shows a Retry control and leaves the dashboard closed. The production build has no fixture bundle. | Repeat with the isolated API blocked, test an expired browser session, and verify the Access sign-in and logout paths. |
| Write protection | Script lock, batched business records, inventory audit, receipt and commit audit. Tests simulate contention, lost responses and conflicting UUID reuse. Audit reads are protected and paginated. | Compare isolated worksheet counters and logs after retry and concurrency acceptance. Preserve operation IDs for recovery and avoid direct manual stock edits. |
| Secret handling | Actual transport secret stays in runtime bindings and Script Properties. Source contains a sanitized template, test-only fixture values and no clasp binding. | Use unique per-environment secrets. Restrict editor and cloud permissions. Rotate the paired HMAC secrets together through an approved process. |

## Remaining operational risks

- A workbook owner can make direct edits outside gateway validation. Keep sharing Restricted and keep physical stock corrections in the admin tool. The init/setup protections supplement the owner's access controls.
- Audit logs describe committed admin mutations and other stored records. They do not constitute a comprehensive denied-request or read-access trail. Use provider logs for access denials and keep logging free of tokens and customer payloads.
- Apps Script reads bounded full tab ranges before result pagination. Large workbooks or quota exhaustion require archival or operational review. Rate limits and replay checks reduce exposure but do not substitute for edge monitoring.
- The admin role is an allowlist, with an optional disabled row. Granular staff roles are outside 2A.
- Hosted access policies, seat entitlement, project ownership, Sheets authorization and Apps Script anonymous execution are unverified. A Workspace policy prohibiting anonymous web app execution blocks the current gateway connection.

See [runtime and Access configuration](ENVIRONMENT_CONFIGURATION.md) and [approval-gated checks](LIVE_INTEGRATION_CHECKLIST.md).
