# Meta Pixel integration

Dataset: **bhuvamart**, ID `1688365675967231`, observed in the signed-in Meta Events Manager on 13 December 2026. The running admin settings already contain this same ID. No new dataset or ad campaign was created.

## Implemented

- Storefront-only, consent-gated Meta base script. No Meta script is loaded before the visitor chooses **Allow marketing**. **Privacy choices** can revoke the choice later.
- PageView for route changes (no explicit query-string or form-field parameters), ViewContent for live product views, AddToCart for additions and InitiateCheckout for the live checkout including the cart dialog.
- Purchase only on a backend-confirmed receipt: accepted COD order or server-verified Razorpay payment. INR values convert paise to rupees, product identifiers match backend IDs, and a stable event ID plus a browser marker prevents ordinary reload/retry duplicates.
- No customer names, emails, phone numbers or delivery fields are passed as event parameters. Automatic configuration is disabled; advanced matching and Conversions API are not enabled.
- Rejection/blocked scripts do not block shopping. Browser blockers can still prevent Meta receipt; this is not a server-side delivery guarantee.

The optional public `settings.pixel` projection reads the stored Meta ID. A blank projected value disables tracking. Older deployed backends without that field use the verified dataset ID as a compatibility fallback. To disable that older deployment immediately, remove/disable the frontend fallback or deploy the backend projection and clear the saved ID.

## Validation and rollout

Run `node --test tests/meta-pixel.test.mjs tests/open-access.test.mjs tests/razorpay.test.mjs`, `npm run build` and `npm run lint`. Tests mock the Meta destination; they do not establish receipt in Meta.

Deploy the frontend/gateway through the project's normal host. Deploy the updated Commerce.gs to the Apps Script web-app version for configurable public pixel settings; verify the stored ID remains correct. Never treat editing Apps Script source alone as updating the deployed version.

In Events Manager, select the existing dataset, open **Test events**, open the intended store URL, choose **Allow marketing** and verify PageView, ViewContent, AddToCart and InitiateCheckout. Test Purchase only against a clearly isolated test store and test payment/order data. Do not create fake production purchases to make Meta show activity.

Production deployment and Meta-received events must be recorded separately from local automated results. GA4, Google Ads, LinkedIn and CAPI remain outside this change. The running local browser initially showed localhost:5173, not a published host.

Official reference: https://developers.facebook.com/docs/meta-pixel/implementation/
