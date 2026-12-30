# TripPartner — Forgot Password Setup Guide (Brevo HTTPS Email API)

TripPartner implements **Forgot Password** using **Brevo's HTTPS Transactional Email API** (`POST https://api.brevo.com/v3/smtp/email`) with Node.js built-in `fetch` — **zero extra npm packages** and compatible with **Render Free** (no blocked SMTP ports!).

> **Free tier:** Brevo's free plan allows up to **300 transactional emails/day** with no credit card required.

---

## 1. Step-by-Step Brevo Setup

### Step A — Create a free Brevo account
1. Go to [https://www.brevo.com/](https://www.brevo.com/) and create a **Free** account.
2. Verify your account email address.

### Step B — Verify your Sender email address
Brevo requires every `EMAIL_FROM` address to be verified before sending emails.
1. In Brevo, click your profile name (top-right) → **Senders, Domains & Dedicated IPs** (or **SMTP & API → Senders**).
2. Click **Add a sender**:
   - **From Name:** `TripPartner`
   - **From Email:** your sender email (e.g. a dedicated Gmail or custom domain email you own — for better deliverability in production, verify a custom domain with SPF/DKIM/DMARC records when you have one).
3. Click **Save** and confirm the verification link sent to that email address.

> **Important:** Wait until the sender shows **Verified** before testing.

### Step C — Create a Brevo API Key
1. In Brevo, go to **SMTP & API** → **API Keys** tab.
2. Click **Generate a new API key**.
3. Name it `TripPartner Password Reset` (use a separate key for local vs. production if preferred).
4. Copy the generated API key immediately and store it safely. **Never commit it to GitHub or paste it into chat.**

---

## 2. Environment Variables

### Local Development (`server/.env`)
```env
BREVO_API_KEY=your_brevo_api_key_here
EMAIL_FROM=your_verified_sender_email@example.com
EMAIL_FROM_NAME=TripPartner
```

### Render Production (Render Dashboard → `trippartner` → Environment)
Also declared safely in `render.yaml` (`sync: false` for secrets):

| Variable | Value |
|---|---|
| `BREVO_API_KEY` | Your Brevo v3 API key |
| `EMAIL_FROM` | Your **verified** sender email address in Brevo |
| `EMAIL_FROM_NAME` | `TripPartner` |

Save and redeploy Render after setting these variables.

> **Graceful fallback when not configured:** If `BREVO_API_KEY` or `EMAIL_FROM` is missing, `GET /api/auth/providers` returns `{ "passwordReset": { "enabled": false } }`. The Forgot Password page displays a friendly notice and disables submit while normal login and Google Sign-In continue working.

---

## 3. Security Architecture

| Control | Implementation |
|---|---|
| **Token Entropy** | 32-byte cryptographically secure random token (`base64url`, 43 chars) |
| **Hashed Storage Only** | Stores **only** `SHA-256` hex hash in `password_reset_tokens.token_hash` (additive migration `007_password_resets.sql`) |
| **Short Expiry** | Links expire after **15 minutes** (`PASSWORD_RESET_TTL_MS = 15 * 60 * 1000`) |
| **Single-Use & Atomic** | Consumed atomically in a DB transaction (`WHERE used_at IS NULL AND expires_at > now`) |
| **Previous Token Invalidation** | Requesting a new link immediately invalidates any prior unused tokens for that user |
| **Session Revocation** | Successful reset **revokes all existing sessions** in the same transaction, clears auth cookies, and requires fresh sign-in |
| **No Email Enumeration** | `POST /api/auth/forgot-password` returns the identical `202` response for unknown emails, Google-only accounts, password accounts, and per-email rate limits |
| **Google-Only Safety** | Never mints a reset token or sets a password for Google-only accounts; sends a helpful "Continue with Google" reminder email instead; `consumeAndResetPassword` also refuses non-`scrypt$` accounts |
| **URL & Referrer Hygiene** | `ResetPasswordPage` reads `?token=` into memory and immediately scrubs it from the address bar with `history.replaceState` |
| **CSRF, Origin & Rate Limits** | Both endpoints require exact `Origin` + double-submit CSRF token; bounded sliding-window rate limits per IP (`10/15m` forgot, `15/15m` reset) and silent per-email cap (`3/15m`) |
| **Data Preservation** | Preserves all existing `users`, `auth_identities` (Google links), `trips`, and group expenses |
| **Zero Secret Logging** | Raw tokens, reset URLs, API keys, and full email addresses are never logged |

---

## 4. Files Added & Modified

- **New:**
  - `server/db/migrations/007_password_resets.sql`
  - `server/auth/passwordReset.js`
  - `server/passwordReset.test.js`
  - `src/auth/ForgotPasswordPage.jsx`
  - `src/auth/ResetPasswordPage.jsx`
  - `BREVO_PASSWORD_RESET_SETUP.md`
- **Modified:**
  - `server/db/sqlite.js`, `server/db/libsql.js` (`passwordResets` repository + atomic `consumeAndResetPassword`)
  - `server/routes/auth.js` (`passwordReset` provider flag, `/forgot-password`, `/reset-password`)
  - `server/app.js` (forwards optional `passwordResetEmail` config)
  - `server/index.js` (cleans up expired reset tokens on startup)
  - `src/auth/AuthContext.jsx`, `src/auth/LoginPage.jsx`, `src/AppRoutes.jsx`
  - `server/.env.example`, `render.yaml`

---

## 5. Manual Testing Checklist (After Configuring Brevo)
1. Request reset for a **password-based account** → verify email arrives within ~1 minute → click link → confirm URL bar scrubs `?token=` → set a 12+ char password → confirm redirected to `/login`, old password fails, new password succeeds, and old tabs/sessions are signed out.
2. Reuse the same reset link → confirm friendly expired/invalid error.
3. Request reset for a **Google-only account** → confirm Google Sign-In reminder email arrives with no reset link.
4. Request reset for an **unregistered email** → confirm identical `202` message on screen and no email delivered.
