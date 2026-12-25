import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Compass, Pencil, RefreshCw, Trash2, X } from 'lucide-react'
import ItineraryResultsPage from '../ItineraryResultsPage.jsx'
import {
  clearOperationKey,
  getOrCreateOperationKey,
} from '../operationKeys.js'
import {
  deleteTrip,
  generateItinerary,
  getTrip,
  updateTrip,
} from '../tripApi.js'
import { requestItineraryWithSessionRecovery } from '../itineraryAuthRecovery.js'
import { useAuth } from './useAuth.js'
import AuthLayout from './AuthLayout.jsx'
import { ConfirmDialog, StatusNotice } from '../components/ui/Primitives.jsx'

const formatINR = (amount) => `₹${Number(amount).toLocaleString('en-IN')}`

const toTripForm = (trip) => ({
  departureLocation: trip.departureLocation,
  destination: trip.destination,
  travellers: String(trip.travellers),
  days: String(trip.days),
  budget: String(trip.budget),
  budgetType: trip.budgetType,
})

const fromTripForm = (form) => ({
  departureLocation: form.departureLocation,
  destination: form.destination,
  travellers: Number(form.travellers),
  days: Number(form.days),
  budget: Number(form.budget),
  budgetType: form.budgetType,
})

const inputClasses = 'mt-1.5 h-11 w-full rounded-xl border border-[#334155] bg-[#0B1120] px-3.5 text-[#F1F5F9] placeholder:text-[#64748B] outline-none transition focus:border-[#FF9F43] focus:ring-4 focus:ring-[#FF9F43]/15'

function TripEditor({ form, onChange, onSave, onCancel, saving }) {
  const updateField = (field) => (event) => {
    onChange({ ...form, [field]: event.target.value })
  }

  return (
    <form
      onSubmit={onSave}
      className="tp-animate-fade-up mt-4 rounded-2xl border border-[#334155] bg-[#172337] p-5 shadow-xl shadow-black/25 sm:p-6"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-[#F1F5F9]">Edit trip details</h2>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Save your changes, then regenerate to update the itinerary without creating a duplicate.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close editor"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#94A3B8] hover:bg-[#1E2D45] hover:text-[#F1F5F9]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm font-semibold text-[#F1F5F9]">
          Departure location
          <input
            required
            maxLength={120}
            value={form.departureLocation}
            onChange={updateField('departureLocation')}
            className={inputClasses}
          />
        </label>
        <label className="text-sm font-semibold text-[#F1F5F9]">
          Destination
          <input
            required
            maxLength={120}
            value={form.destination}
            onChange={updateField('destination')}
            className={inputClasses}
          />
        </label>
        <label className="text-sm font-semibold text-[#F1F5F9]">
          Travellers
          <input
            required
            min="1"
            step="1"
            type="number"
            value={form.travellers}
            onChange={updateField('travellers')}
            className={`numeric-input ${inputClasses}`}
          />
        </label>
        <label className="text-sm font-semibold text-[#F1F5F9]">
          Duration in days
          <input
            required
            min="1"
            step="1"
            type="number"
            value={form.days}
            onChange={updateField('days')}
            className={`numeric-input ${inputClasses}`}
          />
        </label>
        <label className="text-sm font-semibold text-[#F1F5F9]">
          Budget amount (₹)
          <input
            required
            min="0.01"
            step="0.01"
            type="number"
            value={form.budget}
            onChange={updateField('budget')}
            className={`numeric-input ${inputClasses}`}
          />
        </label>
        <label className="text-sm font-semibold text-[#F1F5F9]">
          Budget applies to
          <select
            value={form.budgetType}
            onChange={updateField('budgetType')}
            className={inputClasses}
          >
            <option value="person">Per person</option>
            <option value="total">Whole group</option>
          </select>
        </label>
      </div>

      <div className="mt-5 flex flex-wrap gap-2.5">
        <button
          type="submit"
          disabled={saving}
          className="tp-btn-press rounded-xl bg-[#FF9F43] px-5 py-2.5 text-sm font-bold text-[#0B1120]
          hover:bg-[#FFB366] disabled:cursor-wait disabled:opacity-60"
        >
          {saving ? 'Saving…' : 'Save details'}
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={onCancel}
          className="tp-btn-press rounded-xl border border-[#334155] bg-[#10192B] px-5 py-2.5 text-sm
          font-semibold text-[#F1F5F9] hover:border-[#475569] disabled:opacity-60"
        >
          Cancel
        </button>
      </div>
    </form>
  )
}

export default function SavedTripPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const {
    csrfToken,
    revalidateSession,
    invalidateSession,
  } = useAuth()
  const [loadedTrip, setLoadedTrip] = useState(null)
  const [loadedTripId, setLoadedTripId] = useState('')
  const [loadError, setLoadError] = useState('')
  const [form, setForm] = useState(null)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [regenerating, setRegenerating] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    let active = true
    getTrip(id)
      .then(({ trip }) => {
        if (!active) return
        setLoadedTrip(trip)
        setLoadedTripId(id)
        setForm(toTripForm(trip))
        setLoadError('')
      })
      .catch((requestError) => {
        if (!active) return
        setLoadError(requestError.message)
      })

    return () => {
      active = false
    }
  }, [id])

  const trip = loadedTripId === id ? loadedTrip : null

  const handleSave = async (event) => {
    event.preventDefault()
    setError('')
    setMessage('')
    setSaving(true)

    try {
      const { trip: updatedTrip } = await updateTrip(id, fromTripForm(form), csrfToken)
      setLoadedTrip(updatedTrip)
      setForm(toTripForm(updatedTrip))
      setEditing(false)
      setMessage('Trip details saved. Regenerate the itinerary to apply these changes.')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  const handleRegenerate = async () => {
    if (!trip || regenerating) return
    setError('')
    setMessage('')
    setRegenerating(true)

    const isMulti = trip.itinerary?.tripMode === 'multi'
      && Array.isArray(trip.itinerary?.destinations)
      && trip.itinerary.destinations.length >= 2
    const request = {
      mode: 'itinerary',
      tripId: trip.id,
      departureLocation: trip.departureLocation,
      destination: trip.destination,
      ...(isMulti
        ? {
          tripMode: 'multi',
          destinations: trip.itinerary.destinations,
          circuitName: trip.itinerary.circuitName,
          durationBasis: trip.itinerary.durationBasis,
        }
        : {}),
      travellers: trip.travellers,
      days: trip.days,
      budget: trip.budget,
      budgetType: trip.budgetType,
    }

    try {
      const idempotencyKey = getOrCreateOperationKey(`regenerate:${trip.id}`, request)
      const recovery = await requestItineraryWithSessionRecovery({
        request: (requestCsrfToken = csrfToken) => generateItinerary(request, {
          csrfToken: requestCsrfToken,
          idempotencyKey,
        }),
        revalidateSession,
        invalidateSession,
      })
      if (recovery.status === 'unauthenticated') {
        navigate('/login', {
          replace: true,
          state: {
            from: { pathname: `/my-trips/${id}` },
            message: 'Your session expired. Sign in to continue with this saved trip.',
          },
        })
        return
      }

      const result = recovery.data
      setLoadedTrip((current) => ({
        ...current,
        itinerary: result.itinerary,
        model: result.model,
        updatedAt: new Date().toISOString(),
      }))
      clearOperationKey(`regenerate:${trip.id}`)
      setMessage('Your itinerary has been updated in place — Expense Tracker data is preserved.')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setRegenerating(false)
    }
  }

  const handleDelete = async () => {
    if (!trip || deleting) return
    setError('')
    setDeleting(true)
    try {
      await deleteTrip(trip.id, csrfToken)
      clearOperationKey(`regenerate:${trip.id}`)
      navigate('/my-trips', { replace: true })
    } catch (requestError) {
      setError(requestError.message)
      setConfirmDeleteOpen(false)
    } finally {
      setDeleting(false)
    }
  }

  if (!trip) {
    return (
      <AuthLayout
        eyebrow="Saved itinerary"
        title={loadError ? 'Trip unavailable' : 'Loading trip'}
        description={loadError || 'Fetching your saved itinerary and details…'}
      >
        {loadError ? (
          <Link
            to="/my-trips"
            className="tp-btn-press inline-flex items-center gap-2 rounded-xl bg-[#FF9F43] px-5 py-3 text-sm font-bold text-[#0B1120] hover:bg-[#FFB366]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to My Trips
          </Link>
        ) : (
          <div className="flex items-center justify-center gap-3 py-4 text-sm text-[#94A3B8]" role="status">
            <Compass className="tp-compass-drift h-5 w-5 text-[#FF9F43]" aria-hidden="true" />
            Please wait…
          </div>
        )}
      </AuthLayout>
    )
  }

  return (
    <div className="min-h-screen bg-[#0B1120] text-[#F1F5F9]">
      <section className="mx-auto max-w-7xl px-4 pt-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#334155]/80 bg-[#10192B]/90 px-4 py-3 backdrop-blur-sm">
          <Link
            to="/my-trips"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#38BDF8] transition hover:text-[#7DD3FC]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to My Trips
          </Link>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setForm(toTripForm(trip))
                setEditing((isEditing) => !isEditing)
                setError('')
                setMessage('')
              }}
              disabled={saving || regenerating || deleting}
              className="tp-btn-press inline-flex items-center gap-1.5 rounded-xl border border-[#334155]
              bg-[#172337] px-3.5 py-2 text-xs font-semibold text-[#F1F5F9] hover:border-[#38BDF8]/50
              hover:text-[#38BDF8] disabled:opacity-60 sm:text-sm"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              {editing ? 'Close editor' : 'Edit trip'}
            </button>
            <button
              type="button"
              onClick={handleRegenerate}
              disabled={regenerating || saving || deleting}
              className="tp-btn-press inline-flex items-center gap-1.5 rounded-xl bg-[#FF9F43] px-3.5 py-2
              text-xs font-bold text-[#0B1120] hover:bg-[#FFB366] disabled:cursor-wait disabled:opacity-60 sm:text-sm"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${regenerating ? 'animate-spin' : ''}`} aria-hidden="true" />
              {regenerating ? 'Regenerating…' : 'Regenerate'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              disabled={deleting || saving || regenerating}
              className="tp-btn-press inline-flex items-center gap-1.5 rounded-xl border border-[#FB7185]/35
              bg-[#FB7185]/10 px-3.5 py-2 text-xs font-semibold text-[#FB7185] hover:bg-[#FB7185]/20
              disabled:opacity-60 sm:text-sm"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete
            </button>
          </div>
        </div>

        {error && <StatusNotice tone="error" className="mt-4">{error}</StatusNotice>}
        {message && <StatusNotice tone="success" className="mt-4">{message}</StatusNotice>}

        {editing && (
          <TripEditor
            form={form}
            onChange={setForm}
            onSave={handleSave}
            onCancel={() => {
              setForm(toTripForm(trip))
              setEditing(false)
            }}
            saving={saving}
          />
        )}
      </section>

      <ItineraryResultsPage
        tripId={trip.id}
        itinerary={trip.itinerary}
        departureLocation={trip.departureLocation}
        destination={trip.destination}
        travellers={trip.travellers}
        days={trip.days}
        budget={trip.budget}
        budgetType={trip.budgetType}
        onBack={() => navigate('/my-trips')}
        onClose={() => navigate('/my-trips')}
        formatINR={formatINR}
      />

      <ConfirmDialog
        open={confirmDeleteOpen}
        title={`Delete ${trip.destination}?`}
        description="This permanently removes the saved itinerary and any linked Expense Tracker data. This action cannot be undone."
        confirmLabel="Delete trip"
        destructive
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  )
}
