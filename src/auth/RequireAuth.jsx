import { Navigate, useLocation } from 'react-router-dom'
import { Compass } from 'lucide-react'
import { useAuth } from './useAuth.js'

export default function RequireAuth({ children }) {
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

  if (status !== 'authenticated' || !user) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  return children
}
