# Startnook — Supabase Edge Functions

> All function source code lives in `supabase/functions/`.
> Deploy via Supabase Dashboard → Edge Functions → New Function.

---

## Functions

### `custom-email`
**File:** `supabase/functions/custom-email/index.ts`
**Purpose:** Intercepts Supabase Auth email sending — uses Nodemailer + SMTP to send branded OTP emails.

**Auth Hook:** Supabase → Authentication → Hooks → Send Email → HTTP Request
```
URL: https://<project-ref>.supabase.co/functions/v1/custom-email
(Supabase signs the call itself; copy the generated secret `v1,whsec_...` into the SEND_EMAIL_HOOK_SECRET secret)
```

**Required Secrets** (Supabase → Edge Functions → Manage Secrets):
| Key | Value |
|-----|-------|
| `SMTP_HOST` | `smtp.gmail.com` |
| `SMTP_PORT` | `465` |
| `SMTP_SECURE` | `true` |
| `SMTP_USER` | sender Gmail address |
| `SMTP_PASS` | Gmail App Password (16 chars, no spaces) |
| `SMTP_FROM_NAME` | `Startnook` |
| `SMTP_FROM_EMAIL` | same as SMTP_USER |
| `SEND_EMAIL_HOOK_SECRET` | the secret Supabase shows for the Send Email hook (`v1,whsec_...`) |

**Payload received from Supabase:**
```json
{
  "user": { "email": "user@example.com" },
  "email_data": {
    "token": "123456",
    "email_action_type": "signup | magiclink | recovery | email_change"
  }
}
```

**Response:** `{ "success": true }` on 200

---

### `default-otp-signin`
**File:** `supabase/functions/default-otp-signin/index.ts`
**Purpose:** Allows signing in with a master bypass code (for testing/admin). Validates the code server-side against `auth_settings.default_otp_code`, then generates a valid Supabase session token.

**Called from:** Extension → `src/modules/auth.ts` → `verifyDefaultOtp()`

**Request:**
```json
{
  "email": "user@example.com",
  "code":  "000000"
}
```
Headers: `Authorization: Bearer <VITE_SUPABASE_ANON_KEY>`

**Response:**
```json
{ "token_hash": "hashed-token-from-supabase-admin" }
```
Client then calls: `supabase.auth.verifyOtp({ token_hash, type: 'magiclink' })`

**Required Secrets:** None — Supabase auto-provides `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.

---

## Deployment Steps

### Via Supabase Dashboard (no CLI needed)
1. Supabase → Edge Functions → **New function**
2. Enter function name (e.g., `custom-email`)
3. Paste the full content of the corresponding `.ts` file
4. Click **Deploy**
5. Go to **Secrets** tab → add all required secrets

### Via Supabase CLI (optional)
```bash
# Install CLI
npm install -g supabase

# Login
supabase login

# Link project
supabase link --project-ref <project-ref>

# Deploy all functions
supabase functions deploy custom-email --no-verify-jwt
supabase functions deploy default-otp-signin

# Set secrets
supabase secrets set SMTP_HOST=smtp.gmail.com
supabase secrets set SMTP_PORT=465
supabase secrets set SMTP_SECURE=true
supabase secrets set SMTP_USER=your@gmail.com
supabase secrets set SMTP_PASS=your-app-password
supabase secrets set SMTP_FROM_NAME=Startnook
supabase secrets set SMTP_FROM_EMAIL=your@gmail.com
supabase secrets set SEND_EMAIL_HOOK_SECRET='v1,whsec_...'
```

---

## Future Edge Functions (planned)

| Function | Sprint | Purpose |
|----------|--------|---------|
| `razorpay-webhook` | SP-6 | Handle Razorpay payment success → update subscription |
| `stripe-webhook` | SP-6 | Handle Stripe events → update subscription |
| `paypal-webhook` | SP-6 | Handle PayPal IPN → update subscription |
| `admin-stats` | SP-7 | Return aggregate stats for admin dashboard |
| `purge-deleted` | SP-8 | Cron: hard-delete rows older than 30 days |
