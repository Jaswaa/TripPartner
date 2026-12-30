import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import AuthLayout from './AuthLayout.jsx'
import { useAuth } from './useAuth.js'
import { API_BASE_URL } from '../apiBase.js'
import { StatusNotice } from '../components/ui/Primitives.jsx'

export default function ForgotPasswordPage() {
  const { requestPasswordReset } = useAuth()
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [fieldError, setFieldError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [providerState, setProviderState] = useState('loading')

  useEffect(() => {
    let active = true
    fetch(`${API_BASE_URL}/api/auth/providers`, { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return
        setProviderState(data?.passwordReset?.enabled ? 'enabled' : 'disabled')
      })
      .catch(() => {
        if (!active) return
        setProviderState('disabled')
      })
    return () => { active = false }
  }, [])

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (providerState !== 'enabled' || submitting) return
    setError('')
    setFieldError('')
    setSuccessMessage('')

    const trimmed = email.trim()
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setFieldError('Enter a valid email address.')
      return
    }

    setSubmitting(true)
    try {
      const data = await requestPasswordReset(trimmed)
      setSuccessMessage(
        data?.message
        || 'If an account exists for that email, we have sent password reset or sign-in instructions.',
      )
    } catch (requestError) {
      setError(requestError.message)
      if (requestError.details?.email) {
        setFieldError(requestError.details.email)
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout
      eyebrow="Account recovery"
      title="Forgot password?"
      description="Enter your email address and we'll send you a secure link to reset your password or sign in."
      heroDestination="Udaipur"
      heroState="Rajasthan"
      heroQuote="Get back to your saved journeys safely."
    >
      {providerState === 'disabled' && (
        <div className="mb-5">
          <StatusNotice tone="info">
            Password reset emails are temporarily unavailable on this server. You can still sign in with your password or Continue with Google.
          </StatusNotice>
        </div>
      )}

      {successMessage ? (
        <div className="space-y-5">
          <StatusNotice tone="success">{successMessage}</StatusNotice>
          <p className="text-sm leading-6 text-[#94A3B8]">
            Check your inbox and spam folder. Reset links expire after{' '}
            <strong className="font-semibold text-[#F1F5F9]">15 minutes</strong>{' '}
            and can only be used once. If your account uses Google Sign-In, we&apos;ll send a reminder instead.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Link
              to="/login"
              className="tp-btn-press flex-1 rounded-xl bg-[#FF9F43] px-4 py-3 text-center text-sm font-bold text-[#0B1120]
              shadow-lg shadow-[#FF9F43]/15 transition hover:bg-[#FFB366] focus-visible:outline focus-visible:outline-2
              focus-visible:outline-offset-2 focus-visible:outline-[#FF9F43]"
            >
              Back to sign in
            </Link>
            <button
              type="button"
              onClick={() => {
                setSuccessMessage('')
                setEmail('')
              }}
              className="tp-btn-press flex-1 rounded-xl border border-[#334155] bg-[#10192B] px-4 py-3 text-sm font-semibold
              text-[#F1F5F9] transition hover:border-[#38BDF8]/50 hover:bg-[#1E293B]"
            >
              Use another email
            </button>
          </div>
        </div>
      ) : (
        <form className="space-y-5" onSubmit={handleSubmit} noValidate>
          {error && <StatusNotice tone="error">{error}</StatusNotice>}
          <div>
            <label htmlFor="forgot-email" className="mb-1.5 block text-sm font-semibold text-[#F1F5F9]">
              Email address
            </label>
            <input
              id="forgot-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              placeholder="you@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={providerState !== 'enabled'}
              className={`h-12 w-full rounded-xl border bg-[#0B1120] px-4 text-[#F1F5F9]
              placeholder:text-[#64748B] outline-none transition focus:ring-4 focus:ring-[#FF9F43]/15
              disabled:cursor-not-allowed disabled:opacity-60 ${
                fieldError
                  ? 'border-[#FB7185] focus:border-[#FB7185]'
                  : 'border-[#334155] focus:border-[#FF9F43]'
              }`}
              aria-invalid={Boolean(fieldError)}
              aria-describedby={fieldError ? 'forgot-email-error' : undefined}
            />
            {fieldError && (
              <p id="forgot-email-error" className="mt-1.5 text-xs text-[#FB7185]" role="alert">
                {fieldError}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={providerState !== 'enabled' || submitting}
            className="tp-btn-press w-full rounded-xl bg-[#FF9F43] py-3.5 text-sm font-bold text-[#0B1120]
            shadow-lg shadow-[#FF9F43]/15 hover:bg-[#FFB366] focus-visible:outline focus-visible:outline-2
            focus-visible:outline-offset-2 focus-visible:outline-[#FF9F43] disabled:cursor-not-allowed disabled:opacity-55"
          >
            {submitting
              ? 'Sending instructions…'
              : providerState === 'loading'
                ? 'Checking email service…'
                : 'Send reset link'}
          </button>
        </form>
      )}

      <p className="mt-6 text-center text-sm text-[#94A3B8]">
        Remembered your password?{' '}
        <Link
          to="/login"
          className="font-semibold text-[#FF9F43] transition hover:text-[#FFB366]"
        >
          Back to sign in
        </Link>
      </p>
    </AuthLayout>
  )
}
