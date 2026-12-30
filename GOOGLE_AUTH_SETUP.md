# TripPartner — Google Sign-In Setup & Implementation Guide

Google Sign-In is implemented using Google's official **OpenID Connect (OIDC) / OAuth 2.0 Authorization Code Flow with PKCE (`S256`), `state`, and `nonce`** — completely free, with **zero extra npm packages** (uses `jose` + Node.js built-in `crypto` + `fetch`).

---

## 1. Beginner Step-by-Step Google Cloud Console Setup

Follow these steps once (takes ~5 minutes, **free — no billing card required**):

### Step A — Create or select a Google Cloud project
1. Go to [Google Cloud Console](https://console.cloud.google.com/) and sign in with your Google account.
2. Click the **project dropdown** at the top-left → **New Project**.
3. Name it `TripPartner` and click **Create**.
4. Make sure **`TripPartner`** is selected in the top-left dropdown.

### Step B — Configure the OAuth Consent Screen
1. In the left sidebar, go to **Google Auth Platform → Branding** *(or **APIs & Services → OAuth consent screen** in the classic menu)*.
2. Click **Get started**:
   - **App name:** `TripPartner`
   - **User support email:** your email address
   - **Audience:** choose **External** → Next
   - **Contact information:** your email address → Next → Agree & **Create**
3. Under **Data Access / Scopes**, add only these basic non-sensitive scopes (no Google verification delay needed):
   - `openid`
   - `.../auth/userinfo.email`
   - `.../auth/userinfo.profile`
4. Under **Audience → Publishing status**:
   - While testing, leave as **Testing** and add your own + beta testers' Gmail addresses under **Test users**.
   - When ready for any Google user to sign in, click **Publish app** (only basic `openid email profile` scopes are requested, so no restricted-scope review is needed).

### Step C — Create OAuth 2.0 Client ID (Web application)
1. Go to **Google Auth Platform → Clients** *(or **APIs & Services → Credentials → Create Credentials → OAuth client ID**)*.
2. **Application type:** `Web application`
3. **Name:** `TripPartner Web`
4. **Authorized JavaScript origins** (add both):
   - Local development: `http://localhost:5173`
   - Local unified prod preview (optional): `http://localhost:3001`
   - Production: `https://trippartner-8h1p.onrender.com`
5. **Authorized redirect URIs** (exact match, no trailing slash — add both):
   - Local development: `http://localhost:3001/api/auth/google/callback`
   - Production: `https://trippartner-8h1p.onrender.com/api/auth/google/callback`
6. Click **Create**.
7. Copy the **Client ID** and **Client secret** safely. **Never paste the Client secret into frontend code, GitHub, or chat.**

---

## 2. Environment Variables

### Local Development (`server/.env`)
```env
GOOGLE_CLIENT_ID=your_google_oauth_client_id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your_google_oauth_client_secret
GOOGLE_REDIRECT_URI=http://localhost:3001/api/auth/google/callback
```
*(No frontend `VITE_*` variables are needed — the Client secret stays strictly on the backend!)*

### Render Production (Render Dashboard → Service → Environment)
Add these 3 variables (also declared with `sync: false` in `render.yaml`):

| Variable | Value |
|---|---|
| `GOOGLE_CLIENT_ID` | Your Google OAuth Client ID |
| `GOOGLE_CLIENT_SECRET` | Your Google OAuth Client secret |
| `GOOGLE_REDIRECT_URI` | `https://trippartner-8h1p.onrender.com/api/auth/google/callback` |

Restart/redeploy the Render service after saving.

> **Fallback behavior when not configured:** If any of the 3 variables above is missing, `GET /api/auth/providers` returns `{ "google": { "enabled": false } }`. The "Continue with Google" button shows a disabled state with a friendly message, and email/password registration & login continue to work normally.

---

## 3. Architecture & Security Guarantees

| Control | Implementation |
|---|---|
| **Flow** | Server-side OAuth 2.0 Authorization Code Flow (`response_type=code`) via top-level redirect (mobile-friendly, no popup blockers, no third-party JS scripts). |
| **PKCE (`S256`)** | Fresh 32-byte random `code_verifier` + SHA-256 `code_challenge` per request (`server/auth/googleOAuth.js`). |
| **`state` & `nonce`** | Fresh 32-byte random values stored in a short-lived (`10 min`) signed `HS256` `HttpOnly; Secure (prod); SameSite=Lax; Path=/api/auth/google` cookie (`trip_oauth`), cleared immediately on callback. Compared with `crypto.timingSafeEqual`. |
| **ID Token Verification** | Verified server-side using `jose` (`jwtVerify` + Google's official JWKS `https://www.googleapis.com/oauth2/v3/certs`), strictly validating `RS256` signature, `iss`, `aud === GOOGLE_CLIENT_ID`, `exp`, `nonce`, non-empty `sub`, valid `email`, and **`email_verified === true`**. |
| **Identity Storage** | Additive migration `server/db/migrations/006_google_auth.sql` creates `auth_identities` with `UNIQUE(provider, provider_user_id)` and `UNIQUE(user_id, provider)` (SQLite & Turso compatible, zero table rebuilds, zero data loss). |
| **Passwordless New Google Users** | Stores non-verifiable sentinel `!google_oauth_only` in `users.password_hash` (strictly rejected by `verifyPassword`, which requires `scrypt$...`). |
| **No Pre-Account Takeover** | If a Google email matches an existing password-based account that is **not** linked yet, TripPartner **refuses automatic merging** and redirects to `/login?auth_error=google_account_exists`. Linking requires signing in with the existing password AND confirming `currentPassword` on `/profile` (`POST /api/auth/google/link/prepare` — requires auth, exact `Origin`, and CSRF). |
| **Session & Trip Continuity** | Reuses existing `sessions` table, `15m` `HS256` access cookie, `30d` rotating refresh cookie (with reuse detection), CSRF double-submit cookie, and rate limiting. Pending itineraries saved in `sessionStorage` survive the Google redirect and resume automatically on `/`. |
| **Safe Unlinking** | `DELETE /api/auth/google/link` prevents Google-only users (`hasPassword === false`) from unlinking their only sign-in method. |
| **Open-Redirect Prevention** | `next` parameter is strictly validated by `sanitizeRelativePath()` (internal single-slash paths only; rejects `//`, `\`, control characters, and `/api/*`). |
| **CSP / Headers** | **No CSP weakening needed** — `script-src 'self'` remains strict because no Google JS SDK is loaded. `form-action 'self' https://accounts.google.com` and `Cross-Origin-Opener-Policy: same-origin-allow-popups` were already configured. |
| **Rate Limiting** | `/api/auth/google/start` and `/api/auth/google/callback` share the bounded sliding-window limiter (`30 / 15 min` per IP). |

---

## 4. Files Added & Modified

- **New:**
  - `server/db/migrations/006_google_auth.sql`
  - `server/auth/googleOAuth.js`
  - `server/googleAuth.test.js`
  - `src/auth/GoogleAuthButton.jsx`
  - `src/auth/oauthMessages.js`
  - `GOOGLE_AUTH_SETUP.md`
- **Modified:**
  - `server/db/sqlite.js`, `server/db/libsql.js` (`identities` repository + `createWithIdentityAndSession`)
  - `server/routes/auth.js` (`/providers`, `/google/start`, `/google/callback`, `/google/link/prepare`, `/google/link`, `hasPassword` & `linkedProviders` on user payloads)
  - `server/app.js` (forwards optional `googleOAuth` config)
  - `src/auth/AuthContext.jsx`, `src/auth/LoginPage.jsx`, `src/auth/SignupPage.jsx`, `src/auth/ProfilePage.jsx`
  - `server/.env.example`, `render.yaml`

---

## 5. Manual Configuration Required From You

1. Complete Section 1 in Google Cloud Console and obtain `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET`.
2. Add the 3 variables from Section 2 to **Render Dashboard → Environment** (and locally to `server/.env` if testing Google Sign-In on localhost).
3. Approve pushing these changes to `main` on GitHub.
4. Once deployed and credentials are set, test a real sign-in, cancel flow, existing-account conflict, and linking/unlinking from `/profile`.

---

## 6. Remaining Limitations

- **Forgot password & email verification** are intentionally deferred to the next phase (Brevo HTTPS API).
- **Setting a password on a Google-only account** is not yet exposed (will be naturally handled once forgot-password / set-password email verification is added).
- **Production Turso/Render Google Sign-In** cannot be tested end-to-end against real Google servers until you add your Google OAuth Client ID and Secret in Render.
