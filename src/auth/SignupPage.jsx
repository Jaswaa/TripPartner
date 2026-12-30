import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import AuthLayout from './AuthLayout.jsx'
import { useAuth } from './useAuth.js'
import PasswordField from './PasswordField.jsx'
import GoogleAuthButton from './GoogleAuthButton.jsx'
import { getOAuthQueryMessage } from './oauthMessages.js'
import { StatusNotice } from '../components/ui/Primitives.jsx'
import { cancelPendingItinerary, readPendingItinerary } from '../pendingItinerary.js'

export default function SignupPage() {
  const { signUp } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [name, setName] = useState('')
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

    if (Array.from(password).length < 12) {
      setFieldErrors({ password: 'Use at least 12 characters for a stronger password.' })
      return
    }

    setSubmitting(true)
    try {
      await signUp({ name, email, password })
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
      title="Create your account"
      description="Save your itineraries, manage group expenses, and keep every trip organized."
      heroDestination="Jaipur"
      heroState="Rajasthan"
      heroQuote="Your next journey starts with one simple plan."
    >
      <GoogleAuthButton locationState={location.state} label="Continue with Google" />
      <form className="space-y-5" onSubmit={handleSubmit} noValidate>
        {oauthNotice && (
          <StatusNotice tone={oauthNotice.tone}>{oauthNotice.text}</StatusNotice>
        )}
        {error && (
          <StatusNotice tone="error">{error}</StatusNotice>
        )}
        <div>
          <label htmlFor="signup-name" className="mb-1.5 block text-sm font-semibold text-[#F1F5F9]">
            Name
          </label>
          <input
            id="signup-name"
            name="name"
            type="text"
            autoComplete="name"
            maxLength={80}
            required
            placeholder="Your full name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="h-12 w-full rounded-xl border border-[#334155] bg-[#0B1120] px-4 text-[#F1F5F9]
            placeholder:text-[#64748B] outline-none transition focus:border-[#FF9F43] focus:ring-4 focus:ring-[#FF9F43]/15"
          />
          {fieldErrors.name && (
            <p className="mt-1.5 text-xs text-[#FB7185]" role="alert">{fieldErrors.name}</p>
          )}
        </div>
        <div>
          <label htmlFor="signup-email" className="mb-1.5 block text-sm font-semibold text-[#F1F5F9]">
            Email address
          </label>
          <input
            id="signup-email"
            name="email"
            type="email"
            autoComplete="email"
            maxLength={254}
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
          id="signup-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="new-password"
          error={fieldErrors.password}
          hint="Use at least 12 characters."
        />
        <button
          type="submit"
          disabled={submitting}
          className="tp-btn-press w-full rounded-xl bg-[#FF9F43] py-3.5 text-sm font-bold text-[#0B1120]
          shadow-lg shadow-[#FF9F43]/15 hover:bg-[#FFB366] focus-visible:outline focus-visible:outline-2
          focus-visible:outline-offset-2 focus-visible:outline-[#FF9F43] disabled:cursor-wait disabled:opacity-60"
        >
          {submitting ? 'Creating account…' : 'Create account'}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-[#94A3B8]">
        Already have an account?{' '}
        <Link
          to="/login"
          state={location.state}
          className="font-semibold text-[#FF9F43] transition hover:text-[#FFB366]"
        >
          Sign in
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
