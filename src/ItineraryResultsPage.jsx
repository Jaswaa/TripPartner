import { lazy, Suspense, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BedDouble,
  Bus,
  Calendar,
  Camera,
  Car,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Coffee,
  Compass,
  Download,
  ExternalLink,
  Lightbulb,
  MapPin,
  Mountain,
  Navigation,
  ShoppingBag,
  Sparkles,
  TrainFront,
  TrendingDown,
  TrendingUp,
  Users,
  Utensils,
  Wallet,
  Waves,
  X,
} from 'lucide-react'
import TravelAssistant from './TravelAssistant.jsx'
import DestinationImage from './DestinationImage.jsx'
const GroupManagerTab = lazy(() => import('./GroupManagerTab.jsx'))
import BrandMark from './components/ui/BrandMark.jsx'
import { AnimatedCounter, CategoryDonutChart } from './components/ui/Animations.jsx'
import { StatusNotice } from './components/ui/Primitives.jsx'
import { categorizeItineraryActivity } from '../shared/groupFinance.js'
import {
  isGenericAccommodationLocation,
  normalizeCityDisplayName,
  parseCircuitDestinations,
} from '../shared/circuitPlanner.js'
import { FEASIBILITY_META } from './components/feasibilityMeta.js'

const navigationTabs = [
  { id: 'itinerary', label: 'Itinerary', icon: Calendar },
  { id: 'budget', label: 'Budget', icon: Wallet },
  { id: 'route', label: 'Route & Map', icon: Navigation },
  { id: 'tips', label: 'Travel Tips', icon: Lightbulb },
  { id: 'group', label: 'Expense Tracker', icon: Users },
]

const dayTypeLabels = {
  arrival: 'Arrival day',
  sightseeing: 'Full sightseeing day',
  departure: 'Departure day',
  arrival_and_departure: 'Arrival & departure',
}

const CATEGORY_COLORS = {
  Transportation: '#38BDF8',
  Accommodation: '#4ADE80',
  Food: '#FB7185',
  'Sightseeing and entry tickets': '#A78BFA',
  Activities: '#22D3EE',
  Miscellaneous: '#FBBF24',
}

const formatScheduleTime = (time) => {
  if (typeof time !== 'string' || !time.includes(':')) return ''
  const [hours, minutes] = time.split(':').map(Number)
  const displayHour = hours % 12 || 12
  const meridiem = hours < 12 ? 'AM' : 'PM'
  return `${displayHour}:${String(minutes).padStart(2, '0')} ${meridiem}`
}

const getDurationLabel = (startTime, endTime, endDayOffset = 0) => {
  if (typeof startTime !== 'string' || typeof endTime !== 'string') return ''
  const [sh, sm] = startTime.split(':').map(Number)
  const [eh, em] = endTime.split(':').map(Number)
  if ([sh, sm, eh, em].some((n) => !Number.isFinite(n))) return ''
  const totalMinutes = (eh * 60 + em) + (endDayOffset === 1 ? 1440 : 0) - (sh * 60 + sm)
  if (totalMinutes <= 0) return ''
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours === 0) return `${minutes}m`
  if (minutes === 0) return `${hours}h`
  return `${hours}h ${minutes}m`
}

// Approved Midnight Explorer activity colour system
const getActivityVisual = (title = '') => {
  const text = String(title).toLocaleLowerCase('en-IN')

  if (/breakfast|lunch|dinner|meal|food|cafe|restaurant|tiffin|snack/.test(text)) {
    return {
      label: 'Food',
      icon: Utensils,
      color: '#FB7185',
      borderClass: 'border-[#FB7185]/35',
      bgClass: 'bg-[#FB7185]/12',
      textClass: 'text-[#FB7185]',
    }
  }
  if (/freshen|wake up|get ready|pack|coffee|tea break|rest\b|break\b|relax|leisure/.test(text)) {
    return {
      label: 'Break',
      icon: Coffee,
      color: '#FBBF24',
      borderClass: 'border-[#FBBF24]/35',
      bgClass: 'bg-[#FBBF24]/12',
      textClass: 'text-[#FBBF24]',
    }
  }
  if (/train|railway|express/.test(text)) {
    return {
      label: 'Train',
      icon: TrainFront,
      color: '#38BDF8',
      borderClass: 'border-[#38BDF8]/35',
      bgClass: 'bg-[#38BDF8]/12',
      textClass: 'text-[#38BDF8]',
    }
  }
  if (/bus|coach|volvo/.test(text)) {
    return {
      label: 'Bus',
      icon: Bus,
      color: '#38BDF8',
      borderClass: 'border-[#38BDF8]/35',
      bgClass: 'bg-[#38BDF8]/12',
      textClass: 'text-[#38BDF8]',
    }
  }
  if (/travel|transfer|drive|depart|journey|return|pickup|drop|ride|commute|arrival|arrive|boarding|board\b|flight/.test(text)) {
    return {
      label: 'Transport',
      icon: Car,
      color: '#38BDF8',
      borderClass: 'border-[#38BDF8]/35',
      bgClass: 'bg-[#38BDF8]/12',
      textClass: 'text-[#38BDF8]',
    }
  }
  if (/sleep|overnight|hotel|homestay|resort|check-in|check in|check out|checkout|stay|accommodation|lodge/.test(text)) {
    return {
      label: 'Stay',
      icon: BedDouble,
      color: '#4ADE80',
      borderClass: 'border-[#4ADE80]/35',
      bgClass: 'bg-[#4ADE80]/12',
      textClass: 'text-[#4ADE80]',
    }
  }
  if (/waterfall|falls\b|raft|trek|hike|adventure|kayak|boat|zip|safari|cycle|ski|swim|beach/.test(text)) {
    return {
      label: 'Adventure',
      icon: /waterfall|falls\b|lake|beach|boat|kayak|raft/.test(text) ? Waves : Mountain,
      color: '#22D3EE',
      borderClass: 'border-[#22D3EE]/35',
      bgClass: 'bg-[#22D3EE]/12',
      textClass: 'text-[#22D3EE]',
    }
  }
  if (/shop|market|bazaar|souvenir/.test(text)) {
    return {
      label: 'Shopping',
      icon: ShoppingBag,
      color: '#A78BFA',
      borderClass: 'border-[#A78BFA]/35',
      bgClass: 'bg-[#A78BFA]/12',
      textClass: 'text-[#A78BFA]',
    }
  }
  return {
    label: 'Sightseeing',
    icon: Camera,
    color: '#A78BFA',
    borderClass: 'border-[#A78BFA]/35',
    bgClass: 'bg-[#A78BFA]/12',
    textClass: 'text-[#A78BFA]',
  }
}

function DestinationHero({ destination, imageName, title, overview, departureLocation, days, travellers }) {
  const cleanDeparture = normalizeCityDisplayName(departureLocation)
  return (
    <section
      className="relative isolate flex min-h-[300px] items-end overflow-hidden rounded-[2rem] border border-[#334155]/70
      bg-[#10192B] text-[#F1F5F9] shadow-2xl shadow-black/40 sm:min-h-[360px]"
    >
      <DestinationImage
        name={imageName || destination}
        eager
        showAttribution
        attributionPosition="bottom-right"
        placeholderLabel={destination}
        overlayClassName="bg-gradient-to-t from-[#0B1120] via-[#0B1120]/60 to-[#0B1120]/25"
        className="absolute inset-0 h-full w-full"
      />
      <div className="relative z-10 w-full px-6 py-7 sm:px-10 sm:py-10 lg:px-12">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-2 rounded-full border border-[#FF9F43]/35 bg-[#0B1120]/70 px-3 py-1.5 text-xs font-semibold text-[#F1F5F9] backdrop-blur-sm">
            <Sparkles className="h-3.5 w-3.5 text-[#FF9F43]" aria-hidden="true" />
            Personalized itinerary
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#0B1120]/70 px-3 py-1.5 text-xs font-medium text-[#94A3B8] backdrop-blur-sm">
            <MapPin className="h-3.5 w-3.5 text-[#38BDF8]" aria-hidden="true" />
            <span className="text-[#F1F5F9]">{cleanDeparture}</span>
            <ArrowRight className="h-3 w-3 text-[#FF9F43]" aria-hidden="true" />
            <span className="text-[#F1F5F9]">{destination}</span>
          </span>
        </div>

        <h1 className="mt-5 font-display text-3xl font-bold tracking-tight text-[#F1F5F9] sm:text-5xl lg:text-[3.2rem]">
          {destination}
        </h1>
        <p className="mt-2 font-display text-base font-semibold text-[#FF9F43] sm:text-lg">{title}</p>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#F1F5F9]/80">{overview}</p>
        <p className="mt-4 text-xs font-medium text-[#94A3B8]">
          {days} {Number(days) === 1 ? 'day' : 'days'} · {travellers}{' '}
          {Number(travellers) === 1 ? 'traveller' : 'travellers'} · India
        </p>
      </div>
    </section>
  )
}

function SummaryCard({ icon: Icon, label, value, numericValue, formatter, accentColor = 'text-[#FF9F43]', iconBg = 'bg-[#FF9F43]/12 border-[#FF9F43]/25' }) {
  return (
    <article className="flex items-start gap-3.5 rounded-2xl border border-[#334155] bg-[#172337] p-4 shadow-md shadow-black/15 transition hover:border-[#475569]">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${iconBg} ${accentColor}`} aria-hidden="true">
        <Icon className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#94A3B8]">{label}</p>
        <p className="tp-tabular mt-1 font-display text-base font-bold leading-snug tracking-tight text-[#F1F5F9] sm:text-xl">
          {numericValue !== undefined ? (
            <AnimatedCounter value={numericValue} formatter={formatter} />
          ) : (
            value
          )}
        </p>
      </div>
    </article>
  )
}

function TimelineActivity({ activity, index }) {
  const [expanded, setExpanded] = useState(false)
  const visual = getActivityVisual(activity.title)
  const Icon = visual.icon
  const durationLabel = getDurationLabel(activity.startTime, activity.endTime, activity.endDayOffset)
  const hasLongDescription = typeof activity.description === 'string' && activity.description.length > 140

  return (
    <li className="relative">
      {/* Colour-coded node pinned on the vertical timeline spine */}
      <span
        aria-hidden="true"
        className={`absolute -left-[41px] top-5 flex h-8 w-8 items-center justify-center rounded-full border-2
        bg-[#0B1120] shadow-md sm:-left-[54px] sm:h-9 sm:w-9 ${visual.borderClass} ${visual.textClass}`}
      >
        <Icon className="h-4 w-4" />
      </span>

      <article
        style={{ animationDelay: `${Math.min(index * 45, 220)}ms` }}
        className="tp-animate-fade-up group rounded-2xl border border-[#334155] bg-[#172337] p-4 shadow-md shadow-black/15
        transition duration-200 hover:border-[#475569] hover:bg-[#1E2D45]/85 sm:p-5"
      >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${visual.borderClass} ${visual.bgClass} ${visual.textClass}`}>
                  {visual.label}
                </span>
                <span className="tp-tabular inline-flex items-center gap-1 text-xs font-semibold text-[#F1F5F9]">
                  <Clock className="h-3.5 w-3.5 text-[#94A3B8]" aria-hidden="true" />
                  <time>{formatScheduleTime(activity.startTime)}</time>
                  <span aria-hidden="true" className="text-[#64748B]">–</span>
                  <time>{formatScheduleTime(activity.endTime)}</time>
                  {activity.endDayOffset === 1 && (
                    <span className="ml-0.5 font-medium text-[#FBBF24]">(+1 day)</span>
                  )}
                </span>
                {durationLabel && (
                  <span className="rounded-md bg-[#0B1120]/70 px-2 py-0.5 text-[11px] font-medium text-[#94A3B8]">
                    {durationLabel}
                  </span>
                )}
              </div>

              <h4 className="mt-2 font-display text-base font-bold text-[#F1F5F9] sm:text-lg">
                {activity.title}
              </h4>
            </div>

            <span className="tp-tabular shrink-0 rounded-full border border-[#334155] bg-[#0B1120]/70 px-3 py-1.5 text-xs font-semibold text-[#F1F5F9]">
              Est. {`₹${Number(activity.estimatedCostGroupINR).toLocaleString('en-IN')}`}
            </span>
          </div>

          <p className={`mt-2.5 text-sm leading-6 text-[#94A3B8] ${!expanded && hasLongDescription ? 'line-clamp-2' : ''}`}>
            {activity.description}
          </p>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-[#F1F5F9]/85 sm:text-sm">
              <MapPin className="h-3.5 w-3.5 shrink-0" style={{ color: visual.color }} aria-hidden="true" />
              <span className="truncate">{activity.location}</span>
            </p>
            {hasLongDescription && (
              <button
                type="button"
                onClick={() => setExpanded((prev) => !prev)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#38BDF8] transition hover:text-[#7DD3FC]"
              >
                {expanded ? 'Show less' : 'More details'}
                {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
            )}
          </div>
        </article>
    </li>
  )
}

function BudgetKpiCard({ label, amount, description, icon: Icon, accentColor, iconBg, formatINR }) {
  return (
    <article className="rounded-3xl border border-[#334155] bg-[#172337] p-5 shadow-lg shadow-black/20 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#94A3B8]">{label}</p>
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${iconBg} ${accentColor}`} aria-hidden="true">
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <p className={`tp-tabular mt-3 font-display text-3xl font-bold tracking-tight ${accentColor}`}>
        <AnimatedCounter value={amount} formatter={formatINR} />
      </p>
      <p className="mt-2 text-xs leading-5 text-[#94A3B8]">{description}</p>
    </article>
  )
}

function ItineraryResultsPage({
  tripId,
  itinerary,
  departureLocation,
  destination,
  travellers,
  days,
  budget,
  budgetType,
  onBack,
  onClose,
  formatINR,
}) {
  const [activeTab, setActiveTab] = useState('itinerary')
  const [selectedDayNumber, setSelectedDayNumber] = useState(() => itinerary?.days?.[0]?.day ?? 1)
  const [pdfError, setPdfError] = useState('')

  const travellerCount = Math.max(Number(travellers), 1)
  const enteredBudget = Number(budget)
  const plannedTotalBudget = budgetType === 'total'
    ? enteredBudget
    : enteredBudget * travellerCount
  const plannedPerPersonBudget = budgetType === 'person'
    ? enteredBudget
    : enteredBudget / travellerCount
  const estimatedGroup = Number(itinerary.estimatedCostGroupINR) || 0
  const estimatedPerPerson = Number(itinerary.estimatedCostPerPersonINR) || 0
  const budgetDiff = Math.round(plannedTotalBudget - estimatedGroup)
  const shortfallGroup = Math.max(0, Math.round(estimatedGroup - plannedTotalBudget))
  const shortfallPerPerson = Math.max(0, Math.round(shortfallGroup / travellerCount))

  const isMultiDestination = itinerary?.tripMode === 'multi' && Array.isArray(itinerary?.destinations) && itinerary.destinations.length >= 2
  const circuitDestinations = isMultiDestination
    ? itinerary.destinations
    : parseCircuitDestinations(destination)
  const primaryHeroDestination = circuitDestinations[0] || destination
  const feasibilityMeta = isMultiDestination && itinerary?.feasibility?.rating
    ? (FEASIBILITY_META[itinerary.feasibility.rating] || FEASIBILITY_META.travel_intensive)
    : null
  const FeasibilityIcon = feasibilityMeta?.icon

  const mapsUrl = isMultiDestination && circuitDestinations.length >= 2
    ? `https://www.google.com/maps/dir/${[departureLocation, ...circuitDestinations, departureLocation].map(encodeURIComponent).join('/')}`
    : `https://www.google.com/maps/dir/${encodeURIComponent(departureLocation)}/${encodeURIComponent(destination)}`

  const itineraryDays = useMemo(() => (
    Array.isArray(itinerary?.days) ? itinerary.days : []
  ), [itinerary])

  const activeDay = itineraryDays.find((d) => d.day === selectedDayNumber) || itineraryDays[0]

  // Build real category breakdown from actual schedule activity estimates (zero fabricated categories)
  const categoryBreakdown = useMemo(() => {
    const totals = new Map()
    for (const day of itineraryDays) {
      for (const activity of Array.isArray(day.schedule) ? day.schedule : []) {
        const cost = Number(activity?.estimatedCostGroupINR) || 0
        if (cost <= 0) continue
        const category = categorizeItineraryActivity(activity)
        totals.set(category, (totals.get(category) || 0) + cost)
      }
    }
    return Array.from(totals.entries())
      .map(([label, value]) => ({
        label,
        value: Math.round(value),
        color: CATEGORY_COLORS[label] || '#94A3B8',
      }))
      .sort((a, b) => b.value - a.value)
  }, [itineraryDays])

  const maxDayCost = Math.max(
    1,
    ...itineraryDays.map((day) => Number(day.estimatedCostGroupINR) || 0),
  )

  const handleDownloadPdf = () => {
    setPdfError('')
    import('./itineraryPdf.js')
      .then(({ downloadTripItineraryPdf }) => {
        downloadTripItineraryPdf({
          itinerary,
          departureLocation,
          destination,
          travellers,
          days,
          budget,
          budgetType,
        })
      })
      .catch(() => {
        setPdfError('The PDF could not be created. Please try again.')
      })
  }

  return (
    <div className="min-h-screen overflow-x-clip bg-[#0B1120] text-[#F1F5F9]">
      <header className="sticky top-0 z-30 border-b border-[#334155]/70 bg-[#0B1120]/88 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3.5 py-3 sm:gap-3 sm:px-6 sm:py-3.5 lg:px-8">
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF9F43]"
          >
            <BrandMark size="sm" />
          </button>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="tp-btn-press inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#FF9F43] px-3.5 py-2 text-xs font-bold
              text-[#0B1120] shadow-md shadow-[#FF9F43]/15 hover:bg-[#FFB366] focus-visible:outline
              focus-visible:outline-2 focus-visible:outline-[#FF9F43] sm:px-4 sm:text-sm"
            >
              <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span><span className="hidden sm:inline">Download </span>PDF</span>
            </button>
            <button
              type="button"
              onClick={onBack}
              className="tp-btn-press inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#334155]
              bg-[#172337] px-2.5 text-xs font-semibold text-[#F1F5F9] hover:border-[#475569]
              sm:px-4 sm:text-sm"
              aria-label="Back"
            >
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Back</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close itinerary and return home"
              className="tp-btn-press flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#334155]
              bg-[#172337] text-[#94A3B8] hover:border-[#475569] hover:text-[#F1F5F9] focus-visible:outline
              focus-visible:outline-2 focus-visible:outline-[#FF9F43]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 pb-28 pt-6 sm:px-6 sm:pb-32 sm:pt-8 lg:px-8">
        {pdfError && <StatusNotice tone="error" className="mb-4">{pdfError}</StatusNotice>}

        <DestinationHero
          destination={isMultiDestination ? circuitDestinations.join(' → ') : normalizeCityDisplayName(destination)}
          imageName={primaryHeroDestination}
          title={isMultiDestination ? (itinerary.circuitName || itinerary.title) : itinerary.title}
          overview={itinerary.overview}
          departureLocation={normalizeCityDisplayName(departureLocation)}
          days={days}
          travellers={travellers}
        />

        {isMultiDestination && (
          <section
            aria-label="Circuit overview"
            className="mt-4 rounded-2xl border border-[#334155] bg-[#172337] p-4 shadow-md shadow-black/15"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-[#F1F5F9]">
                <span className="rounded-full border border-[#38BDF8]/35 bg-[#38BDF8]/12 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#38BDF8]">
                  Circuit · {circuitDestinations.length} stops
                </span>
                {circuitDestinations.map((stop, idx) => (
                  <span key={stop} className="inline-flex items-center gap-1">
                    {idx > 0 && <ArrowRight className="h-3 w-3 text-[#FF9F43]" aria-hidden="true" />}
                    <span>{stop}</span>
                  </span>
                ))}
              </div>
              {feasibilityMeta && FeasibilityIcon && (
                <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${feasibilityMeta.badgeClass}`}>
                  <FeasibilityIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  {itinerary.feasibility.label || feasibilityMeta.label}
                  {itinerary.feasibility.estimatedTotalTravelHours > 0 && (
                    <span className="font-medium opacity-85"> · ~{itinerary.feasibility.estimatedTotalTravelHours}h est. transit</span>
                  )}
                </span>
              )}
            </div>
            {itinerary.feasibility?.reasons?.length > 0 && itinerary.feasibility.rating !== 'comfortable' && (
              <div className="mt-2.5 space-y-1 text-xs text-[#94A3B8]">
                {itinerary.feasibility.reasons.slice(0, 2).map((r) => <p key={r}>• {r}</p>)}
                {itinerary.feasibility.suggestions?.slice(0, 2).map((s) => (
                  <p key={s} className="text-[#FBBF24]">Suggestion: {s}</p>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Compact overview summary strip */}
        <section aria-label="Trip overview" className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <SummaryCard
            icon={Calendar}
            label="Duration"
            value={`${days} ${Number(days) === 1 ? 'day' : 'days'}`}
            accentColor="text-[#38BDF8]"
            iconBg="bg-[#38BDF8]/12 border-[#38BDF8]/25"
          />
          <SummaryCard
            icon={Users}
            label="Travellers"
            value={`${travellers} ${Number(travellers) === 1 ? 'traveller' : 'travellers'}`}
            accentColor="text-[#A78BFA]"
            iconBg="bg-[#A78BFA]/12 border-[#A78BFA]/25"
          />
          <SummaryCard
            icon={Wallet}
            label="Est. per person"
            numericValue={estimatedPerPerson}
            formatter={formatINR}
            accentColor="text-[#FF9F43]"
            iconBg="bg-[#FF9F43]/12 border-[#FF9F43]/25"
          />
          <SummaryCard
            icon={shortfallGroup > 0 ? TrendingUp : TrendingDown}
            label="Est. group total"
            numericValue={estimatedGroup}
            formatter={formatINR}
            accentColor={shortfallGroup > 0 ? 'text-[#FB7185]' : 'text-[#4ADE80]'}
            iconBg={shortfallGroup > 0 ? 'bg-[#FB7185]/12 border-[#FB7185]/25' : 'bg-[#4ADE80]/12 border-[#4ADE80]/25'}
          />
        </section>

        {/* Primary section tabs */}
        <nav
          className="tp-no-scrollbar -mx-1 mt-7 flex gap-2 overflow-x-auto border-b border-[#334155]/70 px-1 pb-3"
          role="tablist"
          aria-label="Itinerary sections"
        >
          {navigationTabs.map((tab) => {
            const Icon = tab.icon
            const isActive = activeTab === tab.id
            return (
              <button
                key={tab.id}
                id={`tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls="itinerary-tab-panel"
                onClick={() => setActiveTab(tab.id)}
                className={`tp-btn-press inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold
                focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF9F43] sm:px-5 ${
                  isActive
                    ? 'bg-[#FF9F43] text-[#0B1120] shadow-md shadow-[#FF9F43]/20'
                    : 'border border-[#334155] bg-[#172337] text-[#94A3B8] hover:border-[#475569] hover:text-[#F1F5F9]'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {tab.label}
              </button>
            )
          })}
        </nav>

        <div
          id="itinerary-tab-panel"
          role="tabpanel"
          aria-labelledby={`tab-${activeTab}`}
          className="mt-6"
        >
          {/* TAB 1: ITINERARY TIMELINE */}
          {activeTab === 'itinerary' && (
            <section aria-label="Day-wise itinerary" className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_310px] lg:items-start">
              <div className="min-w-0 space-y-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#FF9F43]">Your schedule</p>
                    <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#F1F5F9]">
                      Day-by-day timeline
                    </h2>
                  </div>

                  {/* Selectable horizontal Day tabs */}
                  <div className="tp-no-scrollbar flex w-full min-w-0 gap-2 overflow-x-auto pb-1 sm:w-auto sm:max-w-full" role="tablist" aria-label="Select trip day">
                    {itineraryDays.map((day) => {
                      const isDayActive = activeDay?.day === day.day
                      return (
                        <button
                          key={day.day}
                          type="button"
                          role="tab"
                          aria-selected={isDayActive}
                          onClick={() => setSelectedDayNumber(day.day)}
                          className={`tp-btn-press shrink-0 rounded-xl px-4 py-2 text-xs font-bold transition sm:text-sm ${
                            isDayActive
                              ? 'bg-[#FF9F43] text-[#0B1120] shadow-md shadow-[#FF9F43]/20'
                              : 'border border-[#334155] bg-[#172337] text-[#94A3B8] hover:border-[#FF9F43]/50 hover:text-[#F1F5F9]'
                          }`}
                        >
                          Day {day.day}{day.destination ? ` · ${day.destination}` : ''}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {activeDay && (
                  <article
                    key={activeDay.day}
                    className="tp-animate-fade-up overflow-hidden rounded-3xl border border-[#334155] bg-[#10192B]/80 shadow-xl shadow-black/20"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#334155] bg-[#172337] px-5 py-4 sm:px-6">
                      <div className="flex items-center gap-3.5">
                        <span className="font-display flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FF9F43] text-base font-bold text-[#0B1120]">
                          {activeDay.day}
                        </span>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#FF9F43]">
                              Day {activeDay.day}
                            </p>
                            {dayTypeLabels[activeDay.dayType] && (
                              <span className="rounded-full border border-[#334155] bg-[#0B1120]/60 px-2.5 py-0.5 text-[11px] font-semibold text-[#94A3B8]">
                                {dayTypeLabels[activeDay.dayType]}
                              </span>
                            )}
                          </div>
                          <h3 className="mt-0.5 font-display text-lg font-bold text-[#F1F5F9]">
                            {activeDay.title}
                          </h3>
                          {activeDay.stayLocation && (
                            <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-[#4ADE80]">
                              <BedDouble className="h-3.5 w-3.5" aria-hidden="true" />
                              Stay: {activeDay.stayLocation}
                            </p>
                          )}
                        </div>
                      </div>
                      <span className="tp-tabular rounded-full border border-[#38BDF8]/30 bg-[#38BDF8]/10 px-3.5 py-1.5 text-xs font-semibold text-[#38BDF8]">
                        Daily est. · {formatINR(activeDay.estimatedCostGroupINR)}
                      </span>
                    </div>

                    <ol
                      aria-label={`Day ${activeDay.day} hourly schedule`}
                      className="relative ml-5 space-y-4 border-l-2 border-[#334155] py-6 pl-7 pr-4 sm:ml-7 sm:space-y-5 sm:pl-9 sm:pr-6"
                    >
                      {activeDay.schedule.map((activity, index) => (
                        <TimelineActivity
                          key={`${activeDay.day}-${activity.startTime}-${activity.title}-${index}`}
                          activity={activity}
                          index={index}
                        />
                      ))}
                    </ol>
                  </article>
                )}

                {/* Legend for activity colours */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-[#334155]/70 bg-[#172337]/60 px-4 py-3 text-xs text-[#94A3B8]">
                  <span className="font-semibold text-[#F1F5F9]">Timeline key:</span>
                  {[
                    { label: 'Transport', color: '#38BDF8' },
                    { label: 'Stay', color: '#4ADE80' },
                    { label: 'Food', color: '#FB7185' },
                    { label: 'Sightseeing', color: '#A78BFA' },
                    { label: 'Adventure', color: '#22D3EE' },
                    { label: 'Breaks', color: '#FBBF24' },
                  ].map((item) => (
                    <span key={item.label} className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} aria-hidden="true" />
                      {item.label}
                    </span>
                  ))}
                </div>
              </div>

              {/* Compact sticky desktop sidebar */}
              <aside className="min-w-0 space-y-4 lg:sticky lg:top-24">
                <div className="rounded-3xl border border-[#334155] bg-[#172337] p-5 shadow-lg shadow-black/20">
                  <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#38BDF8]">Trip snapshot</p>
                  <p className="mt-2 font-display text-lg font-bold text-[#F1F5F9]">
                    {normalizeCityDisplayName(departureLocation)} <span className="text-[#FF9F43]">→</span> {destination}
                  </p>
                  <dl className="mt-4 space-y-2.5 border-t border-[#334155]/70 pt-4 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[#94A3B8]">Target budget</dt>
                      <dd className="tp-tabular font-semibold text-[#F1F5F9]">{formatINR(plannedTotalBudget)}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[#94A3B8]">Estimated total</dt>
                      <dd className="tp-tabular font-semibold text-[#F1F5F9]">{formatINR(estimatedGroup)}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[#94A3B8]">{shortfallGroup > 0 ? 'Est. shortfall' : 'Est. buffer'}</dt>
                      <dd className={`tp-tabular font-bold ${shortfallGroup > 0 ? 'text-[#FB7185]' : 'text-[#4ADE80]'}`}>
                        {shortfallGroup > 0 ? `+${formatINR(shortfallGroup)}` : formatINR(budgetDiff)}
                      </dd>
                    </div>
                  </dl>

                  <div className="mt-4 space-y-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('budget')}
                      className="tp-btn-press w-full rounded-xl border border-[#334155] bg-[#10192B] px-4 py-2.5 text-xs font-semibold text-[#F1F5F9] hover:border-[#38BDF8]/50 hover:text-[#38BDF8]"
                    >
                      Open Budget Dashboard
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadPdf}
                      className="tp-btn-press inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#FF9F43] px-4 py-2.5 text-xs font-bold text-[#0B1120] hover:bg-[#FFB366]"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      Export PDF Itinerary
                    </button>
                  </div>
                </div>

                <div className="rounded-3xl border border-[#334155] bg-[#172337] p-5">
                  <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#94A3B8]">Jump to day</p>
                  <ul className="mt-3 space-y-2">
                    {itineraryDays.map((day) => {
                      const isCurrent = activeDay?.day === day.day
                      return (
                        <li key={day.day}>
                          <button
                            type="button"
                            onClick={() => setSelectedDayNumber(day.day)}
                            className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${
                              isCurrent
                                ? 'border-[#FF9F43]/50 bg-[#FF9F43]/12 text-[#F1F5F9]'
                                : 'border-transparent bg-[#10192B]/60 text-[#94A3B8] hover:border-[#334155] hover:text-[#F1F5F9]'
                            }`}
                          >
                            <span className="truncate font-semibold">
                              Day {day.day}{day.destination ? ` · ${day.destination}` : ''}: {day.title}
                            </span>
                            <span className="tp-tabular shrink-0 font-bold text-[#FF9F43]">
                              {formatINR(day.estimatedCostGroupINR)}
                            </span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              </aside>
            </section>
          )}

          {/* TAB 2: BUDGET DASHBOARD */}
          {activeTab === 'budget' && (
            <section aria-label="Trip budget" className="space-y-6">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#FF9F43]">Cost overview</p>
                <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#F1F5F9]">
                  Budget dashboard
                </h2>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <BudgetKpiCard
                  label="Target group budget"
                  amount={plannedTotalBudget}
                  description={`${formatINR(plannedPerPersonBudget)} per person entered.`}
                  icon={Wallet}
                  accentColor="text-[#38BDF8]"
                  iconBg="bg-[#38BDF8]/12 border-[#38BDF8]/25"
                  formatINR={formatINR}
                />
                <BudgetKpiCard
                  label="Estimated group cost"
                  amount={estimatedGroup}
                  description={`${travellerCount} ${travellerCount === 1 ? 'traveller' : 'travellers'} across ${days} ${Number(days) === 1 ? 'day' : 'days'}.`}
                  icon={Compass}
                  accentColor="text-[#FF9F43]"
                  iconBg="bg-[#FF9F43]/12 border-[#FF9F43]/25"
                  formatINR={formatINR}
                />
                <BudgetKpiCard
                  label="Estimated per person"
                  amount={estimatedPerPerson}
                  description="Approximate share of the AI estimate."
                  icon={Users}
                  accentColor="text-[#A78BFA]"
                  iconBg="bg-[#A78BFA]/12 border-[#A78BFA]/25"
                  formatINR={formatINR}
                />
                <BudgetKpiCard
                  label={shortfallGroup > 0 ? 'Estimated shortfall' : 'Remaining buffer'}
                  amount={shortfallGroup > 0 ? shortfallGroup : Math.max(0, budgetDiff)}
                  description={
                    shortfallGroup > 0
                      ? `~${formatINR(shortfallPerPerson)}/person above target.`
                      : 'Fits within your entered target budget.'
                  }
                  icon={shortfallGroup > 0 ? TrendingUp : TrendingDown}
                  accentColor={shortfallGroup > 0 ? 'text-[#FB7185]' : 'text-[#4ADE80]'}
                  iconBg={shortfallGroup > 0 ? 'bg-[#FB7185]/12 border-[#FB7185]/25' : 'bg-[#4ADE80]/12 border-[#4ADE80]/25'}
                  formatINR={formatINR}
                />
              </div>

              {Number.isFinite(estimatedGroup) && plannedTotalBudget > 0 && (
                shortfallGroup > 0 ? (
                  <StatusNotice tone="warning">
                    Estimated shortfall: approximately <strong className="font-bold text-[#F1F5F9]">{formatINR(shortfallGroup)}</strong> for the group ({formatINR(shortfallPerPerson)} per person) above your target budget. Consider shared transport, budget stays, or fewer days to lower costs.
                  </StatusNotice>
                ) : (
                  <StatusNotice tone="success">
                    This estimated plan fits within your target budget, with approximately <strong className="font-bold text-[#F1F5F9]">{formatINR(budgetDiff)}</strong> buffer remaining for the group.
                  </StatusNotice>
                )
              )}

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <article className="min-w-0 rounded-3xl border border-[#334155] bg-[#172337] p-5 shadow-lg shadow-black/20 sm:p-6">
                  <h3 className="font-display text-lg font-bold text-[#F1F5F9]">Category breakdown</h3>
                  <p className="mt-1 text-xs text-[#94A3B8]">
                    Derived directly from scheduled itinerary activity estimates. Hover or focus a slice for details.
                  </p>
                  <div className="mt-5">
                    <CategoryDonutChart
                      items={categoryBreakdown}
                      centerLabel="Activities sum"
                      centerValue={formatINR(categoryBreakdown.reduce((sum, item) => sum + item.value, 0))}
                      formatter={formatINR}
                    />
                  </div>
                </article>

                <article className="min-w-0 rounded-3xl border border-[#334155] bg-[#172337] p-5 shadow-lg shadow-black/20 sm:p-6">
                  <h3 className="font-display text-lg font-bold text-[#F1F5F9]">Daily expense breakdown</h3>
                  <p className="mt-1 text-xs text-[#94A3B8]">
                    Estimated group cost for each day of your itinerary.
                  </p>
                  <div className="mt-5 space-y-4">
                    {itineraryDays.map((day) => {
                      const cost = Number(day.estimatedCostGroupINR) || 0
                      const widthPct = Math.round((cost / maxDayCost) * 100)
                      return (
                        <div key={day.day}>
                          <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
                            <span className="truncate font-medium text-[#F1F5F9]">
                              Day {day.day}{day.destination ? ` · ${day.destination}` : ''}: <span className="text-[#94A3B8]">{day.title}</span>
                            </span>
                            <span className="tp-tabular shrink-0 font-bold text-[#FF9F43]">
                              {formatINR(cost)}
                            </span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#0B1120]">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#FF9F43] to-[#38BDF8] transition-all duration-700"
                              style={{ width: `${Math.max(widthPct, cost > 0 ? 4 : 0)}%` }}
                            />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                  <p className="mt-6 rounded-xl border border-[#334155]/70 bg-[#10192B] p-3.5 text-xs leading-5 text-[#94A3B8]">
                    {itinerary.costEstimateNote} Estimates are approximate; confirm local prices before booking. Actual group expenses are tracked separately in the Expense Tracker tab.
                  </p>
                </article>
              </div>
            </section>
          )}

          {/* TAB 3: ROUTE & MAP */}
          {activeTab === 'route' && (
            <section aria-label="Route and map" className="space-y-6">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#38BDF8]">Route details</p>
                <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#F1F5F9]">
                  Your journey map
                </h2>
              </div>

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start">
                {/* Left summary card & route schematic */}
                <article className="min-w-0 rounded-3xl border border-[#334155] bg-[#172337] p-5 shadow-lg shadow-black/20 sm:p-6 lg:sticky lg:top-24">
                  <div className="tp-dot-grid relative overflow-hidden rounded-2xl border border-[#334155] bg-[#0B1120] p-5">
                    <div className="flex flex-col gap-5">
                      <div className="flex items-start gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#38BDF8]/40 bg-[#38BDF8]/15 text-[#38BDF8]">
                          <Navigation className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#94A3B8]">Departure</p>
                          <p className="font-display text-lg font-bold text-[#F1F5F9]">{normalizeCityDisplayName(departureLocation)}</p>
                        </div>
                      </div>

                      <div className="ml-4 flex items-center gap-3 border-l-2 border-dashed border-[#38BDF8]/50 py-2 pl-6">
                        <span className="rounded-full border border-[#334155] bg-[#172337] px-3 py-1 text-[11px] font-semibold text-[#94A3B8]">
                          Approximate corridor · not live GPS
                        </span>
                      </div>

                      {isMultiDestination && circuitDestinations.map((stop, idx) => (
                        <div key={stop} className="flex items-start gap-3">
                          <span className="tp-tabular flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#A78BFA]/40 bg-[#A78BFA]/15 text-xs font-bold text-[#A78BFA]">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#A78BFA]">Stop {idx + 1}</p>
                            <p className="font-display text-base font-bold text-[#F1F5F9]">{stop}</p>
                            {itinerary.transfers?.[idx]?.approxDistanceKm && (
                              <p className="text-[11px] text-[#94A3B8]">
                                From {itinerary.transfers[idx].from}: ~{itinerary.transfers[idx].approxDistanceKm.min}–{itinerary.transfers[idx].approxDistanceKm.max} km · ~{itinerary.transfers[idx].estimatedHours.min}–{itinerary.transfers[idx].estimatedHours.max}h est.
                              </p>
                            )}
                          </div>
                        </div>
                      ))}

                      <div className="flex items-start gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#FF9F43]/40 bg-[#FF9F43]/15 text-[#FF9F43]">
                          <MapPin className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#FF9F43]">
                            {isMultiDestination ? 'Return destination' : 'Destination'}
                          </p>
                          <p className="font-display text-lg font-bold text-[#F1F5F9]">
                            {normalizeCityDisplayName(isMultiDestination ? departureLocation : destination)}
                          </p>
                          {isMultiDestination && itinerary.transfers?.length > circuitDestinations.length && itinerary.transfers.at(-1)?.approxDistanceKm && (
                            <p className="text-[11px] text-[#94A3B8]">
                              From {itinerary.transfers.at(-1).from}: ~{itinerary.transfers.at(-1).approxDistanceKm.min}–{itinerary.transfers.at(-1).approxDistanceKm.max} km · ~{itinerary.transfers.at(-1).estimatedHours.min}–{itinerary.transfers.at(-1).estimatedHours.max}h est.
                            </p>
                          )}
                        </div>
                      </div>

                      {isMultiDestination && itinerary.feasibility?.totalRoundTripKm && (
                        <div className="rounded-xl border border-[#334155]/80 bg-[#172337] px-3.5 py-2.5 text-xs">
                          <p className="font-bold uppercase tracking-wider text-[10px] text-[#38BDF8]">Total estimated round trip</p>
                          <p className="tp-tabular mt-0.5 font-semibold text-[#F1F5F9]">
                            ~{itinerary.feasibility.totalRoundTripKm.min.toLocaleString('en-IN')}–{itinerary.feasibility.totalRoundTripKm.max.toLocaleString('en-IN')} km · ~{itinerary.feasibility.totalRoundTripHours?.min ?? itinerary.feasibility.estimatedTotalTravelHours}–{itinerary.feasibility.totalRoundTripHours?.max ?? itinerary.feasibility.estimatedTotalTravelHours}h est.
                          </p>
                          {itinerary.feasibility.extraTravelDaysNote && (
                            <p className="mt-1 text-[11px] text-[#FBBF24]">{itinerary.feasibility.extraTravelDaysNote}</p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <p className="mt-4 text-xs leading-5 text-[#94A3B8]">
                    Travel times and transport options are approximate estimates — confirm live routes, traffic, and schedules in Google Maps before setting off.
                  </p>

                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="tp-btn-press mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF9F43] px-5 py-3 text-sm font-bold text-[#0B1120] hover:bg-[#FFB366]"
                  >
                    Open directions in Google Maps
                    <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  </a>
                </article>

                {/* Right ordered daily stops timeline */}
                <article className="min-w-0 rounded-3xl border border-[#334155] bg-[#172337] p-5 shadow-lg shadow-black/20 sm:p-6">
                  <h3 className="font-display text-lg font-bold text-[#F1F5F9]">Ordered route stops by day</h3>
                  <p className="mt-1 text-xs text-[#94A3B8]">
                    Sightseeing and transfer stops in itinerary order. Distances between stops are not live navigation data.
                  </p>

                  <div className="mt-5 space-y-5">
                    {itineraryDays.map((day) => {
                      const stops = (Array.isArray(day.schedule) ? day.schedule : []).filter((activity) => (
                        activity?.location
                        && !/sleep|overnight|night stay|breakfast|lunch|dinner|rest|freshen|wake up/i.test(activity.title ?? '')
                      ))
                      return (
                        <div key={day.day} className="rounded-2xl border border-[#334155] bg-[#10192B]/80 p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="font-display text-sm font-bold text-[#FF9F43]">
                              Day {day.day}{day.destination ? ` · ${day.destination}` : ''} · <span className="text-[#F1F5F9]">{day.title}</span>
                            </p>
                            <span className="text-[11px] font-medium text-[#94A3B8]">
                              {stops.length} {stops.length === 1 ? 'stop' : 'stops'}
                            </span>
                          </div>
                          {stops.length === 0 ? (
                            <p className="mt-2.5 text-xs text-[#94A3B8]">No intermediate stops listed.</p>
                          ) : (
                            <ol className="relative ml-3 mt-3 space-y-2.5 border-l-2 border-[#334155] pl-5">
                              {stops.map((stop, idx) => {
                                const stopDestination = day.destination || (isMultiDestination ? circuitDestinations[0] : destination)
                                const stopQuery = `${stop.location}, ${stopDestination}`
                                const stopMapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(stopQuery)}`
                                const visual = getActivityVisual(stop.title)
                                return (
                                  <li key={`${day.day}-${idx}-${stop.title}`} className="relative flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#334155]/60 bg-[#172337] px-3 py-2.5">
                                    <span
                                      aria-hidden="true"
                                      className="tp-tabular absolute -left-[31px] flex h-5 w-5 items-center justify-center rounded-full border border-[#334155] bg-[#0B1120] text-[10px] font-bold"
                                      style={{ color: visual.color }}
                                    >
                                      {idx + 1}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                      <p className="truncate text-sm font-semibold text-[#F1F5F9]">{stop.title}</p>
                                      <p className="truncate text-xs text-[#94A3B8]">
                                        {stop.location} · {formatScheduleTime(stop.startTime)}
                                      </p>
                                    </div>
                                    {!isGenericAccommodationLocation(stop.location, stop.title) ? (
                                      <a
                                        href={stopMapUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#38BDF8]/30 bg-[#38BDF8]/10 px-2.5 py-1 text-xs font-semibold text-[#38BDF8] transition hover:bg-[#38BDF8]/20"
                                      >
                                        Map
                                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                      </a>
                                    ) : (
                                      <span className="shrink-0 text-[10px] font-medium text-[#64748B]">General stay</span>
                                    )}
                                  </li>
                                )
                              })}
                            </ol>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </article>
              </div>
            </section>
          )}

          {/* TAB 4: TRAVEL TIPS */}
          {activeTab === 'tips' && (
            <section aria-label="Travel tips" className="space-y-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#FBBF24]">Before you go</p>
                <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#F1F5F9]">Travel tips</h2>
              </div>
              <div className="grid gap-4">
                {itineraryDays.map((day) => (
                  <article key={day.day} className="rounded-3xl border border-[#334155] bg-[#172337] p-5 shadow-lg shadow-black/20 sm:p-6">
                    <h3 className="font-display text-lg font-bold text-[#F1F5F9]">
                      <span className="text-[#FF9F43]">Day {day.day}:</span> {day.title}
                    </h3>
                    <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
                      {(Array.isArray(day.travelTips) ? day.travelTips : []).map((tip) => (
                        <li
                          key={tip}
                          className="flex gap-3 rounded-2xl border border-[#334155]/80 bg-[#10192B]/80 p-3.5 text-sm leading-5 text-[#F1F5F9]/90"
                        >
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#4ADE80]" aria-hidden="true" />
                          <span>{tip}</span>
                        </li>
                      ))}
                    </ul>
                    {(!Array.isArray(day.travelTips) || day.travelTips.length === 0) && (
                      <p className="mt-3 text-sm text-[#94A3B8]">No tips were provided for this day.</p>
                    )}
                  </article>
                ))}
              </div>
            </section>
          )}

          {/* TAB 5: EXPENSE TRACKER */}
          {activeTab === 'group' && tripId && (
            <Suspense
              fallback={(
                <section className="rounded-3xl border border-[#334155] bg-[#172337] p-10 text-center" role="status">
                  <Compass className="tp-compass-drift mx-auto mb-3 h-8 w-8 text-[#FF9F43]" aria-hidden="true" />
                  <p className="text-sm font-medium text-[#94A3B8]">Loading expense tracker…</p>
                </section>
              )}
            >
              <GroupManagerTab key={tripId} tripId={tripId} />
            </Suspense>
          )}
        </div>
      </main>

      <TravelAssistant
        key={tripId}
        tripId={tripId}
        destination={destination}
        departureLocation={departureLocation}
        days={days}
        travellers={travellers}
        budgetPerPersonINR={budgetType === 'person' ? Number(budget) : Number(budget) / Number(travellers)}
        totalGroupBudgetINR={budgetType === 'total' ? Number(budget) : Number(budget) * Number(travellers)}
      />
    </div>
  )
}

export default ItineraryResultsPage
