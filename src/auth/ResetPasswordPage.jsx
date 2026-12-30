import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import AuthLayout from './AuthLayout.jsx'
import { useAuth } from './useAuth.js'
import PasswordField from './PasswordField.jsx'
import { StatusNotice } from '../components/ui/Primitives.jsx'

const RESET_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/

export default function ResetPasswordPage() {
  const { resetPassword } = useAuth()
  const navigate = useNavigate()
  const [token] = useState(() => {
    const params = new URLSearchParams(window.location.search)
    return (params.get('token') || '').trim()
  })
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)

  // Scrub the reset token from the browser URL bar/history immediately after reading it.
  useEffect(() => {
    if (window.location.search) {
      window.history.replaceState({}, document.title, window.location.pathname)
    }
  }, [])

  const tokenFormatValid = RESET_TOKEN_PATTERN.test(token)

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!tokenFormatValid || submitting) return

    setError('')
    setFieldErrors({})

    const nextFieldErrors = {}
    if (password.length < 12 || Array.from(password).length > 128) {
      nextFieldErrors.password = 'Password must be between 12 and 128 characters.'
    }
    if (confirmPassword !== password) {
      nextFieldErrors.confirmPassword = 'Passwords do not match.'
    }
    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors)
      return
    }

    setSubmitting(true)
    try {
      const data = await resetPassword({ token, password })
      navigate('/login', {
        replace: true,
        state: {
          message: data?.message || 'Your password has been reset. Please sign in with your new password.',
        },
      })
    } catch (requestError) {
      setError(requestError.message)
      setFieldErrors(requestError.details || {})
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout
      eyebrow="Account security"
      title="Choose a new password"
      description="Create a strong password of at least 12 characters. All existing sessions will be signed out after reset."
      heroDestination="Manali"
      heroState="Himachal Pradesh"
      heroQuote="Fresh credentials, all your trips safely waiting."
    >
      {!tokenFormatValid ? (
        <div className="space-y-5">
          <StatusNotice tone="error">
            This password reset link is missing, invalid, or incomplete. Please request a new reset link to continue.
          </StatusNotice>
          <Link
            to="/forgot-password"
            className="tp-btn-press block w-full rounded-xl bg-[#FF9F43] py-3.5 text-center text-sm font-bold text-[#0B1120]
            shadow-lg shadow-[#FF9F43]/15 transition hover:bg-[#FFB366]"
          >
            Request a new reset link
          </Link>
        </div>
      ) : (
        <form className="space-y-5" onSubmit={handleSubmit} noValidate>
          {error && <StatusNotice tone="error">{error}</StatusNotice>}

          <PasswordField
            id="reset-password"
            label="New password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password"
            error={fieldErrors.password}
            hint="Use 12 to 128 characters."
          />

          <PasswordField
            id="reset-password-confirm"
            label="Confirm new password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            autoComplete="new-password"
            error={fieldErrors.confirmPassword}
          />

          <button
            type="submit"
            disabled={submitting}
            className="tp-btn-press w-full rounded-xl bg-[#FF9F43] py-3.5 text-sm font-bold text-[#0B1120]
            shadow-lg shadow-[#FF9F43]/15 hover:bg-[#FFB366] focus-visible:outline focus-visible:outline-2
            focus-visible:outline-offset-2 focus-visible:outline-[#FF9F43] disabled:cursor-wait disabled:opacity-60"
          >
            {submitting ? 'Resetting password…' : 'Reset password'}
          </button>
        </form>
      )}

      <p className="mt-6 text-center text-sm text-[#94A3B8]">
        <Link
          to="/login"
          className="font-semibold text-[#FF9F43] transition hover:text-[#FFB366]"
        >
          Return to sign in
        </Link>
      </p>
    </AuthLayout>
  )
}
