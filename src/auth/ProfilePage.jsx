import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { LogOut, Map, ShieldCheck, UserRound } from 'lucide-react'
import AuthLayout from './AuthLayout.jsx'
import { useAuth } from './useAuth.js'
import { API_BASE_URL } from '../apiBase.js'
import { getOAuthQueryMessage } from './oauthMessages.js'
import { StatusNotice } from '../components/ui/Primitives.jsx'

export default function ProfilePage() {
  const { user, signOut, updateProfile, prepareGoogleLink, unlinkGoogle } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const oauthNotice = getOAuthQueryMessage(location.search)
  const [name, setName] = useState(user.name)
  const email = user.email
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [googleEnabled, setGoogleEnabled] = useState(false)
  const [showLinkForm, setShowLinkForm] = useState(false)
  const [linkPassword, setLinkPassword] = useState('')
  const [linkBusy, setLinkBusy] = useState(false)
  const [linkMessage, setLinkMessage] = useState('')
  const [linkError, setLinkError] = useState('')
  const googleLinked = Array.isArray(user.linkedProviders) && user.linkedProviders.includes('google')
  const hasPassword = user.hasPassword !== false

  useEffect(() => {
    let active = true
    fetch(`${API_BASE_URL}/api/auth/providers`, { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return
        setGoogleEnabled(Boolean(data?.google?.enabled))
      })
      .catch(() => {
        if (!active) return
        setGoogleEnabled(false)
      })
    return () => { active = false }
  }, [])

  const handleLinkGoogle = async (event) => {
    event.preventDefault()
    setLinkError('')
    setLinkMessage('')
    if (!linkPassword) {
      setLinkError('Enter your current password to confirm account ownership.')
      return
    }
    setLinkBusy(true)
    try {
      const { authorizeUrl } = await prepareGoogleLink(linkPassword)
      setLinkPassword('')
      window.location.assign(authorizeUrl)
    } catch (requestError) {
      setLinkError(requestError.message)
      setLinkBusy(false)
    }
  }

  const handleUnlinkGoogle = async () => {
    setLinkError('')
    setLinkMessage('')
    setLinkBusy(true)
    try {
      const data = await unlinkGoogle()
      setLinkMessage(data.message || 'Google account unlinked.')
    } catch (requestError) {
      setLinkError(requestError.message)
    } finally {
      setLinkBusy(false)
    }
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setMessage('')
    setError('')
    setSubmitting(true)

    try {
      const updatedUser = await updateProfile({ name })
      setName(updatedUser.name)
      setMessage('Your profile has been updated.')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSubmitting(false)
    }
  }

  const handleSignOut = async () => {
    setError('')
    setSubmitting(true)
    try {
      await signOut()
      navigate('/', { replace: true })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout
      eyebrow="Explorer profile"
      title="Your profile"
      description="Keep your TripPartner account details up to date."
      heroDestination="Hampi"
      heroState="Karnataka"
      heroQuote="Every saved trip, ready when you are."
    >
      <div className="mb-6 flex items-center gap-3 rounded-2xl border border-[#334155] bg-[#10192B] p-3.5">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#FF9F43]/15 text-[#FF9F43]">
          <UserRound className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="truncate font-display text-sm font-bold text-[#F1F5F9]">{user.name}</p>
          <p className="truncate text-xs text-[#94A3B8]">{user.email}</p>
        </div>
      </div>

      <form className="space-y-5" onSubmit={handleSubmit} noValidate>
        {oauthNotice && (
          <StatusNotice tone={oauthNotice.tone}>{oauthNotice.text}</StatusNotice>
        )}
        {message && (
          <StatusNotice tone="success">{message}</StatusNotice>
        )}
        {error && (
          <StatusNotice tone="error">{error}</StatusNotice>
        )}
        <div>
          <label htmlFor="profile-name" className="mb-1.5 block text-sm font-semibold text-[#F1F5F9]">
            Name
          </label>
          <input
            id="profile-name"
            autoComplete="name"
            maxLength={80}
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="h-12 w-full rounded-xl border border-[#334155] bg-[#0B1120] px-4 text-[#F1F5F9]
            outline-none transition focus:border-[#FF9F43] focus:ring-4 focus:ring-[#FF9F43]/15"
          />
        </div>
        <div>
          <label htmlFor="profile-email" className="mb-1.5 block text-sm font-semibold text-[#F1F5F9]">
            Email address
          </label>
          <input
            id="profile-email"
            type="email"
            autoComplete="email"
            value={email}
            readOnly
            aria-readonly="true"
            className="h-12 w-full cursor-not-allowed rounded-xl border border-[#334155]/70 bg-[#0B1120]/60 px-4 text-[#94A3B8]
            outline-none"
          />
          <p className="mt-1.5 text-xs text-[#94A3B8]">
            Email changes are temporarily disabled until email verification is enabled.
          </p>
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="tp-btn-press w-full rounded-xl bg-[#FF9F43] py-3.5 text-sm font-bold text-[#0B1120]
          shadow-lg shadow-[#FF9F43]/15 hover:bg-[#FFB366] disabled:cursor-wait disabled:opacity-60"
        >
          {submitting ? 'Saving…' : 'Save profile'}
        </button>
      </form>

      <section className="mt-6 rounded-2xl border border-[#334155] bg-[#10192B] p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 font-display text-sm font-bold text-[#F1F5F9]">
              <ShieldCheck className="h-4 w-4 text-[#38BDF8]" aria-hidden="true" />
              Connected accounts
            </h2>
            <p className="mt-1 text-xs leading-5 text-[#94A3B8]">
              {googleLinked
                ? hasPassword
                  ? 'Google Sign-In is linked to this account.'
                  : 'You sign in with Google (passwordless account).'
                : googleEnabled
                  ? 'Link your Google account after confirming your password.'
                  : 'Google Sign-In is not currently configured on this server.'}
            </p>
          </div>
          <span
            className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
              googleLinked
                ? 'border-[#4ADE80]/35 bg-[#4ADE80]/10 text-[#4ADE80]'
                : 'border-[#334155] bg-[#172337] text-[#94A3B8]'
            }`}
          >
            {googleLinked ? 'Google linked' : 'Email only'}
          </span>
        </div>

        {linkMessage && (
          <StatusNotice tone="success" className="mt-3 text-xs">{linkMessage}</StatusNotice>
        )}
        {linkError && (
          <StatusNotice tone="error" className="mt-3 text-xs">{linkError}</StatusNotice>
        )}

        {googleLinked && hasPassword && (
          <button
            type="button"
            disabled={linkBusy}
            onClick={handleUnlinkGoogle}
            className="mt-3 inline-flex w-full items-center justify-center rounded-xl border border-[#334155]
            bg-[#172337] px-3.5 py-2 text-xs font-semibold text-[#F1F5F9] transition hover:border-[#FB7185]/40
            hover:bg-[#FB7185]/10 hover:text-[#FB7185] disabled:opacity-60"
          >
            {linkBusy ? 'Unlinking…' : 'Unlink Google account'}
          </button>
        )}

        {!googleLinked && hasPassword && googleEnabled && (
          showLinkForm ? (
            <form className="mt-3 space-y-2.5" onSubmit={handleLinkGoogle} noValidate>
              <label htmlFor="link-google-password" className="block text-xs font-semibold text-[#F1F5F9]">
                Confirm current password
              </label>
              <input
                id="link-google-password"
                type="password"
                autoComplete="current-password"
                required
                value={linkPassword}
                onChange={(event) => setLinkPassword(event.target.value)}
                placeholder="Enter your current password"
                className="h-10 w-full rounded-xl border border-[#334155] bg-[#0B1120] px-3 text-sm text-[#F1F5F9]
                placeholder:text-[#64748B] outline-none transition focus:border-[#FF9F43] focus:ring-2 focus:ring-[#FF9F43]/15"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={linkBusy}
                  className="tp-btn-press flex-1 rounded-xl bg-[#38BDF8] px-3 py-2 text-xs font-bold text-[#0B1120]
                  hover:bg-[#7DD3FC] disabled:opacity-60"
                >
                  {linkBusy ? 'Redirecting…' : 'Verify & continue to Google'}
                </button>
                <button
                  type="button"
                  disabled={linkBusy}
                  onClick={() => {
                    setShowLinkForm(false)
                    setLinkPassword('')
                    setLinkError('')
                  }}
                  className="rounded-xl border border-[#334155] px-3 py-2 text-xs font-semibold text-[#94A3B8]
                  hover:text-[#F1F5F9]"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                setShowLinkForm(true)
                setLinkError('')
                setLinkMessage('')
              }}
              className="mt-3 inline-flex w-full items-center justify-center rounded-xl border border-[#38BDF8]/35
              bg-[#38BDF8]/10 px-3.5 py-2 text-xs font-semibold text-[#38BDF8] transition hover:bg-[#38BDF8]/20"
            >
              Link Google account
            </button>
          )
        )}
      </section>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <Link
          to="/my-trips"
          className="tp-btn-press inline-flex items-center justify-center gap-2 rounded-xl border border-[#38BDF8]/35
          bg-[#38BDF8]/10 px-4 py-3 text-sm font-semibold text-[#38BDF8] hover:bg-[#38BDF8]/15"
        >
          <Map className="h-4 w-4" aria-hidden="true" />
          View My Trips
        </Link>
        <button
          type="button"
          disabled={submitting}
          onClick={handleSignOut}
          className="tp-btn-press inline-flex items-center justify-center gap-2 rounded-xl border border-[#334155]
          bg-[#10192B] px-4 py-3 text-sm font-semibold text-[#F1F5F9] hover:border-[#FB7185]/40
          hover:bg-[#FB7185]/10 hover:text-[#FB7185] disabled:opacity-60"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Sign out
        </button>
      </div>
    </AuthLayout>
  )
}
