# Stream-

Movie Streaming

## StreamShowcase React

Turn it into a full web app — convert the STREAM+ design to React and Tailwind, then add searchable titles and trailer playback.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Supabase Auth emails and security alerts

Use Resend from the server only. Never put a Resend API key in a `VITE_*` variable or client
code. Configure these server environment variables:

- `RESEND_API_KEY`: a Resend API key with permission to send email.
- `RESEND_FROM_EMAIL`: a sender on a domain verified in Resend, for example
  `STREAM+ Security <security@your-verified-domain.example>`.
- `SUPABASE_SERVICE_ROLE_KEY`: the Supabase service-role key used by the existing server routes.
- `SECURITY_ALERT_ALLOWED_ORIGINS`: comma-separated origins allowed to call the alert endpoint
  cross-origin; include the deployed app origin and native Capacitor origins if used.

Apply the database migrations, including the security-email cooldown migration, with
`supabase db push`.

For signup confirmation, password recovery, and Auth-managed password-change notifications,
configure a custom SMTP provider in the Supabase Dashboard using Resend's SMTP credentials.
Use `smtp.resend.com`, username `resend`, and the Resend API key as the SMTP password; use a
supported SMTP port and a verified sender address. Enable the desired confirmation, recovery,
and password-change notification options in Supabase Auth settings. Add the deployed app's
`/reset-password` URL to Supabase Auth's redirect URL allow list so recovery links can return to
the password update screen.

The `/api/security-alert` server route sends sign-in/sign-out and profile/parental PIN-change
alerts to the authenticated account's email address. It verifies the caller's Supabase session,
checks profile ownership, and applies a per-account, per-event 10-minute cooldown. PIN values
are never included in an email. On native Android builds, which do not contain server API routes, set
`VITE_SECURITY_API_ORIGIN` to the origin of the deployed web app and include the app's Capacitor
origin in `SECURITY_ALERT_ALLOWED_ORIGINS`.
