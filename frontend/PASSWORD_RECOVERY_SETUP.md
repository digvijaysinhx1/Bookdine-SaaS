# Bookdine password recovery setup

The browser recovery flow uses Supabase Auth directly with the public publishable (or legacy anon) key. It stores recovery state under the isolated `bookdine_password_recovery` key; Bookdine's restaurant and platform administrator JWT sessions are not used to authorize password changes. The backend only validates the recovery access token after a successful password update to choose the account's login page from its trusted profile.

## Frontend environment

Set these variables in the frontend environment for each deployment:

```dotenv
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<publishable-key-or-legacy-anon-key>
VITE_APP_URL=http://localhost:5173
```

For production, set `VITE_APP_URL` to the exact HTTPS origin serving the frontend, for example `https://app.bookdine.example`. Keep the Supabase service role/secret key in the backend only. Vite uses `/reset-password` on this configured origin as the fixed recovery redirect; URL query parameters cannot change it.

## Supabase Dashboard

In **Authentication → URL Configuration**:

1. Set **Site URL** to the production frontend origin (for example `https://app.bookdine.example`). This remains the fallback for other Auth emails.
2. Add the exact local callback `http://localhost:5173/reset-password` to **Redirect URLs** for local development.
3. Add the exact production callback `https://app.bookdine.example/reset-password` to **Redirect URLs**.
4. Add any separately configured staging callback explicitly. Do not use a broad wildcard in production.

The application does not change dashboard settings. Use the actual production frontend origin for Bookdine's deployment.

## Recovery email template

In **Authentication → Email Templates → Reset Password**, use a clear Bookdine subject such as **Reset your Bookdine password** and include the Supabase generated confirmation URL. For example:

```html
<h2>Reset your Bookdine password</h2>
<p>We received a request to reset the password for your Bookdine account.</p>
<p><a href="{{ .ConfirmationURL }}">Choose a new password</a></p>
<p>If you did not request this, you can ignore this email. Your password will not change.</p>
```

Supabase Auth sends and signs the recovery link. Do not substitute a custom token, Resend notification, or application-generated URL. Configure custom SMTP in Supabase for production delivery and review Supabase Auth's email rate limits.
