import { useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Compass,
  Hotel,
  MapPin,
  Plus,
  Route,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react'
import {
  canonicalDestinationKey,
  DESTINATION_GEO,
  evaluateCircuitFeasibility,
  getCanonicalDestinationName,
} from '../../shared/circuitPlanner.js'
import { INDIAN_STATES } from '../../shared/indianLocations.js'
import DestinationImage from '../DestinationImage.jsx'
import { FEASIBILITY_META } from './feasibilityMeta.js'

const ALL_CATALOGUE_NAMES = Object.values(DESTINATION_GEO)
  .map((item) => item.name)
  .filter((name, idx, arr) => arr.indexOf(name) === idx)
  .sort((a, b) => a.localeCompare(b))

const inputClass = 'h-11 w-full rounded-xl border border-[#334155] bg-[#0B1120] px-3.5 text-sm text-[#F1F5F9] placeholder:text-[#64748B] outline-none transition focus:border-[#FF9F43] focus:ring-4 focus:ring-[#FF9F43]/15'
const fmtINR = (n) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`

export function PlanningModeToggle({ value, onChange }) {
  return (
    <div
      role="tablist"
      aria-label="Trip planning mode"
      className="grid grid-cols-2 gap-2 rounded-2xl border border-[#334155] bg-[#0B1120] p-1.5"
    >
      {[
        { id: 'single', label: 'Single destination', icon: MapPin },
        { id: 'multi', label: 'Multiple destinations', icon: Route },
      ].map((option) => {
        const Icon = option.icon
        const active = value === option.id
        return (
          <button
            key={option.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(option.id)}
            className={`tp-btn-press inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition sm:text-sm ${
              active
                ? 'bg-[#FF9F43] text-[#0B1120] shadow-md shadow-[#FF9F43]/20'
                : 'text-[#94A3B8] hover:bg-[#172337] hover:text-[#F1F5F9]'
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{option.label}</span>
          </button>
        )
      })}
    </div>
  )
}

export function MultiDestinationBuilder({
  approach,
  onApproachChange,
  departureLocation,
  selectedState,
  onStateChange,
  allowInterstate,
  onAllowInterstateChange,
  durationBasis,
  onDurationBasisChange,
  primaryDestination,
  onPrimaryDestinationChange,
  customDestinations,
  onCustomDestinationsChange,
  days,
  travellers,
  budgetPerPerson,
  error,
}) {
  const [stopDraft, setStopDraft] = useState('')
  const [dupWarning, setDupWarning] = useState('')

  const handleAddStop = () => {
    const cleaned = getCanonicalDestinationName(stopDraft)
    if (!cleaned) return
    const key = canonicalDestinationKey(cleaned)
    if (customDestinations.some((item) => canonicalDestinationKey(item) === key)) {
      setDupWarning(`"${cleaned}" is already in your route (aliases count as duplicates).`)
      return
    }
    if (customDestinations.length >= 6) {
      setDupWarning('Up to 6 destinations are supported per circuit.')
      return
    }
    setDupWarning('')
    onCustomDestinationsChange([...customDestinations, cleaned])
    setStopDraft('')
  }

  const moveStop = (index, direction) => {
    const nextIdx = index + direction
    if (nextIdx < 0 || nextIdx >= customDestinations.length) return
    const next = [...customDestinations]
    const [item] = next.splice(index, 1)
    next.splice(nextIdx, 0, item)
    onCustomDestinationsChange(next)
  }

  const customEvaluation = useMemo(() => (
    approach === 'custom' && customDestinations.length >= 2
      ? evaluateCircuitFeasibility({
        destinations: customDestinations,
        departureLocation,
        days: Number(days) || 3,
        travellers: Number(travellers) || 2,
        budgetPerPersonINR: Number(budgetPerPerson) || 0,
        durationBasis,
      })
      : null
  ), [approach, budgetPerPerson, customDestinations, days, departureLocation, durationBasis, travellers])

  return (
    <div className="space-y-4">
      <datalist id="tp-circuit-destinations">
        {ALL_CATALOGUE_NAMES.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>

      <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Multi-destination approach">
        {[
          { id: 'ai_suggested', title: 'AI Circuits', desc: 'Discover top combinations', icon: Sparkles },
          { id: 'primary_destination', title: 'From Primary Stop', desc: 'Build around one place', icon: Compass },
          { id: 'custom', title: 'Custom Route', desc: 'Pick your exact stops', icon: Route },
        ].map((item) => {
          const Icon = item.icon
          const selected = approach === item.id
          return (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onApproachChange(item.id)}
              className={`rounded-xl border p-3 text-left transition ${
                selected
                  ? 'border-[#FF9F43] bg-[#FF9F43]/12 ring-2 ring-[#FF9F43]/20'
                  : 'border-[#334155] bg-[#10192B] hover:border-[#475569]'
              }`}
            >
              <span className={`inline-flex items-center gap-1.5 text-xs font-bold ${selected ? 'text-[#FF9F43]' : 'text-[#F1F5F9]'}`}>
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {item.title}
              </span>
              <span className="mt-0.5 block text-[11px] text-[#94A3B8]">{item.desc}</span>
            </button>
          )
        })}
      </div>

      {approach === 'ai_suggested' && (
        <div>
          <label htmlFor="circuit-state" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#94A3B8]">
            State to explore
          </label>
          <select
            id="circuit-state"
            value={selectedState}
            onChange={(e) => onStateChange(e.target.value)}
            className={inputClass}
          >
            <option value="">Choose a state</option>
            {INDIAN_STATES.map((state) => (
              <option key={state} value={state}>{state}</option>
            ))}
          </select>
        </div>
      )}

      {approach === 'primary_destination' && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="circuit-primary" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#94A3B8]">
              Primary destination (kept in route)
            </label>
            <input
              id="circuit-primary"
              list="tp-circuit-destinations"
              value={primaryDestination}
              onChange={(e) => onPrimaryDestinationChange(e.target.value)}
              placeholder="e.g. Chikmagalur"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="circuit-primary-state" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#94A3B8]">
              State filter <span className="font-normal normal-case text-[#64748B]">(optional)</span>
            </label>
            <select
              id="circuit-primary-state"
              value={selectedState}
              onChange={(e) => onStateChange(e.target.value)}
              className={inputClass}
            >
              <option value="">Auto-detect from stop</option>
              {INDIAN_STATES.map((state) => (
                <option key={state} value={state}>{state}</option>
              ))}
            </select>
          </div>
        </div>
      )}

      {approach === 'custom' && (
        <div className="space-y-3 rounded-2xl border border-[#334155] bg-[#10192B]/80 p-3.5">
          <div className="flex gap-2">
            <input
              list="tp-circuit-destinations"
              value={stopDraft}
              onChange={(e) => {
                setStopDraft(e.target.value)
                setDupWarning('')
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  handleAddStop()
                }
              }}
              placeholder="Search & add stop (e.g. Dandeli, Gokarna)"
              aria-label="Add destination stop"
              className={`flex-1 ${inputClass}`}
            />
            <button
              type="button"
              onClick={handleAddStop}
              className="tp-btn-press inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#38BDF8] px-4 text-xs font-bold text-[#0B1120] hover:bg-[#7DD3FC]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add
            </button>
          </div>

          {dupWarning && (
            <p className="text-xs font-medium text-[#FBBF24]" role="alert">{dupWarning}</p>
          )}

          {customDestinations.length > 0 ? (
            <ol className="flex flex-wrap items-center gap-2" aria-label="Selected destination sequence">
              {customDestinations.map((stop, idx) => (
                <li
                  key={stop}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#334155] bg-[#172337] px-2.5 py-1 text-xs font-semibold text-[#F1F5F9]"
                >
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#FF9F43] text-[10px] font-bold text-[#0B1120]">
                    {idx + 1}
                  </span>
                  <span>{stop}</span>
                  {idx > 0 && (
                    <button
                      type="button"
                      onClick={() => moveStop(idx, -1)}
                      aria-label={`Move ${stop} earlier`}
                      className="text-[#94A3B8] hover:text-[#38BDF8]"
                    >
                      <ArrowLeft className="h-3 w-3" />
                    </button>
                  )}
                  {idx < customDestinations.length - 1 && (
                    <button
                      type="button"
                      onClick={() => moveStop(idx, 1)}
                      aria-label={`Move ${stop} later`}
                      className="text-[#94A3B8] hover:text-[#38BDF8]"
                    >
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onCustomDestinationsChange(customDestinations.filter((_, i) => i !== idx))}
                    aria-label={`Remove ${stop}`}
                    className="text-[#94A3B8] hover:text-[#FB7185]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-xs text-[#94A3B8]">Add 2 to 6 destinations in the order you plan to visit them.</p>
          )}

          {customEvaluation && (() => {
            const meta = FEASIBILITY_META[customEvaluation.rating] || FEASIBILITY_META.travel_intensive
            const Icon = meta.icon
            return (
              <div className={`rounded-xl border p-3 text-xs ${meta.badgeClass}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-bold">
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    {meta.label} · ~{customEvaluation.estimatedTotalTravelHours}h total transit
                  </span>
                  <span className="tp-tabular font-semibold">
                    Rec: {customEvaluation.recommendedDaysRange.min}–{customEvaluation.recommendedDaysRange.max}d · ~{fmtINR(customEvaluation.estimatedBudgetPerPersonINR)}/p
                  </span>
                </div>
                {customEvaluation.reasons.slice(0, 2).map((reason) => (
                  <p key={reason} className="mt-1 opacity-90">{reason}</p>
                ))}
              </div>
            )
          })()}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#334155]/70 bg-[#10192B]/60 px-3.5 py-2.5 text-xs">
        {approach !== 'custom' && (
          <label className="flex cursor-pointer items-center gap-2 font-medium text-[#F1F5F9]">
            <input
              type="checkbox"
              checked={allowInterstate}
              onChange={(e) => onAllowInterstateChange(e.target.checked)}
              className="accent-[#FF9F43]"
            />
            <span>Allow interstate circuits</span>
          </label>
        )}

        <label className="flex items-center gap-2 text-[#94A3B8]">
          <span className="font-semibold text-[#F1F5F9]">Days count:</span>
          <select
            value={durationBasis}
            onChange={(e) => onDurationBasisChange(e.target.value)}
            className="rounded-lg border border-[#334155] bg-[#0B1120] px-2 py-1 text-xs text-[#F1F5F9] outline-none focus:border-[#FF9F43]"
          >
            <option value="total_including_travel">Incl. outbound &amp; return</option>
            <option value="sightseeing_excluding_overnight">Sightseeing excl. overnight travel</option>
          </select>
        </label>
      </div>

      {error && (
        <p className="text-xs font-medium text-[#FB7185]" role="alert">{error}</p>
      )}
    </div>
  )
}

function CircuitCard({ circuit, index, isSelected, onSelect, onAdjustTrip }) {
  const [expanded, setExpanded] = useState(false)
  const meta = FEASIBILITY_META[circuit.feasibilityRating] || FEASIBILITY_META.travel_intensive
  const BadgeIcon = meta.icon
  const previewStops = circuit.destinations.slice(0, 3)
  const isAlternativeTier = circuit.feasibilityRating === 'not_recommended' && !circuit.isCustom
  const breakdown = circuit.budgetBreakdown || circuit.feasibility?.budgetBreakdown
  const showsSeparateTotal = circuit.feasibility?.durationBasis === 'sightseeing_excluding_overnight'
    && circuit.totalTripDaysIncludingTravel > 0

  return (
    <article
      style={{ animationDelay: `${Math.min(index * 45, 240)}ms` }}
      className={`tp-animate-fade-up flex h-full flex-col overflow-hidden rounded-2xl border-2 transition ${
        isSelected
          ? 'border-[#FF9F43] bg-[#FF9F43]/10 shadow-lg shadow-[#FF9F43]/15'
          : isAlternativeTier
            ? 'border-[#334155]/80 bg-[#0F172A] hover:border-[#475569]'
            : 'border-[#334155] bg-[#10192B] hover:border-[#38BDF8]/55'
      }`}
    >
      {/* Compact multi-photo collage */}
      <div className={`relative grid h-28 gap-0.5 bg-[#0B1120] ${
        previewStops.length === 3 ? 'grid-cols-3' : previewStops.length === 2 ? 'grid-cols-2' : 'grid-cols-1'
      }`}>
        {previewStops.map((stop) => (
          <div key={stop} className="relative overflow-hidden">
            <DestinationImage
              name={stop}
              showAttribution={false}
              className="h-full w-full"
              imgClassName="h-full w-full object-cover transition duration-500 hover:scale-105"
              placeholderLabel={stop}
            />
          </div>
        ))}
        <span
          style={{ backgroundColor: 'rgba(11, 17, 32, 0.92)' }}
          className={`absolute left-2 top-2 inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold backdrop-blur-md ${meta.badgeClass}`}
        >
          <BadgeIcon className="h-3 w-3" aria-hidden="true" />
          {circuit.travelIntensity}
        </span>
        {(circuit.isBaseStay || circuit.isAlternative) && (
          <span
            style={{ backgroundColor: 'rgba(11, 17, 32, 0.9)' }}
            className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full border border-[#38BDF8]/40 px-2 py-0.5 text-[10px] font-bold text-[#38BDF8] backdrop-blur-md"
          >
            {circuit.isAlternative ? 'Alternative' : (
              <>
                <Hotel className="h-2.5 w-2.5" aria-hidden="true" />
                Base stay
              </>
            )}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-3.5">
        <div className="flex items-start justify-between gap-2">
          <h4 className="font-display text-sm font-bold leading-snug text-[#F1F5F9]">{circuit.name}</h4>
          <span className="shrink-0 rounded-full border border-[#334155] bg-[#172337] px-2 py-0.5 text-[10px] font-semibold text-[#94A3B8]">
            {circuit.destinationCount} stops
          </span>
        </div>

        <p className="mt-1 flex flex-wrap items-center gap-1 text-[11px] font-semibold">
          {circuit.destinations.map((dest, idx) => (
            <span key={dest} className="inline-flex items-center gap-1">
              {idx > 0 && <ArrowRight className="h-2.5 w-2.5 text-[#64748B]" aria-hidden="true" />}
              <span className="text-[#E2E8F0]">{dest}</span>
            </span>
          ))}
        </p>

        <p className="mt-1.5 line-clamp-2 text-[11px] leading-4 text-[#94A3B8]">{circuit.summary}</p>

        <dl className="mt-2.5 grid grid-cols-2 gap-1.5 rounded-xl border border-[#334155]/70 bg-[#172337] p-2 text-[11px]">
          <div>
            <dt className="text-[#94A3B8]">Required days</dt>
            <dd className="tp-tabular font-bold text-[#F1F5F9]">
              {circuit.recommendedDurationDays.min}–{circuit.recommendedDurationDays.max} days
            </dd>
            {showsSeparateTotal && (
              <dd className="text-[10px] text-[#94A3B8]">~{circuit.totalTripDaysIncludingTravel}d incl. travel</dd>
            )}
          </div>
          <div>
            <dt className="text-[#94A3B8]">Est. / person</dt>
            <dd className="tp-tabular font-bold text-[#38BDF8]">
              {fmtINR(circuit.estimatedBudgetPerPersonINR)}
            </dd>
            <dd className="text-[10px] text-[#94A3B8]">
              {circuit.overnightTravelAssumed ? 'Overnight transit' : 'Shared / public'}
            </dd>
          </div>
        </dl>

        {/* Expandable detailed assessment & budget breakdown */}
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="mt-2 inline-flex items-center gap-1 self-start text-[11px] font-semibold text-[#38BDF8] hover:underline"
        >
          {expanded ? <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" /> : <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />}
          {expanded ? 'Hide details' : 'Details & cost breakdown'}
        </button>

        {expanded && (
          <div className="mt-2 space-y-1.5 rounded-xl border border-[#334155]/60 bg-[#0B1120]/80 p-2.5 text-[11px] leading-4 text-[#94A3B8]">
            {circuit.feasibility?.reasons?.map((r) => <p key={r}>• {r}</p>)}
            {breakdown && (
              <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5 border-t border-[#334155]/60 pt-1.5 text-[10px]">
                <span>Transport: <strong className="tp-tabular text-[#E2E8F0]">{fmtINR(breakdown.transportPerPersonINR)}/p</strong></span>
                <span>Stay ({breakdown.stayNights}n): <strong className="tp-tabular text-[#E2E8F0]">{fmtINR(breakdown.accommodationPerPersonINR)}/p</strong></span>
                <span>Food: <strong className="tp-tabular text-[#E2E8F0]">{fmtINR(breakdown.foodPerPersonINR)}/p</strong></span>
                <span>Sightseeing: <strong className="tp-tabular text-[#E2E8F0]">{fmtINR(breakdown.sightseeingPerPersonINR)}/p</strong></span>
              </div>
            )}
            {circuit.feasibility?.assumptions?.slice(0, 2).map((a) => (
              <p key={a} className="text-[10px] italic text-[#64748B]">{a}</p>
            ))}
            {circuit.feasibility?.suggestions?.map((s) => (
              <p key={s} className="text-[#FBBF24]">Tip: {s}</p>
            ))}
          </div>
        )}

        <div className="mt-auto pt-3">
          {isAlternativeTier ? (
            <button
              type="button"
              onClick={() => (onAdjustTrip ? onAdjustTrip(circuit) : onSelect(circuit))}
              className="tp-btn-press inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#475569] bg-[#172337] px-3 py-2 text-xs font-semibold text-[#F1F5F9] hover:border-[#FF9F43]/50 hover:text-[#FF9F43]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              Adjust trip
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onSelect(circuit)}
              className={`tp-btn-press inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
                isSelected
                  ? 'bg-[#FF9F43] text-[#0B1120]'
                  : 'border border-[#FF9F43]/40 bg-[#FF9F43]/12 text-[#FF9F43] hover:bg-[#FF9F43] hover:text-[#0B1120]'
              }`}
            >
              {isSelected ? 'Circuit selected' : 'Select circuit'}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </article>
  )
}

export function CircuitRecommendationCards({
  circuits = [],
  sections,
  selectedCircuitId,
  onSelect,
  onAdjustTrip,
  tripSummary,
}) {
  const bestMatches = sections?.bestMatches ?? circuits.filter((c) => c.feasibilityRating === 'comfortable')
  const travelIntensive = sections?.travelIntensive ?? circuits.filter((c) => c.feasibilityRating === 'travel_intensive')
  const alternatives = sections?.alternatives ?? circuits.filter((c) => c.feasibilityRating === 'not_recommended')
  const hasFeasible = bestMatches.length > 0 || travelIntensive.length > 0

  const renderSection = (title, subtitle, items, accentClass) => {
    if (!items.length) return null
    return (
      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#334155]/70 pb-2">
          <div>
            <h3 className={`font-display text-base font-bold ${accentClass}`}>
              {title} <span className="ml-1 rounded-full bg-[#10192B] px-2 py-0.5 text-xs font-semibold text-[#94A3B8]">{items.length}</span>
            </h3>
            <p className="text-xs text-[#94A3B8]">{subtitle}</p>
          </div>
        </div>
        <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
          {items.map((circuit, index) => (
            <CircuitCard
              key={circuit.id}
              circuit={circuit}
              index={index}
              isSelected={selectedCircuitId === circuit.id}
              onSelect={onSelect}
              onAdjustTrip={onAdjustTrip}
            />
          ))}
        </div>
      </section>
    )
  }

  return (
    <div className="space-y-6">
      {tripSummary && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#334155] bg-[#10192B] px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[#CBD5E1]">
            <span><strong className="text-[#F1F5F9]">From:</strong> {tripSummary.departureLocation}</span>
            {tripSummary.selectedState && <span><strong className="text-[#F1F5F9]">State:</strong> {tripSummary.selectedState}</span>}
            <span><strong className="text-[#F1F5F9]">Duration:</strong> {tripSummary.days} {Number(tripSummary.days) === 1 ? 'day' : 'days'}</span>
            <span><strong className="text-[#F1F5F9]">Travellers:</strong> {tripSummary.travellers}</span>
            <span><strong className="text-[#FF9F43]">Target:</strong> {fmtINR(tripSummary.budgetPerPerson)}/person</span>
          </div>
          {onAdjustTrip && (
            <button
              type="button"
              onClick={() => onAdjustTrip()}
              className="inline-flex items-center gap-1 rounded-full border border-[#334155] bg-[#172337] px-3 py-1 text-[11px] font-semibold text-[#38BDF8] hover:border-[#38BDF8]/60"
            >
              <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
              Adjust trip
            </button>
          )}
        </div>
      )}

      {!hasFeasible && (
        <div className="rounded-2xl border border-[#FBBF24]/35 bg-[#FBBF24]/10 p-4 text-xs text-[#FDE68A]">
          <p className="font-bold">No multi-destination circuit comfortably fits all constraints yet.</p>
          <p className="mt-1 text-[#F1F5F9]/85">
            Try a single destination with local sightseeing, extend your trip by 1–2 days, switch to overnight public transit, or raise your per-person budget.
          </p>
        </div>
      )}

      {renderSection(
        'Best matches',
        'Comfortable pace fitting both your duration and budget (budget public/shared travel estimates).',
        bestMatches,
        'text-[#4ADE80]',
      )}
      {renderSection(
        'Travel-intensive options',
        'Feasible within your constraints with tighter sightseeing or overnight transit.',
        travelIntensive,
        'text-[#FBBF24]',
      )}
      {renderSection(
        'Alternatives',
        'Need extra days or a higher budget — adjust trip details to make these comfortable.',
        alternatives,
        'text-[#94A3B8]',
      )}
    </div>
  )
}
