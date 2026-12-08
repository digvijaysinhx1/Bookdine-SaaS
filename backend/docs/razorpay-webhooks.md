# Razorpay webhooks

Bookdine accepts Razorpay webhooks at `POST /api/webhooks/razorpay`. The route is public and authenticates with the `X-Razorpay-Signature` HMAC-SHA256 header and backend-only `RAZORPAY_WEBHOOK_SECRET`. Express mounts a 64 KB `express.raw()` parser on this path before the normal 100 KB JSON parser; the signature is computed over those exact bytes. The global JSON parser and authenticated API routes are unchanged.

Set `RAZORPAY_MODE=test`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` in the backend environment. Keep all four out of frontend environment files. For local testing, expose the backend using your HTTPS tunnel and configure `https://PUBLIC_BACKEND_DOMAIN/api/webhooks/razorpay`.

## Razorpay Dashboard setup

1. In Razorpay Dashboard, switch to **Test Mode**, then open **Account & Settings → Webhooks** (or the Webhooks settings page in the current dashboard navigation).
2. Add the HTTPS URL above.
3. Select `payment.captured` and `payment.failed`. Bookdine does not use Razorpay recurring subscriptions, so do not select subscription lifecycle events for this integration.
4. Set a strong webhook secret and copy the same value to the backend's `RAZORPAY_WEBHOOK_SECRET`. Razorpay does not send the secret in webhook requests.
5. Save and use the Dashboard's test/send test webhook action, or complete a test checkout to generate events.
6. Confirm delivery in Razorpay's webhook delivery log and correlate the `X-Request-Id` response header with backend structured HTTP logs. For accepted/ignored deliveries, inspect `payment_webhook_events` using backend service-role access; payloads and secrets are not stored.

The database event ledger has a unique `(provider, provider_event_id)` key. The processing RPC claims the event and applies payment state in one transaction. Captures call the same `complete_razorpay_subscription_payment` function used by synchronous checkout verification, so a verification-first payment is not activated twice. Failed events update only an unpaid payment and never delete tenant or subscription data. Unknown signed events are recorded as ignored. Notification writes happen after the core transaction and are best-effort with idempotency keys.

Webhook delivery is not confirmed merely by a local test or a successful build. A public HTTPS tunnel and a delivered Razorpay Test Mode event are needed to verify end-to-end connectivity.
