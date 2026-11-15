# Razorpay checkout setup

Batch 16 supports Razorpay Standard Checkout using one-time Razorpay orders. Bookdine's plans, prices, subscriptions, and entitlements remain the source of truth. The backend reads the active amount and currency from `plan_pricing`; the browser cannot submit a price or tenant/subscription identifier.

## Test credentials

1. Create or open a Razorpay account and use its **Test Mode** API keys.
2. Set the following values in `backend/.env` (never in a Vite/frontend env file):

   ```dotenv
   RAZORPAY_MODE=test
   RAZORPAY_KEY_ID=rzp_test_...
   RAZORPAY_KEY_SECRET=...
   RAZORPAY_WEBHOOK_SECRET=
   ```

3. Configure active monthly/yearly prices for the Starter and Growth plans through Platform Admin. Enterprise remains managed billing. The optional Razorpay plan/price reference is stored with plan pricing for future provider subscription work; Batch 16 creates one-time orders from Bookdine's configured amount.
4. Use Razorpay's test payment details in Checkout. Test and live key ID prefixes must match `RAZORPAY_MODE` (`rzp_test_` or `rzp_live_`).

`RAZORPAY_KEY_SECRET` is used only by the backend SDK for API requests and payment signature verification. `RAZORPAY_WEBHOOK_SECRET` is reserved for the later webhook batch and is not used by Batch 16. Neither secret is returned by an API or written to logs.

## Checkout and verification

The restaurant owner posts `plan_slug`, `billing_interval`, and a checkout request UUID to `POST /api/subscription/checkout`. The backend checks the authenticated tenant, role, plan state, configured price, and capacity safety, persists an internal payment record, creates a Razorpay order, and returns only the publishable key ID plus order details.

After Checkout, the frontend submits Razorpay's order ID, payment ID, and signature to `POST /api/subscription/payments/verify`. The backend verifies the signature using its stored order ID, fetches the order and payment from Razorpay, checks order association, captured state, amount, and currency, then calls a database transaction that records the capture, updates the existing Bookdine subscription, and appends audit events. Entitlements continue to resolve from plan entitlements and tenant overrides. Repeating verification for a captured payment is safe.

## Data and operational notes

Migration `021_razorpay_checkout.sql` extends the existing payment ledger and plan pricing reference. Apply it to each database before enabling checkout. It does not add webhook processing, recurring billing, automatic expiry, retries, or financial analytics. The checkout verification endpoint uses the configured Upstash Redis limiter when available and an in-process limiter otherwise.
