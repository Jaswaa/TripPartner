import LegalLayout from './LegalLayout.jsx'

function Section({ title, children }) {
  return (
    <section className="space-y-3">
      <h2 className="font-display text-xl font-bold tracking-tight text-[#F1F5F9]">
        {title}
      </h2>
      {children}
    </section>
  )
}

export default function PrivacyPolicyPage() {
  return (
    <LegalLayout
      eyebrow="Legal & Privacy"
      title="Privacy Policy"
      subtitle="How TripPartner collects, uses, stores, and protects information when you plan trips, manage group expenses, or sign in with email or Google."
      lastUpdated="December 30, 2026"
    >
      <Section title="1. Overview">
        <p>
          TripPartner (&ldquo;we&rdquo;, &ldquo;our&rdquo;, or &ldquo;the app&rdquo;) is an AI-assisted travel planning web application hosted at{' '}
          <span className="font-mono text-xs text-[#38BDF8]">https://trippartner-8h1p.onrender.com</span>.
          This Privacy Policy describes the actual data practices implemented in the application. We do not sell personal information and do not run third-party advertising trackers.
        </p>
      </Section>

      <Section title="2. Information We Collect">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong className="text-[#F1F5F9]">Account Information:</strong> Your display name, normalized email address, account creation/update timestamps, and either a salted <code className="rounded bg-[#0B1120] px-1.5 py-0.5 text-xs text-[#38BDF8]">scrypt</code> password hash (for email/password accounts) or a non-verifiable marker (for Google-only accounts).
          </li>
          <li>
            <strong className="text-[#F1F5F9]">Google Sign-In Identity Data:</strong> If you choose to sign in with or link Google, we store your provider name (<code className="rounded bg-[#0B1120] px-1.5 py-0.5 text-xs text-[#38BDF8]">google</code>), Google account subject identifier (<code className="rounded bg-[#0B1120] px-1.5 py-0.5 text-xs text-[#38BDF8]">sub</code>), verified email address, and link timestamp.
          </li>
          <li>
            <strong className="text-[#F1F5F9]">Saved Trips &amp; Itineraries:</strong> Departure location, destination(s), traveller count, trip duration, budget, budget type, generated itinerary JSON, AI model identifier, and timestamps.
          </li>
          <li>
            <strong className="text-[#F1F5F9]">Group Manager Records:</strong> Traveller names, optional pickup locations and times, expense titles/categories/notes/amounts (stored in integer paise), split shares, and payment records you enter for your trips.
          </li>
          <li>
            <strong className="text-[#F1F5F9]">AI Travel Assistant Messages:</strong> Messages and bounded conversation history you submit in the trip assistant, paired with the selected trip&apos;s stored context so the assistant can answer questions about that trip.
          </li>
          <li>
            <strong className="text-[#F1F5F9]">Security &amp; Operational Data:</strong> Session IDs, SHA-256 hashed refresh tokens, SHA-256 hashed password reset tokens (never raw tokens), SHA-256 hashed client IP addresses on password reset requests (used for abuse mitigation), expiry/revocation timestamps, and basic API timing/status logs.
          </li>
        </ul>
      </Section>

      <Section title="3. Google OAuth &amp; Limited Use">
        <p>
          TripPartner uses Google&apos;s standard OpenID Connect (OIDC) Authorization Code Flow with PKCE (<code className="rounded bg-[#0B1120] px-1.5 py-0.5 text-xs text-[#38BDF8]">S256</code>), <code className="rounded bg-[#0B1120] px-1.5 py-0.5 text-xs text-[#38BDF8]">state</code>, and <code className="rounded bg-[#0B1120] px-1.5 py-0.5 text-xs text-[#38BDF8]">nonce</code> verification. We request only these basic non-sensitive scopes:
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li><code className="rounded bg-[#0B1120] px-1.5 py-0.5 text-xs text-[#38BDF8]">openid</code> — verifies your Google identity via signed ID token.</li>
          <li><code className="rounded bg-[#0B1120] px-1.5 py-0.5 text-xs text-[#38BDF8]">email</code> — verifies your email address (<code className="rounded bg-[#0B1120] px-1.5 py-0.5 text-xs text-[#38BDF8]">email_verified</code> must be true).</li>
          <li><code className="rounded bg-[#0B1120] px-1.5 py-0.5 text-xs text-[#38BDF8]">profile</code> — pre-fills your display name when creating a new account.</li>
        </ul>
        <p>
          We do <strong>not</strong> access Gmail, Google Drive, Contacts, Calendar, or any other restricted Google data, and we do <strong>not</strong> store Google OAuth access tokens or refresh tokens. To prevent account takeover, TripPartner never automatically merges a Google sign-in with an existing password-based account; linking requires signing in with your password and confirming it on your Profile page.
        </p>
        <p>
          TripPartner&apos;s use and transfer of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements: data is used solely to authenticate your account and display your profile inside TripPartner.
        </p>
      </Section>

      <Section title="4. Third-Party Services &amp; Infrastructure">
        <p>
          TripPartner relies on the following third-party services to operate. Each processes only the data required for its role:
        </p>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong className="text-[#F1F5F9]">Google Gemini API (<code className="rounded bg-[#0B1120] px-1.5 py-0.5 text-xs text-[#38BDF8]">@google/genai</code>):</strong> Processes destination recommendation prompts, itinerary inputs (departure city, destination, days, travellers, budget), and Trip Assistant messages alongside the relevant trip&apos;s context to generate responses.
          </li>
          <li>
            <strong className="text-[#F1F5F9]">Turso (libSQL Cloud Database):</strong> Stores production account records, linked OAuth identities, sessions, password reset token hashes, saved trips, and group manager data. Local development uses a local SQLite file instead of Turso.
          </li>
          <li>
            <strong className="text-[#F1F5F9]">Render:</strong> Hosts the TripPartner web server, static frontend bundle, and API endpoints over HTTPS. Render processes standard network request metadata (such as IP addresses and HTTP logs) to deliver and secure the service.
          </li>
          <li>
            <strong className="text-[#F1F5F9]">Brevo (HTTPS Transactional Email API):</strong> Receives recipient email addresses, display names, and message content solely to send password reset links or Google Sign-In reminders when requested via Forgot Password.
          </li>
          <li>
            <strong className="text-[#F1F5F9]">Wikipedia &amp; Wikimedia Commons APIs:</strong> Queried directly from your browser for destination imagery and attributions. No TripPartner account credentials or saved trip data are sent to Wikimedia.
          </li>
        </ul>
        <p>
          PDF itinerary exports are generated <strong>locally in your browser</strong> using <code className="rounded bg-[#0B1120] px-1.5 py-0.5 text-xs text-[#38BDF8]">pdfmake</code>; generated PDF files are not uploaded to our server.
        </p>
      </Section>

      <Section title="5. Cookies &amp; Browser Storage">
        <p>
          We use strictly necessary first-party cookies for authentication and security, plus minimal <code className="rounded bg-[#0B1120] px-1.5 py-0.5 text-xs text-[#38BDF8]">sessionStorage</code>:
        </p>
        <div className="overflow-x-auto rounded-xl border border-[#334155]">
          <table className="w-full min-w-[520px] border-collapse text-left text-xs">
            <thead className="bg-[#0B1120]/80 text-[#94A3B8]">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Name</th>
                <th className="px-4 py-2.5 font-semibold">Purpose</th>
                <th className="px-4 py-2.5 font-semibold">Lifetime</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#334155]/70">
              <tr>
                <td className="px-4 py-2.5 font-mono text-[#38BDF8]">trip_access</td>
                <td className="px-4 py-2.5">Signed <code className="text-[#F1F5F9]">HttpOnly</code> session JWT (<code className="text-[#F1F5F9]">Secure</code> in production, <code className="text-[#F1F5F9]">SameSite=Lax</code>).</td>
                <td className="px-4 py-2.5">15 minutes</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-mono text-[#38BDF8]">trip_refresh</td>
                <td className="px-4 py-2.5">Rotating <code className="text-[#F1F5F9]">HttpOnly</code> refresh token (<code className="text-[#F1F5F9]">Secure</code> in production, <code className="text-[#F1F5F9]">SameSite=Lax</code>).</td>
                <td className="px-4 py-2.5">30 days</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-mono text-[#38BDF8]">trip_csrf</td>
                <td className="px-4 py-2.5">Double-submit CSRF protection token for state-changing requests.</td>
                <td className="px-4 py-2.5">Browser session</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-mono text-[#38BDF8]">trip_oauth</td>
                <td className="px-4 py-2.5">Temporary signed <code className="text-[#F1F5F9]">HttpOnly</code> cookie holding PKCE verifier, <code className="text-[#F1F5F9]">state</code>, and <code className="text-[#F1F5F9]">nonce</code>.</td>
                <td className="px-4 py-2.5">10 min (cleared on callback)</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-mono text-[#38BDF8]">sessionStorage</td>
                <td className="px-4 py-2.5">Key <code className="text-[#F1F5F9]">trippartner.pending-itinerary.v1</code> preserves a draft trip request across login redirects.</td>
                <td className="px-4 py-2.5">Until cleared or tab closed</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          TripPartner does not use advertising cookies, cross-site tracking cookies, or third-party analytics scripts.
        </p>
      </Section>

      <Section title="6. Security Safeguards">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Passwords are hashed using <code className="rounded bg-[#0B1120] px-1.5 py-0.5 text-xs text-[#38BDF8]">scrypt</code> with random per-user salts.</li>
          <li>Refresh tokens and password reset tokens are stored exclusively as SHA-256 hashes; raw tokens are never stored or logged.</li>
          <li>Password reset links expire after 15 minutes, are single-use, prevent email enumeration, and revoke all existing sessions on completion.</li>
          <li>Requests are protected by exact Origin checks, CSRF tokens, sliding-window rate limits, HTTPS/HSTS in production, and a strict Content Security Policy.</li>
        </ul>
        <p>
          No online service can guarantee absolute security. Please use a unique, strong password (12–128 characters) and keep your account credentials private.
        </p>
      </Section>

      <Section title="7. Data Retention">
        <ul className="list-disc space-y-1.5 pl-5">
          <li><strong className="text-[#F1F5F9]">Accounts, Trips &amp; Group Data:</strong> Retained until you delete individual trips/records or request account deletion.</li>
          <li><strong className="text-[#F1F5F9]">Sessions:</strong> Expire after 30 days (or immediately on logout, password change, or password reset). Expired and revoked sessions are cleaned up on server startup.</li>
          <li><strong className="text-[#F1F5F9]">Password Reset Tokens:</strong> Expire after 15 minutes (or immediately when used or superseded). Expired and used tokens are cleaned up on server startup.</li>
          <li><strong className="text-[#F1F5F9]">OAuth State Cookie:</strong> Expires after 10 minutes and is cleared immediately on callback.</li>
        </ul>
      </Section>

      <Section title="8. Your Choices &amp; Account Deletion Requests">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>You can update your display name, change your password (for password-based accounts), sign out of all devices, and unlink Google (when a password is set) from your <strong>Profile</strong> page.</li>
          <li>Email address changes are currently disabled until email verification is introduced.</li>
          <li>You can delete saved trips, travellers, expenses, and payment records inside TripPartner.</li>
          <li>
            <strong className="text-[#F1F5F9]">Account Deletion:</strong> Self-service full account deletion is not currently available inside the app. To request permanent deletion of your account and associated data (which cascades to linked OAuth identities, sessions, reset tokens, trips, and group records), contact the app maintainer using the developer support email listed on TripPartner&apos;s Google OAuth consent screen or by opening a private request via the project maintainer listed on the TripPartner repository. Please send the request from the email address associated with your account so ownership can be verified.
          </li>
        </ul>
      </Section>

      <Section title="9. Updates to This Policy">
        <p>
          We may update this Privacy Policy as features evolve (for example, when email verification or self-service account deletion is added). Updated versions will be posted at this URL with a revised &ldquo;Last updated&rdquo; date.
        </p>
      </Section>
    </LegalLayout>
  )
}
