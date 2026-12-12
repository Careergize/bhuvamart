# Razorpay and Cash on Delivery

The cart shows current catalogue prices even when ordering is paused. Delivery is included in product prices: new backend quotes and orders always use zero shipping. Existing saved orders retain their original totals.

## Configure and deploy

1. Update the existing Apps Script project with the changed `Commerce.gs`, `Server.gs`, `Payments.gs`, `Admin.gs`, `Notifications.gs`, `Database.gs` and `appsscript.json`. Deploy a new version of the existing web app deployment so its `/exec` URL remains unchanged. Authorize the added external-request scope for the Razorpay API.
2. In Apps Script **Project Settings → Script Properties**, configure `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` using Razorpay **test mode** keys first. Never put the secret in browser code, a `VITE_` variable, or chat.
3. In store admin settings, enable online payments and Cash on Delivery, configure store availability, and save. The existing `ACCEPT_ORDERS=true` (or legacy `ALLOW_ORDER_ACCEPTANCE=true`) Script Property must also allow orders. Run `setupTriggers` once to install payment reconciliation alongside notification processing.
4. In the gateway environment, enable `BHUVAMART_ENABLE_COMMERCE=true` and `BHUVAMART_ENABLE_ORDER_SUBMISSION=true`. For `npm run dev`, the latter can be set in `.env.admin.local`; restart the local server after changing it. These switches do not override a closed store in Sheets.
5. Configure automatic capture in Razorpay. The application only confirms payment after the provider API reports a captured INR payment for the persisted provider order and exact stored amount.
6. Test Razorpay success, dismissal/resume, callback retry, and reload recovery with test keys. Test COD independently. Switch to live keys only after these checks.

## Payment behavior

The server saves a pending store order and deducts stock before opening Razorpay, preventing another buyer from purchasing that stock during payment. Retrying uses the saved store order and provider order. The browser persists the submission and callback in session storage so confirmation can be retried after a reload. A payment is never considered paid based on the browser callback alone: the server validates the HMAC signature and queries Razorpay for capture, order, amount and currency. Duplicate confirmations do not repeat payment writes.

The scheduled `processRazorpayPayments` job reconciles pending payments whose browser callback was lost. Pending online orders cannot progress to fulfilment before payment is verified. Unpaid abandoned orders remain pending and hold inventory until the merchant cancels them in admin; cancellation restores stock. Check Razorpay before cancelling a pending online order, since a provider order may still be payable. Paid cancellations and refunds require merchant reconciliation in Razorpay; this integration does not automatically issue refunds or expire provider checkout orders. Payment records retain their provider order ID, and the audit log records the captured payment ID.

The source changes alone do not update the deployed Apps Script backend or supply Razorpay credentials. A real payment test requires the deployed backend, configured test keys and an open test store.

## Validation

Run `node --test tests/razorpay.test.mjs tests/open-access.test.mjs`, `npm run build`, and `npm run lint`. Payment tests cover signature rejection, order binding, currency and amount checks, capture status, idempotent confirmation, checkout reuse, free delivery and gateway restrictions.

Reference: [Razorpay Standard Checkout integration](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/).

## Verified on 12 December 2026

- Existing Apps Script web app updated to version 14, retaining its deployment URL. Test credentials saved only in Script Properties, order acceptance enabled, Razorpay and COD enabled, shipping set to zero. Google authorization and a read-only Razorpay API connection check succeeded. `setupTriggers` completed.
- A simulated ₹699 Razorpay netbanking payment completed through the local customer UI. The success popup showed the order reference and payment confirmation; admin stored the order as Paid. Test reference: `b763b1c3-89dc-4250-8b8a-4235294ab869`.
- A ₹699 COD test order saved with Pending payment and full admin order details. Test reference: `f95b33be-d865-4719-ad0f-75bd59382038`. Both test orders are clearly labelled as integration tests with addresses stating not to fulfil them; they remain in the test database for review.
- Admin Orders displays both payment methods, links to full details, and refreshes every 30 seconds while visible and when the window regains focus. Overview also refreshes.
- Latest frontend changes are verified locally and must still be deployed to the public hosting environment. Configure `BHUVAMART_ENABLE_COMMERCE=true`, `BHUVAMART_ENABLE_ORDER_SUBMISSION=true`, and the same Apps Script URL on that host. Keep test keys for client acceptance testing; live keys are a separate activation step.
- The editor-only `verifyRazorpayConnection` diagnostic was added after version 14. It queries one provider order and logs only connection success, with no secrets.
