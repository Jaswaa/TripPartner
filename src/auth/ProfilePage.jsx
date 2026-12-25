import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { LogOut, Map, UserRound } from 'lucide-react'
import AuthLayout from './AuthLayout.jsx'
import { useAuth } from './useAuth.js'
import { StatusNotice } from '../components/ui/Primitives.jsx'

export default function ProfilePage() {
  const { user, signOut, updateProfile } = useAuth()
  const navigate = useNavigate()
  const [name, setName] = useState(user.name)
  const [email, setEmail] = useState(user.email)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (event) => {
    event.preventDefault()
    setMessage('')
    setError('')
    setSubmitting(true)

    try {
      const updatedUser = await updateProfile({ name, email })
      setName(updatedUser.name)
      setEmail(updatedUser.email)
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
            maxLength={254}
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="h-12 w-full rounded-xl border border-[#334155] bg-[#0B1120] px-4 text-[#F1F5F9]
            outline-none transition focus:border-[#FF9F43] focus:ring-4 focus:ring-[#FF9F43]/15"
          />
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
