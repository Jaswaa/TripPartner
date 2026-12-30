import { Link } from 'react-router-dom'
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

export default function TermsOfServicePage() {
  return (
    <LegalLayout
      eyebrow="Legal Terms"
      title="Terms of Service"
      subtitle="The terms governing your use of TripPartner, including AI-generated itinerary limitations, estimated travel costs, and account responsibilities."
      lastUpdated="December 30, 2026"
    >
      <Section title="1. Acceptance of Terms">
        <p>
          By accessing or using TripPartner (<span className="font-mono text-xs text-[#38BDF8]">https://trippartner-8h1p.onrender.com</span>), you agree to these Terms of Service and our{' '}
          <Link to="/privacy-policy" className="font-semibold text-[#FF9F43] underline-offset-4 hover:underline">
            Privacy Policy
          </Link>
          . If you do not agree, please discontinue use of the service.
        </p>
      </Section>

      <Section title="2. Description of Service">
        <p>
          TripPartner provides AI-assisted travel discovery and itinerary planning focused on India, saved trip management, group traveller and expense tracking, client-side PDF exports, and an AI travel assistant. TripPartner is a planning tool—it is <strong>not</strong> a travel agency, booking platform, payment processor, or licensed financial advisor.
        </p>
      </Section>

      <Section title="3. Accounts &amp; Security">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>You may create an account using email and password (12–128 characters) or via Google Sign-In.</li>
          <li>You are responsible for maintaining the confidentiality of your credentials and for all activity conducted under your account.</li>
          <li>Do not share accounts or submit inaccurate information intended to impersonate others.</li>
          <li>If you suspect unauthorized access, reset your password immediately (or revoke sessions via &ldquo;Sign out from all devices&rdquo; on your Profile page).</li>
        </ul>
      </Section>

      <Section title="4. AI-Generated Itinerary Limitations">
        <div className="rounded-2xl border border-[#FF9F43]/35 bg-[#FF9F43]/10 p-4 text-[#FDE68A]">
          <p className="font-semibold text-[#F1F5F9]">Important AI Notice</p>
          <p className="mt-1 text-xs leading-6 text-[#CBD5E1]">
            Destination recommendations, day-by-day itineraries, activity schedules, and AI Travel Assistant replies are generated using Google Gemini. AI outputs can be inaccurate, incomplete, outdated, or unsuitable for specific conditions.
          </p>
        </div>
        <p>
          Before booking transport, accommodations, or tickets—or departing on any trip—you must independently verify:
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Attraction opening hours, closure days, seasonal accessibility, and entry fees.</li>
          <li>Road conditions, travel times, transit schedules, and local weather or safety advisories.</li>
          <li>Required permits, visas, ID proofs, dress codes, and regional travel restrictions.</li>
          <li>Medical, accessibility, dietary, or family-specific suitability for every destination and activity.</li>
        </ul>
      </Section>

      <Section title="5. Estimated Travel Costs &amp; Group Expenses">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong className="text-[#F1F5F9]">Estimates Only:</strong> All budgets, activity costs, accommodation ranges, transport figures, and trip totals displayed in generated itineraries or PDFs are <strong>rough informational estimates only</strong>. Actual prices vary by season, availability, group size, operator, and taxes. TripPartner does not provide live fare quotes or price guarantees.
          </li>
          <li>
            <strong className="text-[#F1F5F9]">Group Manager Tool:</strong> The group expense and settlement tracker performs arithmetic calculations solely on amounts you manually enter (using integer-paise precision). TripPartner does <strong>not</strong> process real payments, transfer funds, hold deposits, or resolve financial disputes among travellers.
          </li>
        </ul>
      </Section>

      <Section title="6. Acceptable Use">
        <p>You agree not to:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Attempt to bypass authentication, CSRF, rate-limiting, or authorization controls, or access another user&apos;s trips or data.</li>
          <li>Use automated scripts, bots, or excessive requests to abuse itinerary generation, AI chat, or password reset email endpoints.</li>
          <li>Submit unlawful, harassing, malicious, or infringing content in trip fields, notes, or assistant chats.</li>
          <li>Interfere with, probe, or disrupt the hosting infrastructure, database, or third-party APIs used by TripPartner.</li>
        </ul>
      </Section>

      <Section title="7. Third-Party Content &amp; External Links">
        <p>
          TripPartner displays destination photos fetched from Wikipedia and Wikimedia Commons under their respective open licenses and attributions, and includes outbound links such as Google Maps directions. Third-party websites, maps, and services are governed by their own terms and privacy policies; TripPartner is not responsible for their availability or content.
        </p>
      </Section>

      <Section title="8. Service Availability &amp; Free-Tier Constraints">
        <p>
          TripPartner currently runs on free-tier hosting and third-party API quotas (including Render, Turso, Google Gemini, and Brevo). We provide the service &ldquo;as is&rdquo; and &ldquo;as available&rdquo; without any uptime SLA. You may experience brief wake-up delays (cold starts), rate limits, temporary maintenance windows, or feature changes without prior notice.
        </p>
      </Section>

      <Section title="9. Intellectual Property &amp; User Data">
        <p>
          TripPartner&apos;s source code, branding, UI design, and documentation remain the property of the TripPartner maintainer. You retain responsibility for the trip details and group records you enter into your account, and grant TripPartner permission to store and process them solely to provide the service to you.
        </p>
      </Section>

      <Section title="10. Suspension, Termination &amp; Deletion">
        <p>
          We reserve the right to suspend or restrict accounts that violate these terms or threaten the security or availability of the service. You may stop using TripPartner at any time and request account deletion as described in our{' '}
          <Link to="/privacy-policy" className="font-semibold text-[#FF9F43] underline-offset-4 hover:underline">
            Privacy Policy
          </Link>
          .
        </p>
      </Section>

      <Section title="11. Disclaimer of Warranties &amp; Limitation of Liability">
        <p>
          To the maximum extent permitted by applicable law, TripPartner disclaims all warranties, express or implied, including fitness for a particular purpose, accuracy, and non-infringement. TripPartner and its maintainer shall not be liable for any indirect, incidental, special, consequential, or travel-related losses—including missed bookings, unexpected costs, cancellations, route disruptions, or personal injury—arising from reliance on AI-generated itineraries, cost estimates, or service unavailability.
        </p>
      </Section>

      <Section title="12. Changes to These Terms">
        <p>
          We may update these Terms of Service from time to time. Changes become effective when posted at this URL with an updated &ldquo;Last updated&rdquo; date. Continued use of TripPartner after changes are posted constitutes acceptance of the revised terms.
        </p>
      </Section>
    </LegalLayout>
  )
}
