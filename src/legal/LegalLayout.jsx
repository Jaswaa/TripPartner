import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { useAuth } from '../auth/useAuth.js'
import BrandMark from '../components/ui/BrandMark.jsx'

export default function LegalLayout({ eyebrow, title, subtitle, lastUpdated, children }) {
  const { user } = useAuth()

  return (
    <div className="flex min-h-screen flex-col bg-[#0B1120] text-[#F1F5F9]">
      <header className="sticky top-0 z-30 border-b border-[#334155]/70 bg-[#0B1120]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3.5 sm:px-8 sm:py-4">
          <Link
            to="/"
            className="shrink-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9F43]"
          >
            <BrandMark size="sm" />
          </Link>
          <nav className="flex shrink-0 items-center gap-2 sm:gap-3" aria-label="Legal page navigation">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium text-[#94A3B8] transition hover:text-[#F1F5F9] sm:text-sm"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Home
            </Link>
            {user ? (
              <Link
                to="/profile"
                className="whitespace-nowrap rounded-full border border-[#334155] bg-[#172337] px-3 py-1.5 text-xs font-semibold text-[#F1F5F9] transition hover:border-[#FF9F43]/50 hover:text-[#FF9F43] sm:px-3.5 sm:py-2 sm:text-sm"
              >
                Profile
              </Link>
            ) : (
              <Link
                to="/login"
                className="whitespace-nowrap rounded-full border border-[#334155] bg-[#172337] px-3 py-1.5 text-xs font-semibold text-[#F1F5F9] transition hover:border-[#FF9F43]/50 hover:text-[#FF9F43] sm:px-3.5 sm:py-2 sm:text-sm"
              >
                Sign in
              </Link>
            )}
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-8 sm:py-12">
        <article className="rounded-3xl border border-[#334155] bg-[#172337] p-6 shadow-2xl shadow-black/35 sm:p-10">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#FF9F43]">
            {eyebrow}
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#F1F5F9] sm:text-4xl">
            {title}
          </h1>
          <p className="mt-3 text-sm leading-6 text-[#94A3B8] sm:text-base">
            {subtitle}
          </p>
          <p className="mt-4 inline-flex items-center rounded-full border border-[#334155] bg-[#0B1120]/70 px-3 py-1 text-xs font-medium text-[#CBD5E1]">
            Last updated: {lastUpdated}
          </p>

          <div className="mt-8 space-y-8 border-t border-[#334155]/70 pt-8 text-sm leading-7 text-[#CBD5E1]">
            {children}
          </div>
        </article>
      </main>

      <footer className="border-t border-[#334155]/70 bg-[#10192B]">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-4 px-5 py-6 text-center sm:flex-row sm:px-8 sm:text-left">
          <p className="text-xs text-[#64748B]">TripPartner · Thoughtful AI travel planning for India.</p>
          <div className="flex flex-wrap items-center justify-center gap-5 text-xs text-[#94A3B8]">
            <Link to="/" className="transition hover:text-[#F1F5F9]">Home</Link>
            <Link to="/privacy-policy" className="transition hover:text-[#F1F5F9]">Privacy Policy</Link>
            <Link to="/terms-of-service" className="transition hover:text-[#F1F5F9]">Terms of Service</Link>
            <Link to="/login" className="transition hover:text-[#F1F5F9]">Sign in</Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
