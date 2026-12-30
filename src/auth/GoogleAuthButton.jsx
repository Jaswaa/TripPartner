import { useEffect, useState } from 'react'
import { API_BASE_URL } from '../apiBase.js'
import { readPendingItinerary } from '../pendingItinerary.js'

const GoogleMark = () => (
  <svg
    className="h-5 w-5 shrink-0"
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3h3.86c2.26-2.09 3.56-5.17 3.56-8.87Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A12 12 0 0 0 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.27 14.29a7.2 7.2 0 0 1 0-4.58V6.62H1.29a12 12 0 0 0 0 10.76l3.98-3.09Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96Z"
    />
  </svg>
)

const resolveSafeNextPath = (locationState) => {
  const fromPath = locationState?.from?.pathname
  if (typeof fromPath === 'string' && fromPath.startsWith('/') && !fromPath.startsWith('//')) {
    return fromPath
  }
  return readPendingItinerary() ? '/' : '/profile'
}

export default function GoogleAuthButton({ locationState, label = 'Continue with Google' }) {
  const [providerState, setProviderState] = useState('loading')
  const [redirecting, setRedirecting] = useState(false)

  useEffect(() => {
    let active = true
    fetch(`${API_BASE_URL}/api/auth/providers`, { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return
        setProviderState(data?.google?.enabled ? 'enabled' : 'disabled')
      })
      .catch(() => {
        if (!active) return
        setProviderState('disabled')
      })
    return () => { active = false }
  }, [])

  const handleClick = () => {
    if (providerState !== 'enabled' || redirecting) return
    setRedirecting(true)
    const nextPath = resolveSafeNextPath(locationState)
    const startUrl = `${API_BASE_URL}/api/auth/google/start?next=${encodeURIComponent(nextPath)}`
    window.location.assign(startUrl)
  }

  return (
    <div className="mb-5">
      <button
        type="button"
        onClick={handleClick}
        disabled={providerState !== 'enabled' || redirecting}
        className="tp-btn-press flex w-full items-center justify-center gap-3 rounded-xl border border-[#334155]
        bg-[#10192B] px-4 py-3 text-sm font-semibold text-[#F1F5F9] transition hover:border-[#38BDF8]/50
        hover:bg-[#1E293B] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2
        focus-visible:outline-[#FF9F43] disabled:cursor-not-allowed disabled:opacity-55"
      >
        <GoogleMark />
        <span>
          {redirecting
            ? 'Redirecting to Google…'
            : providerState === 'loading'
              ? 'Checking Google Sign-In…'
              : label}
        </span>
      </button>

      {providerState === 'disabled' && (
        <p className="mt-2 text-center text-xs text-[#94A3B8]">
          Google Sign-In is currently unavailable. Please use email and password below.
        </p>
      )}

      <div className="mt-5 flex items-center gap-3" aria-hidden="true">
        <span className="h-px flex-1 bg-[#334155]/80" />
        <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#64748B]">
          or with email
        </span>
        <span className="h-px flex-1 bg-[#334155]/80" />
      </div>
    </div>
  )
}
