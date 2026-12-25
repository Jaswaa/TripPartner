import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Calendar,
  Compass,
  Download,
  MapPin,
  Plus,
  Trash2,
  Users,
  Wallet,
} from 'lucide-react'
import AuthLayout from './AuthLayout.jsx'
import { useAuth } from './useAuth.js'
import DestinationImage from '../DestinationImage.jsx'
import { ConfirmDialog, StatusNotice } from '../components/ui/Primitives.jsx'
import { Reveal } from '../components/ui/Animations.jsx'
import { deleteTrip, getTrips } from '../tripApi.js'
import { parseCircuitDestinations } from '../../shared/circuitPlanner.js'

const formatINR = (amount) => `₹${Number(amount).toLocaleString('en-IN')}`
const formatDate = (value) => new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
}).format(new Date(value))

export default function MyTripsPage() {
  const { csrfToken } = useAuth()
  const [loadResult, setLoadResult] = useState({
    version: -1,
    status: 'loading',
    trips: [],
    error: '',
  })
  const [reloadVersion, setReloadVersion] = useState(0)
  const [actionError, setActionError] = useState('')
  const [actionNotice, setActionNotice] = useState('')
  const [downloadingId, setDownloadingId] = useState('')
  const [tripToDelete, setTripToDelete] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const currentResult = loadResult.version === reloadVersion
    ? loadResult
    : { status: 'loading', trips: [], error: '' }

  useEffect(() => {
    let active = true

    getTrips()
      .then(({ trips: savedTrips }) => {
        if (!active) return
        setLoadResult({
          version: reloadVersion,
          status: 'ready',
          trips: savedTrips,
          error: '',
        })
      })
      .catch((requestError) => {
        if (!active) return
        setLoadResult({
          version: reloadVersion,
          status: 'error',
          trips: [],
          error: requestError.message,
        })
      })

    return () => {
      active = false
    }
  }, [reloadVersion])

  const handleDownloadPdf = (trip) => {
    if (!trip?.itinerary || downloadingId) return
    setActionError('')
    setDownloadingId(trip.id)
    import('../itineraryPdf.js')
      .then(({ downloadTripItineraryPdf }) => {
        downloadTripItineraryPdf({
          itinerary: trip.itinerary,
          departureLocation: trip.departureLocation,
          destination: trip.destination,
          travellers: trip.travellers,
          days: trip.days,
          budget: trip.budget,
          budgetType: trip.budgetType,
        })
      })
      .catch(() => {
        setActionError('The PDF could not be created. Please open the trip and try again.')
      })
      .finally(() => {
        setDownloadingId('')
      })
  }

  const handleConfirmDelete = async () => {
    if (!tripToDelete || deleting) return
    setActionError('')
    setActionNotice('')
    setDeleting(true)
    try {
      await deleteTrip(tripToDelete.id, csrfToken)
      setLoadResult((prev) => ({
        ...prev,
        trips: prev.trips.filter((item) => item.id !== tripToDelete.id),
      }))
      setActionNotice(`Deleted saved itinerary for ${tripToDelete.destination}.`)
      setTripToDelete(null)
    } catch (requestError) {
      setActionError(requestError.message)
      setTripToDelete(null)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <AuthLayout
      wide
      eyebrow="Saved itineraries"
      title="My Trips"
      description="All your generated itineraries in one place — view, refine, export PDF, or manage group expenses."
    >
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[#94A3B8]">
          {currentResult.status === 'ready'
            ? `${currentResult.trips.length} saved ${currentResult.trips.length === 1 ? 'trip' : 'trips'}`
            : 'Loading collection…'}
        </p>
        <Link
          to="/"
          className="tp-btn-press inline-flex items-center gap-2 rounded-full bg-[#FF9F43] px-5 py-2.5
          text-sm font-bold text-[#0B1120] shadow-lg shadow-[#FF9F43]/15 hover:bg-[#FFB366]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Plan new trip
        </Link>
      </div>

      {actionError && <StatusNotice tone="error" className="mb-5">{actionError}</StatusNotice>}
      {actionNotice && <StatusNotice tone="success" className="mb-5">{actionNotice}</StatusNotice>}

      {currentResult.status === 'loading' && (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-label="Loading saved trips">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="overflow-hidden rounded-3xl border border-[#334155] bg-[#172337]">
              <div className="tp-skeleton h-48 w-full" />
              <div className="space-y-3 p-5">
                <div className="tp-skeleton h-5 w-1/2 rounded-md" />
                <div className="tp-skeleton h-3.5 w-2/3 rounded-md" />
                <div className="grid grid-cols-3 gap-2 pt-2">
                  <div className="tp-skeleton h-12 rounded-xl" />
                  <div className="tp-skeleton h-12 rounded-xl" />
                  <div className="tp-skeleton h-12 rounded-xl" />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {currentResult.status === 'error' && (
        <div className="mx-auto max-w-lg rounded-3xl border border-[#FB7185]/30 bg-[#172337] p-8 text-center">
          <StatusNotice tone="error" className="justify-center text-left">{currentResult.error}</StatusNotice>
          <button
            type="button"
            onClick={() => setReloadVersion((version) => version + 1)}
            className="tp-btn-press mt-5 rounded-full bg-[#FF9F43] px-6 py-2.5 text-sm font-bold
            text-[#0B1120] hover:bg-[#FFB366]"
          >
            Try again
          </button>
        </div>
      )}

      {currentResult.status === 'ready' && currentResult.trips.length === 0 && (
        <div className="mx-auto max-w-xl rounded-3xl border border-[#334155] bg-[#172337] p-10 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#FF9F43]/30 bg-[#FF9F43]/15 text-[#FF9F43]">
            <Compass className="h-7 w-7" aria-hidden="true" />
          </span>
          <h2 className="mt-5 font-display text-xl font-bold text-[#F1F5F9]">No saved trips yet</h2>
          <p className="mt-2 text-sm leading-6 text-[#94A3B8]">
            Create your first AI-powered itinerary and it will appear here automatically for quick access and group planning.
          </p>
          <Link
            to="/"
            className="tp-btn-press mt-6 inline-flex items-center gap-2 rounded-full bg-[#FF9F43] px-6 py-3
            text-sm font-bold text-[#0B1120] hover:bg-[#FFB366]"
          >
            Start planning
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      )}

      {currentResult.status === 'ready' && currentResult.trips.length > 0 && (
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {currentResult.trips.map((trip, index) => (
            <li key={trip.id}>
              <Reveal delay={Math.min(index * 55, 280)} className="h-full">
                <article
                  className="group flex h-full flex-col overflow-hidden rounded-3xl border border-[#334155]
                  bg-[#172337] shadow-lg shadow-black/20 transition duration-300 hover:-translate-y-1
                  hover:border-[#FF9F43]/45 hover:shadow-xl hover:shadow-black/35"
                >
                  <div className="relative h-48 overflow-hidden bg-[#10192B]">
                    <DestinationImage
                      name={parseCircuitDestinations(trip.destination)[0] || trip.destination}
                      showAttribution
                      attributionPosition="bottom-right"
                      placeholderLabel={trip.destination}
                      overlayClassName="bg-gradient-to-t from-[#0B1120]/80 via-[#0B1120]/15 to-transparent"
                      className="absolute inset-0 h-full w-full"
                      imgClassName="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                    />
                    {(() => {
                      const stops = parseCircuitDestinations(trip.destination)
                      const stopCount = trip.itinerary?.destinations?.length || stops.length
                      if (stopCount < 2 && trip.itinerary?.tripMode !== 'multi') return null
                      return (
                        <span className="absolute right-3.5 top-3.5 rounded-full border border-[#38BDF8]/40 bg-[#0B1120]/85 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[#38BDF8] backdrop-blur-sm">
                          Circuit · {stopCount} stops
                        </span>
                      )
                    })()}
                    <span className="absolute left-3.5 top-3.5 rounded-full border border-white/15 bg-[#0B1120]/70
                    px-3 py-1 text-[11px] font-semibold text-[#F1F5F9] backdrop-blur-sm">
                      {formatDate(trip.createdAt)}
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col p-5">
                    <div>
                      <h2 className="font-display text-xl font-bold tracking-tight text-[#F1F5F9]">
                        {trip.destination}
                      </h2>
                      <p className="mt-1 flex items-center gap-1.5 text-sm text-[#94A3B8]">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-[#38BDF8]" aria-hidden="true" />
                        <span className="truncate">
                          {trip.departureLocation} <span className="text-[#FF9F43]">→</span> {trip.destination}
                        </span>
                      </p>
                    </div>

                    <dl className="mt-4 grid grid-cols-3 gap-2 rounded-2xl border border-[#334155]/70 bg-[#10192B]/80 p-3">
                      <div>
                        <dt className="flex items-center gap-1 text-[11px] font-medium text-[#94A3B8]">
                          <Calendar className="h-3 w-3 text-[#38BDF8]" aria-hidden="true" />
                          Days
                        </dt>
                        <dd className="tp-tabular mt-1 text-sm font-bold text-[#F1F5F9]">
                          {trip.days} {trip.days === 1 ? 'day' : 'days'}
                        </dd>
                      </div>
                      <div>
                        <dt className="flex items-center gap-1 text-[11px] font-medium text-[#94A3B8]">
                          <Users className="h-3 w-3 text-[#A78BFA]" aria-hidden="true" />
                          Group
                        </dt>
                        <dd className="tp-tabular mt-1 text-sm font-bold text-[#F1F5F9]">
                          {trip.travellers}
                        </dd>
                      </div>
                      <div>
                        <dt className="flex items-center gap-1 text-[11px] font-medium text-[#94A3B8]">
                          <Wallet className="h-3 w-3 text-[#4ADE80]" aria-hidden="true" />
                          {trip.budgetType === 'total' ? 'Total' : '/person'}
                        </dt>
                        <dd className="tp-tabular mt-1 truncate text-sm font-bold text-[#F1F5F9]">
                          {formatINR(trip.budget)}
                        </dd>
                      </div>
                    </dl>

                    <div className="mt-auto flex flex-wrap items-center gap-2 pt-5">
                      <Link
                        to={`/my-trips/${encodeURIComponent(trip.id)}`}
                        className="tp-btn-press inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl
                        bg-[#FF9F43] px-4 py-2.5 text-sm font-bold text-[#0B1120] hover:bg-[#FFB366]"
                      >
                        Open itinerary
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                      {trip.itinerary && (
                        <button
                          type="button"
                          onClick={() => handleDownloadPdf(trip)}
                          disabled={downloadingId === trip.id}
                          title="Download PDF"
                          aria-label={`Download PDF for ${trip.destination}`}
                          className="tp-btn-press flex h-10 w-10 items-center justify-center rounded-xl border border-[#334155]
                          bg-[#10192B] text-[#38BDF8] hover:border-[#38BDF8]/50 hover:bg-[#38BDF8]/10 disabled:opacity-50"
                        >
                          <Download className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setTripToDelete(trip)}
                        title="Delete trip"
                        aria-label={`Delete saved trip for ${trip.destination}`}
                        className="tp-btn-press flex h-10 w-10 items-center justify-center rounded-xl border border-[#334155]
                        bg-[#10192B] text-[#94A3B8] hover:border-[#FB7185]/50 hover:bg-[#FB7185]/10 hover:text-[#FB7185]"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </article>
              </Reveal>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={Boolean(tripToDelete)}
        title={`Delete ${tripToDelete?.destination || 'trip'}?`}
        description="This permanently removes the saved itinerary and any linked Expense Tracker data. This action cannot be undone."
        confirmLabel="Delete trip"
        destructive
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setTripToDelete(null)}
      />
    </AuthLayout>
  )
}
