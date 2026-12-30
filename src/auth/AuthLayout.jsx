import { Link } from 'react-router-dom'
import { Compass } from 'lucide-react'
import { useAuth } from './useAuth.js'
import BrandMark from '../components/ui/BrandMark.jsx'
import DestinationImage from '../DestinationImage.jsx'
import { cancelPendingItinerary } from '../pendingItinerary.js'

export default function AuthLayout({
  title,
  description,
  eyebrow = 'Your next journey',
  heroDestination = 'Kashmir',
  heroState = 'Jammu and Kashmir',
  heroQuote = 'Curated routes, realistic schedules, and shared group budgets — crafted around India.',
  wide = false,
  children,
}) {
  const { user } = useAuth()

  if (wide) {
    return (
      <div className="flex min-h-screen flex-col bg-[#0B1120] text-[#F1F5F9]">
        <header className="sticky top-0 z-30 border-b border-[#334155]/70 bg-[#0B1120]/85 backdrop-blur-md">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-3.5 sm:gap-4 sm:px-8 sm:py-4">
            <Link to="/" onClick={cancelPendingItinerary} className="shrink-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9F43]">
              <BrandMark size="sm" />
            </Link>
            <nav className="flex shrink-0 items-center gap-1 sm:gap-3" aria-label="Account navigation">
              <Link
                to="/"
                className="hidden whitespace-nowrap rounded-full px-3 py-2 text-sm font-medium text-[#94A3B8] transition hover:text-[#F1F5F9] sm:inline-flex"
              >
                Home
              </Link>
              <Link
                to="/my-trips"
                className="whitespace-nowrap rounded-full px-2.5 py-2 text-xs font-medium text-[#94A3B8] transition hover:text-[#F1F5F9] sm:px-3 sm:text-sm"
              >
                My Trips
              </Link>
              {user && (
                <Link
                  to="/profile"
                  className="whitespace-nowrap rounded-full border border-[#334155] bg-[#172337] px-3 py-1.5 text-xs font-semibold text-[#F1F5F9] transition hover:border-[#FF9F43]/50 hover:text-[#FF9F43] sm:px-3.5 sm:py-2 sm:text-sm"
                >
                  Profile
                </Link>
              )}
            </nav>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-5 py-8 sm:px-8 sm:py-12">
          <div className="mb-8">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#FF9F43]">
              {eyebrow}
            </p>
            <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#F1F5F9] sm:text-4xl">
              {title}
            </h1>
            {description && (
              <p className="mt-2 max-w-2xl text-sm leading-6 text-[#94A3B8] sm:text-base">
                {description}
              </p>
            )}
          </div>
          {children}
        </main>

        <footer className="border-t border-[#334155]/60 py-6 text-center text-xs text-[#64748B]">
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-center gap-2 px-5 sm:flex-row sm:gap-5">
            <span>TripPartner · Thoughtful travel planning across India.</span>
            <div className="flex items-center gap-4 text-[#94A3B8]">
              <Link to="/privacy-policy" className="transition hover:text-[#F1F5F9]">Privacy Policy</Link>
              <Link to="/terms-of-service" className="transition hover:text-[#F1F5F9]">Terms of Service</Link>
            </div>
          </div>
        </footer>
      </div>
    )
  }

  return (
    <div className="grid min-h-screen bg-[#0B1120] text-[#F1F5F9] lg:grid-cols-[1.08fr_0.92fr]">
      {/* Scenic desktop panel */}
      <aside className="relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-between lg:p-12">
        <DestinationImage
          name={heroDestination}
          state={heroState}
          eager
          showAttribution
          attributionPosition="bottom-right"
          overlayClassName="bg-gradient-to-t from-[#0B1120] via-[#0B1120]/55 to-[#0B1120]/35"
          className="absolute inset-0 h-full w-full"
        />
        <Link to="/" onClick={cancelPendingItinerary} className="relative z-10 inline-flex w-fit rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9F43]">
          <BrandMark showTag />
        </Link>

        <div className="relative z-10 max-w-lg pb-8">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-[#0B1120]/55 px-3 py-1.5 text-xs font-semibold text-[#F1F5F9] backdrop-blur-sm">
            <Compass className="h-3.5 w-3.5 text-[#FF9F43]" aria-hidden="true" />
            Featured backdrop · {heroDestination}
          </span>
          <p className="mt-5 font-display text-3xl font-bold leading-tight tracking-tight text-[#F1F5F9]">
            {heroQuote}
          </p>
          <p className="mt-3 text-sm leading-6 text-[#94A3B8]">
            Save itineraries, track group expenses in integer-paise accuracy, export clean PDFs, and chat with TripPartner AI.
          </p>
        </div>
      </aside>

      {/* Form column */}
      <main className="relative flex flex-col justify-between px-5 py-8 sm:px-8 lg:px-14 lg:py-12">
        <div className="lg:hidden">
          <Link to="/" onClick={cancelPendingItinerary} className="inline-flex rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9F43]">
            <BrandMark size="sm" />
          </Link>
        </div>

        <section className="mx-auto my-auto w-full max-w-md py-10">
          <div className="tp-animate-scale-in rounded-3xl border border-[#334155] bg-[#172337] p-6 shadow-2xl shadow-black/40 sm:p-9">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#FF9F43]">
              {eyebrow}
            </p>
            <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#F1F5F9]">
              {title}
            </h1>
            <p className="mt-2 text-sm leading-6 text-[#94A3B8]">{description}</p>
            <div className="mt-7">{children}</div>
          </div>
        </section>

        <footer className="flex flex-col items-center gap-2 text-center text-xs text-[#64748B]">
          <span>Your journey, thoughtfully planned.</span>
          <div className="flex items-center gap-4 text-[#94A3B8]">
            <Link to="/privacy-policy" className="transition hover:text-[#F1F5F9]">Privacy Policy</Link>
            <Link to="/terms-of-service" className="transition hover:text-[#F1F5F9]">Terms of Service</Link>
          </div>
        </footer>
      </main>
    </div>
  )
}
