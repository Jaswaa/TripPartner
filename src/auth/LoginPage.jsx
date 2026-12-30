import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import AuthLayout from './AuthLayout.jsx'
import { useAuth } from './useAuth.js'
import PasswordField from './PasswordField.jsx'
import GoogleAuthButton from './GoogleAuthButton.jsx'
import { getOAuthQueryMessage } from './oauthMessages.js'
import { StatusNotice } from '../components/ui/Primitives.jsx'
import { cancelPendingItinerary, readPendingItinerary } from '../pendingItinerary.js'

export default function LoginPage() {
  const { signIn } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const oauthNotice = getOAuthQueryMessage(location.search)

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setFieldErrors({})
    setSubmitting(true)

    try {
      await signIn({ email, password })
      const destination = location.state?.from
        || (readPendingItinerary() ? '/' : '/profile')
      navigate(destination, { replace: true })
    } catch (requestError) {
      setError(requestError.message)
      setFieldErrors(requestError.details || {})
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout
      title="Welcome back"
      description="Sign in to access your saved itineraries, group trips, and personalized travel plans."
      heroDestination="Munnar"
      heroState="Kerala"
      heroQuote="Pick up right where your last adventure left off."
    >
      <GoogleAuthButton locationState={location.state} label="Continue with Google" />
      <form className="space-y-5" onSubmit={handleSubmit} noValidate>
        {oauthNotice && (
          <StatusNotice tone={oauthNotice.tone}>{oauthNotice.text}</StatusNotice>
        )}
        {typeof location.state?.message === 'string' && (
          <StatusNotice tone="info">{location.state.message}</StatusNotice>
        )}
        {error && (
          <StatusNotice tone="error">{error}</StatusNotice>
        )}
        <div>
          <label htmlFor="login-email" className="mb-1.5 block text-sm font-semibold text-[#F1F5F9]">
            Email address
          </label>
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className={`h-12 w-full rounded-xl border bg-[#0B1120] px-4 text-[#F1F5F9]
            placeholder:text-[#64748B] outline-none transition focus:ring-4 focus:ring-[#FF9F43]/15 ${
              fieldErrors.email
                ? 'border-[#FB7185] focus:border-[#FB7185]'
                : 'border-[#334155] focus:border-[#FF9F43]'
            }`}
            aria-invalid={Boolean(fieldErrors.email)}
          />
          {fieldErrors.email && (
            <p className="mt-1.5 text-xs text-[#FB7185]" role="alert">{fieldErrors.email}</p>
          )}
        </div>
        <PasswordField
          id="login-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="current-password"
          error={fieldErrors.password}
        />
        <div className="-mt-2 flex justify-end">
          <Link
            to="/forgot-password"
            className="text-xs font-semibold text-[#38BDF8] underline-offset-4 transition hover:text-[#7DD3FC] hover:underline"
          >
            Forgot password?
          </Link>
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="tp-btn-press w-full rounded-xl bg-[#FF9F43] py-3.5 text-sm font-bold text-[#0B1120]
          shadow-lg shadow-[#FF9F43]/15 hover:bg-[#FFB366] focus-visible:outline focus-visible:outline-2
          focus-visible:outline-offset-2 focus-visible:outline-[#FF9F43] disabled:cursor-wait disabled:opacity-60"
        >
          {submitting ? 'Signing in…' : 'Sign in'}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-[#94A3B8]">
        New to TripPartner?{' '}
        <Link
          to="/signup"
          state={location.state}
          className="font-semibold text-[#FF9F43] transition hover:text-[#FFB366]"
        >
          Create an account
        </Link>
      </p>
      <p className="mt-4 text-center text-sm">
        <Link
          to="/"
          onClick={cancelPendingItinerary}
          className="font-medium text-[#94A3B8] underline-offset-4 transition hover:text-[#F1F5F9] hover:underline"
        >
          Cancel and return to trip planning
        </Link>
      </p>
    </AuthLayout>
  )
}
