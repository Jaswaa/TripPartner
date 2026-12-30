import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Compass } from 'lucide-react'
import { useAuth } from './auth/useAuth.js'
import ForgotPasswordPage from './auth/ForgotPasswordPage.jsx'
import LoginPage from './auth/LoginPage.jsx'
import MyTripsPage from './auth/MyTripsPage.jsx'
import ProfilePage from './auth/ProfilePage.jsx'
import RequireAuth from './auth/RequireAuth.jsx'
import ResetPasswordPage from './auth/ResetPasswordPage.jsx'
import SavedTripPage from './auth/SavedTripPage.jsx'
import SignupPage from './auth/SignupPage.jsx'
import PrivacyPolicyPage from './legal/PrivacyPolicyPage.jsx'
import TermsOfServicePage from './legal/TermsOfServicePage.jsx'
import HomePage from './App.jsx'
import { readPendingItinerary } from './pendingItinerary.js'

function GuestRoute({ children }) {
  const { user, status } = useAuth()
  const location = useLocation()

  if (status === 'loading') {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#0B1120] px-5">
        <Compass className="tp-compass-drift h-8 w-8 text-[#FF9F43]" aria-hidden="true" />
        <p className="text-sm font-medium text-[#94A3B8]" role="status">
          Checking your TripPartner session…
        </p>
      </main>
    )
  }

  if (status === 'authenticated' && user) {
    const destination = location.state?.from?.pathname
      || (readPendingItinerary() ? '/' : '/profile')
    return <Navigate to={destination} replace />
  }

  return children
}

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/login" element={<GuestRoute><LoginPage /></GuestRoute>} />
      <Route path="/signup" element={<GuestRoute><SignupPage /></GuestRoute>} />
      <Route path="/forgot-password" element={<GuestRoute><ForgotPasswordPage /></GuestRoute>} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
      <Route path="/terms-of-service" element={<TermsOfServicePage />} />
      <Route
        path="/profile"
        element={<RequireAuth><ProfilePage /></RequireAuth>}
      />
      <Route
        path="/my-trips"
        element={<RequireAuth><MyTripsPage /></RequireAuth>}
      />
      <Route
        path="/my-trips/:id"
        element={<RequireAuth><SavedTripPage /></RequireAuth>}
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
