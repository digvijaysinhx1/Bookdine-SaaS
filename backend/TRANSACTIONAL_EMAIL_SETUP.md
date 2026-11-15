# Transactional email setup

Bookdine sends reservation emails through the Resend email API. Apply `migrations/017_transactional_email_outbox.sql` to the production Supabase project, then configure these variables in the **backend** deployment environment:

- `EMAIL_PROVIDER=resend`
- `RESEND_API_KEY` with a Resend API key
- `EMAIL_FROM_ADDRESS` on a domain verified with Resend
- `EMAIL_FROM_NAME=Bookdine` (optional)
- `PUBLIC_APP_URL` with the deployed frontend origin, used for reservation management and dashboard links

Keep provider credentials out of frontend/Vercel build variables and source control. Without valid provider configuration, bookings still succeed; queued email attempts are marked failed after retry handling. The backend worker retries transient failures and the outbox records `pending`, `processing`, `sent`, or `failed` delivery state. Deploy the backend as a continuously running service for the polling worker to process queued messages.

Customer confirmation email follows the existing guest email confirmation setting. Customer update and cancellation emails are sent for successful changes. Restaurant notices go to the restaurant owner contact email stored on the tenant; no staff email opt-in setting exists yet.
