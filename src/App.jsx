import { useState, useEffect, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  MapPin,
  Menu,
  MessageSquareText,
  Navigation,
  Sparkles,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import './App.css'
import ItineraryResultsPage from './ItineraryResultsPage.jsx'
import { getIndianCityState, INDIAN_STATES } from '../shared/indianLocations.js'
import { TRIP_LIMITS } from '../shared/tripLimits.js'
import destinations from './destinations.js'
import { useAuth } from './auth/useAuth.js'
import { requestItineraryWithSessionRecovery } from './itineraryAuthRecovery.js'
import { postTripRequest } from './tripApi.js'
import DestinationImage from './DestinationImage.jsx'
import {
  CircuitRecommendationCards,
  MultiDestinationBuilder,
  PlanningModeToggle,
} from './components/MultiDestinationPlanner.jsx'
import { FEASIBILITY_META } from './components/feasibilityMeta.js'
import {
  dedupeDestinations,
  formatCircuitDestinationLabel,
  normalizeCityDisplayName,
} from '../shared/circuitPlanner.js'
import BrandMark from './components/ui/BrandMark.jsx'
import { Reveal, TravelLoader } from './components/ui/Animations.jsx'
import { SectionHeading, StatusNotice } from './components/ui/Primitives.jsx'
import {
  clearPendingItinerary,
  preparePendingItinerary,
  readPendingItinerary,
  savePendingItinerary,
  schedulePendingItineraryResume,
} from './pendingItinerary.js'

const HERO_DESTINATIONS = ['Kashmir', 'Munnar', 'Goa', 'Hampi', 'Jaipur']

const FEATURE_HIGHLIGHTS = [
  {
    icon: Calendar,
    title: 'AI itinerary planning',
    description: 'Realistic day-by-day timelines with arrival, sightseeing, meals, rest, and return travel legs tailored to your trip length.',
    accent: 'text-[#A78BFA]',
    bg: 'bg-[#A78BFA]/12 border-[#A78BFA]/25',
  },
  {
    icon: Wallet,
    title: 'Smart budget planning',
    description: 'Clear target vs. estimated comparisons, category donut charts, daily cost bars, and honest shortfall alerts before you book.',
    accent: 'text-[#4ADE80]',
    bg: 'bg-[#4ADE80]/12 border-[#4ADE80]/25',
  },
  {
    icon: Navigation,
    title: 'Route & map ordering',
    description: 'Organized departure-to-destination corridors with numbered daily sightseeing stops and direct Google Maps links.',
    accent: 'text-[#38BDF8]',
    bg: 'bg-[#38BDF8]/12 border-[#38BDF8]/25',
  },
  {
    icon: Users,
    title: 'Expense tracker',
    description: 'Log total group expenses, split equally across travellers, rename members, and record partial or full payments effortlessly.',
    accent: 'text-[#FF9F43]',
    bg: 'bg-[#FF9F43]/12 border-[#FF9F43]/25',
  },
  {
    icon: MessageSquareText,
    title: 'AI travel assistant',
    description: 'Ask follow-up questions about packing, food, alternative waterfalls, or budget cuts using the context of your generated trip.',
    accent: 'text-[#22D3EE]',
    bg: 'bg-[#22D3EE]/12 border-[#22D3EE]/25',
  },
]

const HOW_IT_WORKS_STEPS = [
  {
    step: '01',
    title: 'Share trip essentials',
    description: 'Enter your group size, travel days, budget, and boarding city — no cluttered forms or endless preferences.',
    accent: 'text-[#FF9F43] border-[#FF9F43]/35 bg-[#FF9F43]/10',
  },
  {
    step: '02',
    title: 'Pick or discover a place',
    description: 'Go straight to a destination you already know, or let TripPartner surface curated Indian escapes tailored to your state and budget.',
    accent: 'text-[#38BDF8] border-[#38BDF8]/35 bg-[#38BDF8]/10',
  },
  {
    step: '03',
    title: 'Plan, split & travel',
    description: 'Review your connected timeline, track group payments, export a clean PDF itinerary, and chat with TripPartner AI.',
    accent: 'text-[#4ADE80] border-[#4ADE80]/35 bg-[#4ADE80]/10',
  },
]

const formatINR = (amount) => `₹${Number(amount).toLocaleString('en-IN')}`
const blurNumberInputOnWheel = (event) => event.currentTarget.blur()
const INITIAL_RECOMMENDATION_COUNT = 10

const plannerInputClass = (hasError) => (
  `h-12 w-full rounded-xl border bg-[#0B1120] px-4 text-[#F1F5F9] placeholder:text-[#64748B] outline-none
  transition focus:ring-4 focus:ring-[#FF9F43]/15 ${
    hasError
      ? 'border-[#FB7185] focus:border-[#FB7185]'
      : 'border-[#334155] focus:border-[#FF9F43]'
  }`
)

const isValidRecommendationList = (places) => (
  Array.isArray(places)
  && places.length >= 1
  && places.length <= 40
  && places.every((place) => (
    place
    && typeof place.name === 'string'
    && place.name.trim()
  ))
  && new Set(places.map((place) => (
    place.name.trim().toLocaleLowerCase('en-IN')
  ))).size === places.length
)

const isValidGeneratedItinerary = (itinerary, expectedDays) => (
  itinerary
  && Array.isArray(itinerary.days)
  && itinerary.days.length === expectedDays
  && itinerary.days.every((day, index) => (
    day
    && day.day === index + 1
    && ['arrival', 'sightseeing', 'departure', 'arrival_and_departure'].includes(day.dayType)
    && Array.isArray(day.schedule)
    && day.schedule.length > 0
    && day.schedule.every((activity) => (
      activity
      && typeof activity.startTime === 'string'
      && typeof activity.endTime === 'string'
      && [0, 1].includes(activity.endDayOffset)
      && typeof activity.title === 'string'
      && typeof activity.description === 'string'
      && typeof activity.location === 'string'
      && Number.isFinite(activity.estimatedCostGroupINR)
    ))
  ))
)

function App() {
  const {
    user,
    status: authStatus,
    csrfToken,
    ensureCsrfToken,
    revalidateSession,
    invalidateSession,
  } = useAuth()
  const navigate = useNavigate()
  const [savedPending] = useState(readPendingItinerary)
  const initialPlanner = savedPending?.planner ?? {}
  const pendingItineraryRef = useRef(savedPending)
  const itineraryGenerationRef = useRef(null)
  const authRedirectStartedRef = useRef(false)
  const [showPlanner, setShowPlanner] = useState(Boolean(savedPending?.planner))
  const [selectedDestination, setSelectedDestination] = useState(null)
  const exploreSectionRef = useRef(null)
  const [showAllDestinations, setShowAllDestinations] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [navScrolled, setNavScrolled] = useState(false)
  const [activeHeroIndex, setActiveHeroIndex] = useState(0)
  const [currentStep, setCurrentStep] = useState(savedPending?.planner ? 'planning' : 'details')
  const [tripMode, setTripMode] = useState(initialPlanner.tripMode === 'multi' ? 'multi' : 'single')
  const [circuitApproach, setCircuitApproach] = useState(
    initialPlanner.circuitApproach ?? 'ai_suggested',
  )
  const [allowInterstate, setAllowInterstate] = useState(Boolean(initialPlanner.allowInterstate))
  const [durationBasis, setDurationBasis] = useState(
    initialPlanner.durationBasis === 'sightseeing_excluding_overnight'
      ? 'sightseeing_excluding_overnight'
      : 'total_including_travel',
  )
  const [primaryDestination, setPrimaryDestination] = useState(
    initialPlanner.primaryDestination ?? '',
  )
  const [customDestinations, setCustomDestinations] = useState(
    Array.isArray(initialPlanner.customDestinations) ? initialPlanner.customDestinations : [],
  )
  const [circuitRecommendations, setCircuitRecommendations] = useState(
    Array.isArray(initialPlanner.circuitRecommendations) ? initialPlanner.circuitRecommendations : [],
  )
  const [circuitSections, setCircuitSections] = useState(initialPlanner.circuitSections ?? null)
  const [selectedCircuit, setSelectedCircuit] = useState(initialPlanner.selectedCircuit ?? null)
  const [destinationChoice, setDestinationChoice] = useState(initialPlanner.destinationChoice ?? '')
  const [destination, setDestination] = useState(initialPlanner.destination ?? '')
  const [selectedRecommendation, setSelectedRecommendation] = useState(
    initialPlanner.selectedRecommendation ?? '',
  )
  const [departureLocation, setDepartureLocation] = useState(
    initialPlanner.departureLocation ?? '',
  )
  const [selectedExploreState, setSelectedExploreState] = useState(
    initialPlanner.selectedExploreState ?? '',
  )
  const [travellers, setTravellers] = useState(initialPlanner.travellers ?? 1)
  const [days, setDays] = useState(initialPlanner.days ?? '')
  const [budget, setBudget] = useState(initialPlanner.budget ?? '')
  const [budgetType, setBudgetType] = useState(initialPlanner.budgetType ?? 'person')
  const [formErrors, setFormErrors] = useState({})
  const [recommendations, setRecommendations] = useState(
    Array.isArray(initialPlanner.recommendations) ? initialPlanner.recommendations : [],
  )
  const [showAllRecommendations, setShowAllRecommendations] = useState(
    Boolean(initialPlanner.showAllRecommendations),
  )
  const [recommendationNotice, setRecommendationNotice] = useState('')
  const [recommendationIsOffline, setRecommendationIsOffline] = useState(false)
  const [generatedItinerary, setGeneratedItinerary] = useState(null)
  const [generatedTripId, setGeneratedTripId] = useState('')
  const [apiError, setApiError] = useState('')
  const [generationElapsedSec, setGenerationElapsedSec] = useState(0)
  const apiRequestController = useRef(null)
  const [recommendationRequestOrigin, setRecommendationRequestOrigin] = useState(
    initialPlanner.recommendationRequestOrigin ?? 'departure',
  )
  const isPlannerModalOpen = showPlanner && currentStep !== 'itinerary'

  useEffect(() => {
    const timer = window.setInterval(() => {
      setActiveHeroIndex((index) => (index + 1) % HERO_DESTINATIONS.length)
    }, 6000)

    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    const handleScroll = () => setNavScrolled(window.scrollY > 18)
    handleScroll()
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  useEffect(() => {
    if (currentStep !== 'generating') {
      return undefined
    }
    const startedAt = Date.now()
    const timer = window.setInterval(() => {
      setGenerationElapsedSec(Math.floor((Date.now() - startedAt) / 1000))
    }, 1000)
    return () => {
      window.clearInterval(timer)
      setGenerationElapsedSec(0)
    }
  }, [currentStep])

  // Close and reset planner
  const closePlanner = () => {
    clearPendingItinerary()
    pendingItineraryRef.current = null
    apiRequestController.current?.abort()
    apiRequestController.current = null
    setShowPlanner(false)
    setCurrentStep('details')
    setTripMode('single')
    setCircuitApproach('ai_suggested')
    setAllowInterstate(false)
    setDurationBasis('total_including_travel')
    setPrimaryDestination('')
    setCustomDestinations([])
    setCircuitRecommendations([])
    setCircuitSections(null)
    setSelectedCircuit(null)
    setDestinationChoice('')
    setDestination('')
    setSelectedRecommendation('')
    setDepartureLocation('')
    setSelectedExploreState('')
    setRecommendationRequestOrigin('departure')
    setTravellers(1)
    setDays('')
    setBudget('')
    setBudgetType('person')
    setFormErrors({})
    setRecommendations([])
    setShowAllRecommendations(false)
    setRecommendationNotice('')
    setGeneratedItinerary(null)
    setGeneratedTripId('')
    setApiError('')
  }

  const startPlanningForDestination = (place) => {
    setTripMode('single')
    setSelectedCircuit(null)
    setCircuitRecommendations([])
    setDestinationChoice('yes')
    setDestination(place.name)
    setCurrentStep('details')
    setApiError('')
    setFormErrors({})
    setShowPlanner(true)
  }

  useEffect(() => {
    if (!selectedDestination) {
      return
    }

    exploreSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [selectedDestination])

  useEffect(() => {
    if (!mobileMenuOpen) {
      return undefined
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false)
      }
    }
    const handleResize = () => {
      if (window.innerWidth >= 768) {
        setMobileMenuOpen(false)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('resize', handleResize)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('resize', handleResize)
    }
  }, [mobileMenuOpen])

  useEffect(() => {
    if (!isPlannerModalOpen) {
      return undefined
    }

    const previousBodyOverflow = document.body.style.overflow
    const previousDocumentOverflow = document.documentElement.style.overflow
    document.body.style.overflow = 'hidden'
    document.documentElement.style.overflow = 'hidden'

    return () => {
      document.body.style.overflow = previousBodyOverflow
      document.documentElement.style.overflow = previousDocumentOverflow
    }
  }, [isPlannerModalOpen])

  useEffect(() => () => apiRequestController.current?.abort(), [])

  const selectDestinationChoice = (choice) => {
    setDestinationChoice(choice)
    setFormErrors((errors) => ({ ...errors, destinationChoice: undefined }))
  }

  const updateTravellers = (value) => {
    setTravellers(value)
  }

  const handleContinue = (event) => {
    event.preventDefault()
    setApiError('')

    const errors = {}

    if (!travellers || !Number.isInteger(Number(travellers)) || Number(travellers) < TRIP_LIMITS.MIN_TRAVELLERS || Number(travellers) > TRIP_LIMITS.MAX_TRAVELLERS) {
      errors.travellers = `Enter between ${TRIP_LIMITS.MIN_TRAVELLERS} and ${TRIP_LIMITS.MAX_TRAVELLERS} travellers.`
    }

    if (!days || !Number.isInteger(Number(days)) || Number(days) < TRIP_LIMITS.MIN_DAYS || Number(days) > TRIP_LIMITS.MAX_DAYS) {
      errors.days = `Enter between ${TRIP_LIMITS.MIN_DAYS} and ${TRIP_LIMITS.MAX_DAYS} days.`
    }

    if (!budget || !Number.isFinite(Number(budget)) || Number(budget) < TRIP_LIMITS.MIN_BUDGET_INR || Number(budget) > TRIP_LIMITS.MAX_BUDGET_INR) {
      errors.budget = `Enter a budget between ₹${TRIP_LIMITS.MIN_BUDGET_INR} and ₹${TRIP_LIMITS.MAX_BUDGET_INR.toLocaleString('en-IN')}.`
    }

    setFormErrors(errors)

    if (Object.keys(errors).length === 0) {
      setCurrentStep('departure')
    }
  }

  const runRecommendationRequest = async (payload, returnStep, onSuccess) => {
    if (apiRequestController.current) {
      return
    }

    const controller = new AbortController()
    apiRequestController.current = controller
    setRecommendationRequestOrigin(returnStep)
    setApiError('')
    setRecommendationNotice('')
    setCurrentStep('recommendations-loading')

    try {
      const token = csrfToken || await ensureCsrfToken()
      const data = await postTripRequest(payload, controller.signal, undefined, token)
      onSuccess(data)
    } catch (error) {
      if (error.name === 'AbortError') {
        return
      }

      setApiError(error.message)
      setCurrentStep(returnStep)
    } finally {
      if (apiRequestController.current === controller) {
        apiRequestController.current = null
      }
    }
  }

  const showRecommendations = (places, notice = '', isOffline = false) => {
    if (!isValidRecommendationList(places)) {
      throw new Error('The API returned invalid destination recommendations.')
    }

    setRecommendations(places)
    setShowAllRecommendations(false)
    setRecommendationNotice(notice)
    setRecommendationIsOffline(Boolean(isOffline))
    setSelectedRecommendation('')
    setFormErrors({})
    setCurrentStep('recommendations')
  }

  const requestStateRecommendations = (state, returnStep) => {
    runRecommendationRequest({
      mode: 'recommendations',
      departureLocation: departureLocation.trim(),
      departureState: getIndianCityState(departureLocation) || undefined,
      selectedState: state,
      travellers: Number(travellers),
      days: Number(days),
      budget: Number(budget),
      budgetType,
    }, returnStep, (data) => {
      if (data.recommendationScope !== 'selected_state' || data.selectedState !== state) {
        throw new Error('The API returned destinations for a different state.')
      }

      showRecommendations(
        data.recommendations,
        data.warning,
        data.isOfflineEstimate ?? data.recommendationSource === 'curated_catalogue',
      )
    })
  }

  const continueFromRecommendations = () => {
    if (!selectedRecommendation) {
      setFormErrors({ selectedRecommendation: 'Choose a destination to continue.' })
      return
    }

    setFormErrors({})
    setCurrentStep('planning')
  }

  const requestCircuitRecommendations = (returnStep) => {
    const cleanedCustom = dedupeDestinations(customDestinations).unique
    runRecommendationRequest({
      mode: 'circuit-recommendations',
      approach: circuitApproach,
      departureLocation: departureLocation.trim(),
      departureState: getIndianCityState(departureLocation) || undefined,
      selectedState: selectedExploreState || undefined,
      allowInterstate,
      primaryDestination: primaryDestination.trim() || undefined,
      customDestinations: circuitApproach === 'custom' ? cleanedCustom : undefined,
      travellers: Number(travellers),
      days: Number(days),
      budget: Number(budget),
      budgetType,
      durationBasis,
    }, returnStep, (data) => {
      if (!Array.isArray(data.circuits) || data.circuits.length === 0) {
        throw new Error('No matching multi-destination circuits were found for these filters.')
      }

      setCircuitRecommendations(data.circuits)
      setCircuitSections(data.sections ?? null)
      setRecommendationNotice(data.warning || '')
      setRecommendationIsOffline(
        Boolean(data.isOfflineEstimate ?? data.recommendationSource === 'deterministic_catalogue'),
      )
      setSelectedCircuit(data.circuits.length === 1 ? data.circuits[0] : null)
      setFormErrors({})
      setCurrentStep('circuit-recommendations')
    })
  }

  const continueFromCircuits = () => {
    if (!selectedCircuit) {
      setFormErrors({ selectedCircuit: 'Choose a travel circuit to continue.' })
      return
    }

    setFormErrors({})
    setCurrentStep('planning')
  }

  const handleDepartureContinue = (event) => {
    event.preventDefault()
    setApiError('')

    const errors = {}
    if (!departureLocation.trim()) {
      errors.departureLocation = 'Please enter your departure city.'
    }

    if (tripMode === 'multi') {
      if (circuitApproach === 'ai_suggested' && !selectedExploreState && !allowInterstate) {
        errors.circuit = 'Choose a state to explore, or enable interstate circuits.'
      }
      if (circuitApproach === 'primary_destination' && !primaryDestination.trim()) {
        errors.circuit = 'Enter a primary destination to build a circuit around.'
      }
      if (circuitApproach === 'custom') {
        const cleaned = dedupeDestinations(customDestinations).unique
        if (cleaned.length < 2) {
          errors.circuit = 'Add at least 2 distinct destinations for a custom route.'
        } else if (cleaned.length > 6) {
          errors.circuit = 'Choose up to 6 destinations per circuit.'
        }
      }

      if (Object.keys(errors).length > 0) {
        setFormErrors(errors)
        return
      }

      setFormErrors({})
      setCircuitRecommendations([])
      setCircuitSections(null)
      setRecommendationNotice('')
      setSelectedCircuit(null)
      requestCircuitRecommendations('departure')
      return
    }

    if (!destinationChoice) {
      errors.destinationChoice = 'Choose whether you have a destination in mind.'
    }
    if (destinationChoice === 'yes' && !destination.trim()) {
      errors.destination = 'Please enter your destination.'
    }
    if (destinationChoice === 'no' && !selectedExploreState) {
      errors.selectedExploreState = 'Choose the state you want to explore.'
    }

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors)
      return
    }

    setFormErrors({})
    if (destinationChoice === 'yes') {
      setCurrentStep('planning')
      return
    }

    setRecommendations([])
    setShowAllRecommendations(false)
    setRecommendationNotice('')
    setSelectedRecommendation('')
    requestStateRecommendations(selectedExploreState, 'departure')
  }

  const goBack = () => {
    setFormErrors({})
    setApiError('')

    if (currentStep === 'generating' || currentStep === 'recommendations-loading') {
      apiRequestController.current?.abort()
      apiRequestController.current = null
      setCurrentStep(
        currentStep === 'generating' ? 'planning' : recommendationRequestOrigin,
      )
    } else if (currentStep === 'itinerary') {
      setCurrentStep('planning')
    } else if (currentStep === 'planning') {
      setCurrentStep(tripMode === 'multi' && circuitRecommendations.length > 0 ? 'circuit-recommendations' : 'departure')
    } else if (currentStep === 'recommendations' || currentStep === 'circuit-recommendations') {
      setCurrentStep('departure')
    } else {
      setCurrentStep('details')
    }
  }

  const isMultiMode = tripMode === 'multi' && Array.isArray(selectedCircuit?.destinations) && selectedCircuit.destinations.length >= 2
  const arrivalDestination = isMultiMode
    ? formatCircuitDestinationLabel(selectedCircuit.destinations, 120)
    : destinationChoice === 'yes'
      ? destination.trim()
      : selectedRecommendation?.name ?? ''
  const budgetPerPerson = budgetType === 'person'
    ? Number(budget)
    : Number(budget) / Number(travellers)
  const detectedDepartureState = getIndianCityState(departureLocation)
  const visibleRecommendations = showAllRecommendations
    ? recommendations
    : recommendations.slice(0, INITIAL_RECOMMENDATION_COUNT)
  const hasMoreRecommendations = recommendations.length > INITIAL_RECOMMENDATION_COUNT
  const visibleDestinations = showAllDestinations
    ? destinations
    : destinations.slice(0, 8)
  const progressStep = currentStep === 'details' ? 1 : currentStep === 'departure' ? 2 : 3

  const getItineraryRequest = () => (
    isMultiMode
      ? {
        mode: 'itinerary',
        tripMode: 'multi',
        circuitName: selectedCircuit.name,
        destinations: selectedCircuit.destinations,
        durationBasis,
        departureLocation: normalizeCityDisplayName(departureLocation),
        destination: arrivalDestination,
        travellers: Number(travellers),
        days: Number(days),
        budget: Number(budget),
        budgetType,
      }
      : {
        mode: 'itinerary',
        departureLocation: normalizeCityDisplayName(departureLocation),
        destination: arrivalDestination,
        travellers: Number(travellers),
        days: Number(days),
        budget: Number(budget),
        budgetType,
      }
  )

  const getPlannerSnapshot = () => ({
    tripMode,
    circuitApproach,
    allowInterstate,
    durationBasis,
    primaryDestination,
    customDestinations,
    circuitRecommendations,
    selectedCircuit,
    destinationChoice,
    destination,
    selectedRecommendation,
    departureLocation,
    selectedExploreState,
    travellers,
    days,
    budget,
    budgetType,
    recommendations,
    showAllRecommendations,
    recommendationRequestOrigin,
  })

  const handleGenerateItinerary = async (savedOperation) => {
    if (apiRequestController.current) {
      return
    }

    setApiError('')
    const tripRequest = savedOperation?.request ?? getItineraryRequest()

    if (authStatus === 'loading') {
      setApiError('Checking your TripPartner session. Please try again in a moment.')
      return
    }

    let pendingOperation
    try {
      pendingOperation = preparePendingItinerary(
        tripRequest,
        getPlannerSnapshot(),
        savedOperation ?? pendingItineraryRef.current,
      )
      savePendingItinerary(pendingOperation)
      pendingItineraryRef.current = pendingOperation
    } catch {
      setApiError('Trip details could not be saved for this request. Please check browser storage and try again.')
      return
    }

    if (authStatus !== 'authenticated' || !user) {
      if (authRedirectStartedRef.current) return
      authRedirectStartedRef.current = true

      navigate('/login', {
        state: {
          from: { pathname: '/' },
          message: 'Sign in to generate your itinerary. Your trip details are saved.',
        },
      })
      return
    }

    const controller = new AbortController()
    apiRequestController.current = controller
    setCurrentStep('generating')

    try {
      const result = await requestItineraryWithSessionRecovery({
        request: (requestCsrfToken = csrfToken) => postTripRequest(
          tripRequest,
          controller.signal,
          pendingOperation.idempotencyKey,
          requestCsrfToken,
        ),
        revalidateSession,
        invalidateSession,
      })

      if (result.status === 'unauthenticated') {
        navigate('/login', {
          replace: true,
          state: {
            from: { pathname: '/' },
            message: 'Your session expired. Sign in to resume itinerary generation.',
          },
        })
        return
      }

      const { data } = result

      if (!isValidGeneratedItinerary(data.itinerary, Number(tripRequest.days))) {
        throw new Error('The API did not return a valid hourly itinerary.')
      }

      setGeneratedItinerary(data.itinerary)
      setGeneratedTripId(data.tripId)
      setCurrentStep('itinerary')
      clearPendingItinerary()
      pendingItineraryRef.current = null
    } catch (error) {
      if (error.name === 'AbortError') {
        setCurrentStep((step) => (step === 'generating' ? 'planning' : step))
        return
      }

      setApiError(error.message)
      setCurrentStep('planning')
    } finally {
      if (apiRequestController.current === controller) {
        apiRequestController.current = null
      }
    }
  }

  useEffect(() => {
    itineraryGenerationRef.current = handleGenerateItinerary
  })

  useEffect(() => {
    if (authStatus === 'loading') return

    const pending = pendingItineraryRef.current
    if (!pending) return

    if (!pending.autoResume) {
      clearPendingItinerary()
      pendingItineraryRef.current = null
      return
    }

    if (authStatus !== 'authenticated' || !user) {
      navigate('/login', {
        replace: true,
        state: {
          from: { pathname: '/' },
          message: 'Your session expired. Sign in to resume itinerary generation.',
        },
      })
      return
    }

    return schedulePendingItineraryResume(
      pending,
      authStatus,
      user,
      () => itineraryGenerationRef.current?.(pending),
    )
  }, [authStatus, user, navigate])

  if (currentStep === 'itinerary' && generatedItinerary) {
    return (
      <ItineraryResultsPage
        tripId={generatedTripId}
        itinerary={generatedItinerary}
        departureLocation={normalizeCityDisplayName(departureLocation)}
        destination={arrivalDestination}
        travellers={travellers}
        days={days}
        budget={budget}
        budgetType={budgetType}
        onBack={goBack}
        onClose={closePlanner}
        formatINR={formatINR}
      />
    )
  }

  return (
    <div id="home" className="min-h-screen bg-[#0B1120] text-[#F1F5F9]">
      {/* Sticky Midnight Navigation */}
      <nav
        aria-label="Primary navigation"
        className={`sticky top-0 z-30 border-b transition-all duration-300 ${
          navScrolled
            ? 'border-[#334155]/90 bg-[#0B1120]/92 shadow-lg shadow-black/25 backdrop-blur-md'
            : 'border-[#334155]/40 bg-[#0B1120]/75 backdrop-blur-sm'
        }`}
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-3.5 sm:px-8 lg:px-10">
          <Link to="/" className="rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF9F43]">
            <BrandMark />
          </Link>

          <div className="hidden items-center gap-7 md:flex">
            <a href="#home" className="text-sm font-medium text-[#94A3B8] transition hover:text-[#F1F5F9]">
              Home
            </a>
            <a href="#explore" className="text-sm font-medium text-[#94A3B8] transition hover:text-[#F1F5F9]">
              Explore
            </a>
            <a href="#features" className="text-sm font-medium text-[#94A3B8] transition hover:text-[#F1F5F9]">
              Features
            </a>
            <Link to="/my-trips" className="text-sm font-medium text-[#94A3B8] transition hover:text-[#F1F5F9]">
              My Trips
            </Link>
          </div>

          <div className="flex items-center gap-2.5">
            <Link
              to={user ? '/profile' : '/login'}
              className="hidden rounded-full border border-[#334155] bg-[#172337]/70 px-4 py-2 text-sm font-semibold
              text-[#F1F5F9] transition hover:border-[#38BDF8]/50 hover:text-[#38BDF8] md:inline-flex"
            >
              {user ? 'Profile' : 'Log in'}
            </Link>
            <button
              type="button"
              onClick={() => setShowPlanner(true)}
              className="tp-btn-press hidden items-center gap-1.5 rounded-full bg-[#FF9F43] px-5 py-2.5 text-sm font-bold
              text-[#0B1120] shadow-md shadow-[#FF9F43]/20 hover:bg-[#FFB366] focus-visible:outline
              focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF9F43] md:inline-flex"
            >
              Start planning
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-menu"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              onClick={() => setMobileMenuOpen((open) => !open)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#334155]
              bg-[#172337] text-[#F1F5F9] transition hover:border-[#FF9F43]/50 hover:text-[#FF9F43]
              focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2
              focus-visible:outline-[#FF9F43] md:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div
            id="mobile-nav-menu"
            aria-label="Mobile navigation"
            className="tp-animate-fade-up border-t border-[#334155] bg-[#10192B] px-5 pb-5 pt-3 shadow-2xl md:hidden"
          >
            <div className="flex flex-col gap-1">
              {[
                { label: 'Home', href: '#home' },
                { label: 'Explore', href: '#explore' },
                { label: 'Features', href: '#features' },
              ].map((item) => (
                <a
                  key={item.label}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#F1F5F9] transition
                  hover:bg-[#172337] hover:text-[#FF9F43]"
                >
                  {item.label}
                </a>
              ))}
              <Link
                to="/my-trips"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#F1F5F9] transition
                hover:bg-[#172337] hover:text-[#FF9F43]"
              >
                My Trips
              </Link>
              <Link
                to={user ? '/profile' : '/login'}
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-xl px-3.5 py-2.5 text-sm font-semibold text-[#38BDF8] transition
                hover:bg-[#172337]"
              >
                {user ? 'Profile' : 'Log in'}
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false)
                  setShowPlanner(true)
                }}
                className="tp-btn-press mt-2 inline-flex w-full items-center justify-center gap-2 rounded-full
                bg-[#FF9F43] px-4 py-3 text-sm font-bold text-[#0B1120] hover:bg-[#FFB366]"
              >
                Start planning
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </nav>

      <main>
        {/* Cinematic Hero Section */}
        <section
          aria-label="Featured Indian destinations"
          className={`relative mx-4 mt-5 flex min-h-[500px] max-w-7xl items-center overflow-hidden rounded-[2rem]
          border border-[#334155]/70 bg-[#10192B] shadow-2xl shadow-black/45
          sm:mx-8 sm:mt-7 sm:min-h-[580px] sm:rounded-[2.5rem] xl:mx-auto
          ${selectedDestination ? 'hidden' : ''}`}
        >
          <div className="absolute inset-0">
            {HERO_DESTINATIONS.map((name, index) => (
              <div
                key={name}
                className={`absolute inset-0 transition-opacity duration-1000 ease-in-out
                ${index === activeHeroIndex ? 'z-[1] opacity-100' : 'pointer-events-none z-0 opacity-0'}`}
              >
                <DestinationImage
                  name={name}
                  eager={index === 0}
                  showAttribution={index === activeHeroIndex}
                  attributionPosition="bottom-right"
                  overlayClassName="bg-gradient-to-r from-[#0B1120]/95 via-[#0B1120]/70 to-[#0B1120]/25"
                  className="absolute inset-0 h-full w-full"
                  imgClassName={`h-full w-full object-cover ${index === activeHeroIndex ? 'tp-hero-kenburns' : ''}`}
                />
              </div>
            ))}
          </div>

          <div className="relative z-10 max-w-3xl px-6 py-16 text-[#F1F5F9] sm:px-10 md:px-16 lg:px-20">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#FF9F43]/35 bg-[#0B1120]/65 px-3.5 py-2 text-xs font-semibold tracking-wide text-[#F1F5F9] backdrop-blur-sm">
              <Sparkles className="h-3.5 w-3.5 text-[#FF9F43]" aria-hidden="true" />
              AI-powered travel planning across India
            </span>

            <h1 className="mt-6 font-display text-4xl font-bold leading-[1.06] tracking-tight sm:text-5xl md:text-6xl lg:text-[4rem]">
              Your next adventure
              <br className="hidden sm:block" />{' '}
              <span className="text-[#FF9F43]">awaits.</span>
            </h1>

            <p className="mt-5 max-w-xl text-base leading-7 text-[#F1F5F9]/85 sm:text-lg">
              Choose an Indian destination or let AI suggest one for your state, budget, and group — then get a realistic day-by-day timeline, route plan, and shared expense manager.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setShowPlanner(true)}
                className="tp-btn-press inline-flex items-center gap-2 rounded-full bg-[#FF9F43] px-7 py-3.5 text-sm font-bold text-[#0B1120]
                shadow-lg shadow-[#FF9F43]/25 hover:bg-[#FFB366] focus-visible:outline
                focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF9F43]"
              >
                Start Planning
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <a
                href="#explore"
                className="tp-btn-press inline-flex items-center gap-2 rounded-full border border-white/20 bg-[#0B1120]/55 px-6 py-3.5
                text-sm font-semibold text-[#F1F5F9] backdrop-blur-sm hover:border-[#38BDF8]/60 hover:bg-[#172337]/80"
              >
                Explore Destinations
              </a>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-3 text-xs font-medium text-[#94A3B8] sm:text-sm">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#0B1120]/55 px-3 py-1 backdrop-blur-sm">
                <MapPin className="h-3.5 w-3.5 text-[#38BDF8]" aria-hidden="true" />
                Now featuring <strong className="font-semibold text-[#F1F5F9]">{HERO_DESTINATIONS[activeHeroIndex]}</strong>
              </span>
              <div className="flex items-center gap-1.5" aria-label="Choose featured destination">
                {HERO_DESTINATIONS.map((name, index) => (
                  <button
                    key={name}
                    type="button"
                    aria-label={`Show ${name}`}
                    aria-pressed={index === activeHeroIndex}
                    onClick={() => setActiveHeroIndex(index)}
                    className={`h-2 rounded-full transition-all focus-visible:outline
                    focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white
                    ${index === activeHeroIndex ? 'w-7 bg-[#FF9F43]' : 'w-2 bg-white/40 hover:bg-white/75'}`}
                  />
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Trip Planning Modal */}
        {showPlanner && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#060A14]/80 p-3 backdrop-blur-sm sm:p-5"
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="planner-title"
              className={`tp-animate-scale-in relative flex max-h-[calc(100dvh-1.5rem)] min-h-0 w-full ${
                currentStep === 'circuit-recommendations'
                  ? 'max-w-6xl'
                  : (currentStep === 'departure' && tripMode === 'multi')
                    ? 'max-w-3xl'
                    : 'max-w-2xl'
              } flex-col overflow-hidden rounded-[1.75rem] border border-[#334155] bg-[#172337]
              p-5 shadow-2xl shadow-black/60 sm:max-h-[calc(100dvh-2.5rem)] sm:p-6`}
              onClick={(event) => event.stopPropagation()}
            >
              {/* Close Button */}
              <button
                type="button"
                onClick={closePlanner}
                aria-label="Close planner"
                className="absolute right-4 top-4 z-20 flex h-9 w-9 items-center justify-center rounded-full
                border border-[#334155] bg-[#10192B] text-[#94A3B8] transition hover:border-[#475569]
                hover:text-[#F1F5F9] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF9F43]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>

              <div className="planner-scroll-region min-h-0 flex-1 overflow-y-auto pb-2 pr-1 sm:pr-2">
                {/* Step progress indicator */}
                <div className="mb-6 flex items-center gap-3 pr-12" aria-label={`Step ${progressStep} of 3`}>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#0B1120]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#FF9F43] to-[#38BDF8] transition-all duration-500"
                      style={{ width: `${(progressStep / 3) * 100}%` }}
                    />
                  </div>
                  <span className="tp-tabular whitespace-nowrap text-xs font-semibold text-[#94A3B8]">
                    Step <span className="text-[#FF9F43]">{progressStep}</span> of 3
                  </span>
                </div>

                {currentStep === 'details' && (
                  <section className="tp-animate-fade-up">
                    <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#FF9F43]">
                      Trip details
                    </p>
                    <h2 id="planner-title" className="mt-2 pr-10 font-display text-2xl font-bold tracking-tight text-[#F1F5F9] sm:text-3xl">
                      Plan your next escape
                    </h2>
                    <p className="mt-1 text-sm text-[#94A3B8]">
                      A few essentials help us tailor the itinerary and budget accurately.
                    </p>

                    <form className="mt-6 space-y-5" onSubmit={handleContinue} noValidate>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label htmlFor="travellers" className="mb-1.5 block text-sm font-semibold text-[#F1F5F9]">
                            Number of travellers
                          </label>
                          <input
                            id="travellers"
                            type="number"
                            onWheel={blurNumberInputOnWheel}
                            min={TRIP_LIMITS.MIN_TRAVELLERS}
                            max={TRIP_LIMITS.MAX_TRAVELLERS}
                            step="1"
                            required
                            value={travellers}
                            onChange={(event) => {
                              updateTravellers(event.target.value)
                              setFormErrors((errors) => ({ ...errors, travellers: undefined }))
                            }}
                            placeholder="Number of travellers"
                            className={`numeric-input ${plannerInputClass(Boolean(formErrors.travellers))}`}
                          />
                          {formErrors.travellers && (
                            <p className="mt-1.5 text-xs text-[#FB7185]" role="alert">
                              {formErrors.travellers}
                            </p>
                          )}
                        </div>

                        <div>
                          <label htmlFor="days" className="mb-1.5 block text-sm font-semibold text-[#F1F5F9]">
                            Travel days
                          </label>
                          <div className="relative">
                            <input
                              id="days"
                              type="number"
                              onWheel={blurNumberInputOnWheel}
                              min={TRIP_LIMITS.MIN_DAYS}
                              max={TRIP_LIMITS.MAX_DAYS}
                              step="1"
                              required
                              value={days}
                              onChange={(event) => {
                                setDays(event.target.value)
                                setFormErrors((errors) => ({ ...errors, days: undefined }))
                              }}
                              placeholder="Number of days"
                              className={`numeric-input pr-16 ${plannerInputClass(Boolean(formErrors.days))}`}
                            />
                            <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-xs font-medium text-[#94A3B8]">
                              days
                            </span>
                          </div>
                          {formErrors.days && (
                            <p className="mt-1.5 text-xs text-[#FB7185]" role="alert">
                              {formErrors.days}
                            </p>
                          )}
                        </div>
                      </div>

                      <fieldset>
                        <legend className="mb-2 block text-sm font-semibold text-[#F1F5F9]">
                          Estimated trip budget
                        </legend>
                        <div className="mb-3 grid grid-cols-2 gap-2.5">
                          {[
                            { value: 'person', label: 'Per person' },
                            { value: 'total', label: 'Total for group' },
                          ].map((option) => {
                            const selected = budgetType === option.value
                            return (
                              <label
                                key={option.value}
                                className={`cursor-pointer rounded-xl border px-3 py-2.5 text-center text-sm font-semibold transition ${
                                  selected
                                    ? 'border-[#FF9F43] bg-[#FF9F43]/15 text-[#FF9F43]'
                                    : 'border-[#334155] bg-[#10192B] text-[#94A3B8] hover:border-[#475569] hover:text-[#F1F5F9]'
                                }`}
                              >
                                <input
                                  type="radio"
                                  name="budget-type"
                                  value={option.value}
                                  checked={selected}
                                  onChange={(event) => setBudgetType(event.target.value)}
                                  className="sr-only"
                                />
                                {option.label}
                              </label>
                            )
                          })}
                        </div>

                        <div className="relative">
                          <span className="absolute left-4 top-1/2 -translate-y-1/2 font-semibold text-[#FF9F43]">
                            ₹
                          </span>
                          <input
                            id="budget"
                            type="number"
                            onWheel={blurNumberInputOnWheel}
                            min={TRIP_LIMITS.MIN_BUDGET_INR}
                            max={TRIP_LIMITS.MAX_BUDGET_INR}
                            required
                            value={budget}
                            onChange={(event) => {
                              setBudget(event.target.value)
                              setFormErrors((errors) => ({ ...errors, budget: undefined }))
                            }}
                            placeholder={budgetType === 'person' ? 'Budget per person' : 'Total trip budget'}
                            aria-label={budgetType === 'person' ? 'Budget per person' : 'Total trip budget'}
                            className={`numeric-input pl-10 ${plannerInputClass(Boolean(formErrors.budget))}`}
                          />
                        </div>
                        {formErrors.budget && (
                          <p className="mt-1.5 text-xs text-[#FB7185]" role="alert">
                            {formErrors.budget}
                          </p>
                        )}
                      </fieldset>

                      {apiError && <StatusNotice tone="error">{apiError}</StatusNotice>}

                      <button
                        type="submit"
                        className="tp-btn-press inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF9F43]
                        py-3.5 text-sm font-bold text-[#0B1120] shadow-lg shadow-[#FF9F43]/15 hover:bg-[#FFB366]"
                      >
                        Continue to locations
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </form>
                  </section>
                )}

                {currentStep === 'departure' && (
                  <section className="tp-animate-fade-up">
                    <button
                      type="button"
                      onClick={goBack}
                      className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-[#38BDF8] transition hover:text-[#7DD3FC]"
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                      Back
                    </button>

                    <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#FF9F43]">Route & discovery</p>
                    <h2 id="planner-title" className="mt-1.5 pr-10 font-display text-2xl font-bold text-[#F1F5F9] md:text-3xl">
                      Where would you like to go?
                    </h2>
                    <p className="mt-1 text-sm text-[#94A3B8]">
                      Plan a single getaway or combine multiple destinations into one realistic travel circuit.
                    </p>

                    <div className="mt-4">
                      <PlanningModeToggle
                        value={tripMode}
                        onChange={(nextMode) => {
                          setTripMode(nextMode)
                          setFormErrors({})
                          setApiError('')
                        }}
                      />
                    </div>

                    <form className="mt-5 space-y-5" onSubmit={handleDepartureContinue} noValidate>
                      {tripMode === 'multi' ? (
                        <>
                          <div>
                            <label htmlFor="departure-location-multi" className="mb-1.5 block text-sm font-semibold text-[#F1F5F9]">
                              Boarding city
                            </label>
                            <input
                              id="departure-location-multi"
                              type="text"
                              required
                              value={departureLocation}
                              onChange={(event) => {
                                setDepartureLocation(event.target.value)
                                setFormErrors((errors) => ({ ...errors, departureLocation: undefined }))
                              }}
                              placeholder="e.g. Chennai"
                              className={plannerInputClass(Boolean(formErrors.departureLocation))}
                            />
                            {formErrors.departureLocation ? (
                              <p className="mt-1.5 text-xs text-[#FB7185]" role="alert">
                                {formErrors.departureLocation}
                              </p>
                            ) : detectedDepartureState ? (
                              <p className="mt-1.5 flex items-center gap-1.5 text-xs text-[#4ADE80]" role="status">
                                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#4ADE80]" />
                                {detectedDepartureState} detected for travel-time estimates
                              </p>
                            ) : null}
                          </div>

                          <MultiDestinationBuilder
                            approach={circuitApproach}
                            onApproachChange={(next) => {
                              setCircuitApproach(next)
                              setFormErrors((errors) => ({ ...errors, circuit: undefined }))
                            }}
                            departureLocation={departureLocation}
                            selectedState={selectedExploreState}
                            onStateChange={(next) => {
                              setSelectedExploreState(next)
                              setFormErrors((errors) => ({ ...errors, circuit: undefined }))
                            }}
                            allowInterstate={allowInterstate}
                            onAllowInterstateChange={setAllowInterstate}
                            durationBasis={durationBasis}
                            onDurationBasisChange={setDurationBasis}
                            primaryDestination={primaryDestination}
                            onPrimaryDestinationChange={(next) => {
                              setPrimaryDestination(next)
                              setFormErrors((errors) => ({ ...errors, circuit: undefined }))
                            }}
                            customDestinations={customDestinations}
                            onCustomDestinationsChange={(next) => {
                              setCustomDestinations(next)
                              setFormErrors((errors) => ({ ...errors, circuit: undefined }))
                            }}
                            days={days}
                            travellers={travellers}
                            budgetPerPerson={budgetPerPerson}
                            error={formErrors.circuit}
                          />
                        </>
                      ) : (
                        <>
                      <fieldset>
                        <legend className="mb-2 block text-sm font-semibold text-[#F1F5F9]">
                          What would you like to do?
                        </legend>
                        <div className="grid gap-2.5 sm:grid-cols-2">
                          {[
                            { value: 'yes', title: 'I know my destination', detail: 'Plan straight to a place in mind.' },
                            { value: 'no', title: 'Suggest destinations', detail: 'Discover curated places by state.' },
                          ].map((choice) => {
                            const selected = destinationChoice === choice.value
                            return (
                              <button
                                key={choice.value}
                                type="button"
                                aria-pressed={selected}
                                onClick={() => selectDestinationChoice(choice.value)}
                                className={`rounded-xl border p-3.5 text-left transition ${
                                  selected
                                    ? 'border-[#FF9F43] bg-[#FF9F43]/12 ring-2 ring-[#FF9F43]/20'
                                    : 'border-[#334155] bg-[#10192B] hover:border-[#475569]'
                                }`}
                              >
                                <span className={`block text-sm font-bold ${selected ? 'text-[#FF9F43]' : 'text-[#F1F5F9]'}`}>
                                  {choice.title}
                                </span>
                                <span className="mt-0.5 block text-xs text-[#94A3B8]">{choice.detail}</span>
                              </button>
                            )
                          })}
                        </div>
                        {formErrors.destinationChoice && (
                          <p className="mt-1.5 text-xs text-[#FB7185]" role="alert">
                            {formErrors.destinationChoice}
                          </p>
                        )}
                      </fieldset>

                      <div className="grid items-start gap-4 sm:grid-cols-2">
                        <div>
                          <label htmlFor="departure-location" className="mb-1.5 block text-sm font-semibold text-[#F1F5F9]">
                            Boarding city
                          </label>
                          <input
                            id="departure-location"
                            type="text"
                            required
                            value={departureLocation}
                            onChange={(event) => {
                              const city = event.target.value
                              setDepartureLocation(city)
                              setFormErrors((errors) => ({
                                ...errors,
                                departureLocation: undefined,
                              }))
                            }}
                            placeholder="e.g. Chennai"
                            className={plannerInputClass(Boolean(formErrors.departureLocation))}
                          />
                          {formErrors.departureLocation ? (
                            <p className="mt-1.5 text-xs text-[#FB7185]" role="alert">
                              {formErrors.departureLocation}
                            </p>
                          ) : detectedDepartureState ? (
                            <p className="mt-1.5 flex items-center gap-1.5 text-xs text-[#4ADE80]" role="status">
                              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#4ADE80]" />
                              {detectedDepartureState} detected for route checks
                            </p>
                          ) : (
                            <p className="mt-1.5 text-xs text-[#94A3B8]">
                              We’ll use this city as the trip starting point.
                            </p>
                          )}
                        </div>

                        {destinationChoice === 'yes' && (
                          <div>
                            <label htmlFor="destination" className="mb-1.5 block text-sm font-semibold text-[#F1F5F9]">
                              Destination
                            </label>
                            <input
                              id="destination"
                              type="text"
                              required
                              value={destination}
                              onChange={(event) => {
                                setDestination(event.target.value)
                                setFormErrors((errors) => ({ ...errors, destination: undefined }))
                              }}
                              placeholder="Where do you want to go?"
                              className={plannerInputClass(Boolean(formErrors.destination))}
                            />
                            {formErrors.destination && (
                              <p className="mt-1.5 text-xs text-[#FB7185]" role="alert">
                                {formErrors.destination}
                              </p>
                            )}
                          </div>
                        )}

                        {destinationChoice === 'no' && (
                          <div>
                            <label htmlFor="destination-state" className="mb-1.5 block text-sm font-semibold text-[#F1F5F9]">
                              Destination state
                            </label>
                            <select
                              id="destination-state"
                              required
                              value={selectedExploreState}
                              onChange={(event) => {
                                setSelectedExploreState(event.target.value)
                                setFormErrors((errors) => ({
                                  ...errors,
                                  selectedExploreState: undefined,
                                }))
                              }}
                              className={plannerInputClass(Boolean(formErrors.selectedExploreState))}
                            >
                              <option value="">Choose a state to explore</option>
                              {INDIAN_STATES.map((state) => (
                                <option key={state} value={state}>{state}</option>
                              ))}
                            </select>
                            {formErrors.selectedExploreState && (
                              <p className="mt-1.5 text-xs text-[#FB7185]" role="alert">
                                {formErrors.selectedExploreState}
                              </p>
                            )}
                          </div>
                        )}
                      </div>

                      {destinationChoice === 'no' && Number.isFinite(budgetPerPerson) && budgetPerPerson > 0 && (
                        <StatusNotice tone="info" className="text-xs">
                          Suggestions will match your {formatINR(budgetPerPerson)} per-person budget,
                          {` ${days} ${Number(days) === 1 ? 'day' : 'days'}`} and group size.
                        </StatusNotice>
                      )}
                        </>
                      )}

                      {apiError && <StatusNotice tone="error">{apiError}</StatusNotice>}

                      <button
                        type="submit"
                        className="tp-btn-press inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF9F43]
                        py-3.5 text-sm font-bold text-[#0B1120] shadow-lg shadow-[#FF9F43]/15 hover:bg-[#FFB366]"
                      >
                        {tripMode === 'multi'
                          ? (circuitApproach === 'custom' ? 'Evaluate circuit' : 'Find travel circuits')
                          : (destinationChoice === 'no' ? 'Find destinations' : 'Continue to trip summary')}
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </form>
                  </section>
                )}

                {currentStep === 'recommendations-loading' && (
                  <section className="tp-animate-fade-up">
                    <button
                      type="button"
                      onClick={goBack}
                      className="mb-2 inline-flex items-center gap-1.5 text-sm font-semibold text-[#38BDF8] transition hover:text-[#7DD3FC]"
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                      Cancel &amp; go back
                    </button>
                    <TravelLoader
                      title={tripMode === 'multi' ? 'Evaluating travel circuits…' : `Discovering ${selectedExploreState}…`}
                      subtitle={tripMode === 'multi'
                        ? 'Checking travel times, feasibility, and budget fit for multi-destination routes.'
                        : 'Matching destinations to your boarding city, trip length, and budget.'}
                      showCards
                      skeletonCount={tripMode === 'multi' ? 4 : 6}
                    />
                  </section>
                )}

                {currentStep === 'circuit-recommendations' && (
                  <section className="tp-animate-fade-up">
                    <button
                      type="button"
                      onClick={goBack}
                      className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-[#38BDF8] transition hover:text-[#7DD3FC]"
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                      Back
                    </button>

                    <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#FF9F43]">
                      Multi-destination circuits
                    </p>
                    <h2 id="planner-title" className="mt-1 pr-10 font-display text-2xl font-bold text-[#F1F5F9] md:text-3xl">
                      Choose your travel route
                    </h2>
                    <p className="mt-1 text-sm text-[#94A3B8]">
                      Compare estimated travel intensity, recommended days, and budget per person before generating your itinerary.
                    </p>

                    {recommendationIsOffline && (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#38BDF8]/35 bg-[#38BDF8]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#38BDF8]">
                          Estimated offline catalogue
                        </span>
                      </div>
                    )}
                    {recommendationNotice && (
                      <StatusNotice tone="info" className="mt-3 text-xs">
                        {recommendationNotice}
                      </StatusNotice>
                    )}

                    <div className="mt-4">
                      <CircuitRecommendationCards
                        circuits={circuitRecommendations}
                        sections={circuitSections}
                        selectedCircuitId={selectedCircuit?.id || ''}
                        tripSummary={{
                          departureLocation: normalizeCityDisplayName(departureLocation),
                          selectedState: selectedExploreState,
                          days: Number(days),
                          travellers: Number(travellers),
                          budgetPerPerson,
                        }}
                        onAdjustTrip={() => {
                          setFormErrors({})
                          setCurrentStep('details')
                        }}
                        onSelect={(circuit) => {
                          setSelectedCircuit(circuit)
                          setFormErrors((errors) => ({ ...errors, selectedCircuit: undefined }))
                        }}
                      />
                    </div>

                    {formErrors.selectedCircuit && (
                      <p className="mt-2.5 text-sm text-[#FB7185]" role="alert">
                        {formErrors.selectedCircuit}
                      </p>
                    )}

                    <button
                      type="button"
                      onClick={continueFromCircuits}
                      className="tp-btn-press mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF9F43]
                      py-3.5 text-sm font-bold text-[#0B1120] shadow-lg shadow-[#FF9F43]/15 hover:bg-[#FFB366]"
                    >
                      Continue to trip summary
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </section>
                )}

                {currentStep === 'recommendations' && (
                  <section className="tp-animate-fade-up">
                    <button
                      type="button"
                      onClick={goBack}
                      className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-[#38BDF8] transition hover:text-[#7DD3FC]"
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                      Back
                    </button>

                    <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#FF9F43]">
                      {selectedExploreState || 'Curated picks'}
                    </p>
                    <h2 id="planner-title" className="mt-1 pr-10 font-display text-2xl font-bold text-[#F1F5F9] md:text-3xl">
                      Choose a destination
                    </h2>
                    <p className="mt-1 text-sm text-[#94A3B8]">
                      Select one scenic destination to build your personalized itinerary.
                    </p>

                    {recommendationIsOffline && (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#38BDF8]/35 bg-[#38BDF8]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#38BDF8]">
                          Curated offline catalogue
                        </span>
                      </div>
                    )}
                    {recommendationNotice && (
                      <p className="mt-2 text-xs text-[#94A3B8]" role="status">
                        {recommendationNotice}
                      </p>
                    )}

                    <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {visibleRecommendations.map((place, index) => {
                        const isSelected = selectedRecommendation?.name === place.name
                        return (
                          <button
                            key={place.name}
                            type="button"
                            aria-label={`Select destination ${place.name}`}
                            aria-pressed={isSelected}
                            onClick={() => {
                              setSelectedRecommendation(place)
                              setFormErrors((errors) => ({
                                ...errors,
                                selectedRecommendation: undefined,
                              }))
                            }}
                            style={{ animationDelay: `${Math.min(index * 40, 280)}ms` }}
                            className={`tp-animate-fade-up group relative flex h-full flex-col overflow-hidden rounded-2xl border-2 text-left
                            transition duration-200 hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2
                            focus-visible:outline-offset-2 focus-visible:outline-[#FF9F43]
                            ${isSelected
                              ? 'border-[#FF9F43] bg-[#FF9F43]/10 shadow-lg shadow-[#FF9F43]/15'
                              : 'border-[#334155] bg-[#10192B] hover:border-[#38BDF8]/60'
                            }`}
                          >
                            <div className="relative aspect-[4/3] w-full overflow-hidden">
                              <DestinationImage
                                name={place.name}
                                state={place.state || selectedExploreState}
                                className="h-full w-full"
                                imgClassName="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                                placeholderLabel={place.name}
                                overlayClassName="bg-gradient-to-t from-[#0B1120]/70 via-transparent to-transparent"
                              />
                              {isSelected && (
                                <span
                                  aria-hidden="true"
                                  className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-[#FF9F43] text-[#0B1120] shadow-md"
                                >
                                  <Check className="h-3.5 w-3.5" strokeWidth={3} />
                                </span>
                              )}
                            </div>
                            <span className="flex min-h-[3.25rem] w-full flex-col justify-center px-3 py-2">
                              <span className="line-clamp-1 font-display text-sm font-bold leading-tight text-[#F1F5F9]">
                                {place.name}
                              </span>
                              <span className="mt-0.5 line-clamp-1 text-[11px] font-medium text-[#94A3B8]">
                                {place.state || selectedExploreState}
                              </span>
                            </span>
                          </button>
                        )
                      })}
                    </div>

                    {hasMoreRecommendations && (
                      <button
                        type="button"
                        onClick={() => setShowAllRecommendations((isShowingAll) => !isShowingAll)}
                        className="tp-btn-press mt-4 w-full rounded-xl border border-[#334155] bg-[#10192B] py-2.5
                        text-sm font-semibold text-[#38BDF8] hover:border-[#38BDF8]/50 hover:bg-[#1E2D45]"
                      >
                        {showAllRecommendations ? 'Show fewer' : `Show more (${recommendations.length - INITIAL_RECOMMENDATION_COUNT})`}
                      </button>
                    )}

                    {formErrors.selectedRecommendation && (
                      <p className="mt-2.5 text-sm text-[#FB7185]" role="alert">
                        {formErrors.selectedRecommendation}
                      </p>
                    )}

                    <button
                      type="button"
                      onClick={continueFromRecommendations}
                      className="tp-btn-press mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF9F43]
                      py-3.5 text-sm font-bold text-[#0B1120] shadow-lg shadow-[#FF9F43]/15 hover:bg-[#FFB366]"
                    >
                      Continue
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </section>
                )}

                {currentStep === 'planning' && (
                  <section className="tp-animate-fade-up">
                    <button
                      type="button"
                      onClick={goBack}
                      className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-[#38BDF8] transition hover:text-[#7DD3FC]"
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                      Back
                    </button>

                    <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#FF9F43]">Final review</p>
                    <h2 id="planner-title" className="mt-1 pr-10 font-display text-2xl font-bold text-[#F1F5F9] md:text-3xl">
                      Your trip summary
                    </h2>
                    <p className="mt-1 text-sm text-[#94A3B8]">
                      Double-check your essentials before generating a personalized itinerary.
                    </p>

                    {apiError && <StatusNotice tone="error" className="mt-4">{apiError}</StatusNotice>}

                    <div className="mt-5 grid gap-3 rounded-2xl border border-[#334155] bg-[#10192B] p-4 sm:grid-cols-2 sm:p-5">
                      <div className="sm:col-span-2">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#94A3B8]">
                          Route
                        </p>
                        <p className="mt-1 flex flex-wrap items-center gap-2 font-display text-lg font-bold text-[#F1F5F9]">
                          <span>{normalizeCityDisplayName(departureLocation.trim())}</span>
                          <ArrowRight className="h-4 w-4 text-[#FF9F43]" aria-hidden="true" />
                          <span>{arrivalDestination}</span>
                        </p>
                        {isMultiMode && selectedCircuit?.feasibility?.rating && (() => {
                          const meta = FEASIBILITY_META[selectedCircuit.feasibility.rating] || FEASIBILITY_META.travel_intensive
                          const BadgeIcon = meta.icon
                          return (
                            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                              <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-bold ${meta.badgeClass}`}>
                                <BadgeIcon className="h-3.5 w-3.5" aria-hidden="true" />
                                {selectedCircuit.name} · {meta.label}
                              </span>
                              <span className="text-[#94A3B8]">
                                {durationBasis === 'sightseeing_excluding_overnight'
                                  ? 'Sightseeing days excl. overnight transit'
                                  : 'Total duration incl. travel'}
                              </span>
                            </div>
                          )
                        })()}
                      </div>
                      <div className="rounded-xl border border-[#334155]/60 bg-[#172337] p-3">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#94A3B8]">
                          Travellers
                        </p>
                        <p className="tp-tabular mt-1 font-bold text-[#F1F5F9]">
                          {travellers} {Number(travellers) === 1 ? 'traveller' : 'travellers'}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[#334155]/60 bg-[#172337] p-3">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#94A3B8]">
                          Duration
                        </p>
                        <p className="tp-tabular mt-1 font-bold text-[#F1F5F9]">
                          {days} {Number(days) === 1 ? 'day' : 'days'}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[#334155]/60 bg-[#172337] p-3 sm:col-span-2">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#94A3B8]">
                          Budget
                        </p>
                        <p className="tp-tabular mt-1 font-bold text-[#FF9F43]">
                          {formatINR(budget)} {budgetType === 'total' ? 'total for group' : 'per person'}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleGenerateItinerary()}
                      disabled={authStatus === 'loading'}
                      aria-busy={authStatus === 'loading'}
                      className="tp-btn-press mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF9F43]
                      py-3.5 text-sm font-bold text-[#0B1120] shadow-lg shadow-[#FF9F43]/20 hover:bg-[#FFB366]
                      disabled:cursor-wait disabled:opacity-60"
                    >
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                      {authStatus === 'loading' ? 'Checking your session…' : 'Generate My Itinerary'}
                    </button>
                  </section>
                )}

                {currentStep === 'generating' && (
                  <section className="tp-animate-fade-up">
                    <button
                      type="button"
                      onClick={goBack}
                      className="mb-2 inline-flex items-center gap-1.5 text-sm font-semibold text-[#38BDF8] transition hover:text-[#7DD3FC]"
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                      Cancel &amp; go back
                    </button>
                    <TravelLoader
                      title={`Planning your ${Number(days) > 5 ? `${Number(days)}-day ` : ''}${arrivalDestination} journey…`}
                      subtitle={
                        Number(days) > 5
                          ? `${
                            generationElapsedSec < 14
                              ? `Stage 1 of ${Math.ceil(Number(days) / 5)}: building outbound travel and opening days…`
                              : generationElapsedSec < 32
                                ? `Continuing day-by-day sightseeing, stays, and local food without repeats…`
                                : `Finalizing return travel, budget summary, and saving your trip…`
                          } (${generationElapsedSec}s elapsed — longer trips typically take 30–60s.)`
                          : `Building realistic day-wise schedules, transit legs, and budget estimates with Gemini AI.${generationElapsedSec >= 5 ? ` (${generationElapsedSec}s elapsed)` : ''}`
                      }
                      skeletonCount={3}
                    />
                  </section>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Explore Detail View OR Popular Escapes Grid */}
        {selectedDestination ? (
          <section
            id="explore"
            ref={exploreSectionRef}
            className="mx-auto max-w-7xl scroll-mt-20 px-5 py-10 sm:px-8 sm:py-14 lg:px-10"
          >
            <button
              type="button"
              onClick={() => setSelectedDestination(null)}
              className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-[#38BDF8]
              transition hover:text-[#7DD3FC] focus-visible:outline focus-visible:outline-2
              focus-visible:outline-offset-4 focus-visible:outline-[#38BDF8]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to popular escapes
            </button>

            <div className="relative isolate flex min-h-[360px] items-end overflow-hidden rounded-[2rem] border border-[#334155]/70 bg-[#10192B] text-[#F1F5F9] shadow-2xl shadow-black/40 sm:min-h-[430px]">
              <DestinationImage
                name={selectedDestination.name}
                state={selectedDestination.state}
                eager
                showAttribution
                attributionPosition="bottom-right"
                placeholderLabel={selectedDestination.name}
                overlayClassName="bg-gradient-to-t from-[#0B1120] via-[#0B1120]/55 to-[#0B1120]/20"
                className="absolute inset-0 h-full w-full"
              />
              <div className="relative z-10 max-w-3xl px-6 py-8 sm:px-10 sm:py-10 lg:px-12">
                <p className="inline-flex items-center gap-1.5 rounded-full border border-[#FF9F43]/35 bg-[#0B1120]/65 px-3 py-1 text-xs font-bold uppercase tracking-[0.16em] text-[#FF9F43] backdrop-blur-sm">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  {selectedDestination.state} · India
                </p>
                <h1 className="mt-4 font-display text-4xl font-bold tracking-tight text-[#F1F5F9] sm:text-5xl">
                  {selectedDestination.name}
                </h1>
                <p className="mt-3 max-w-2xl text-base leading-7 text-[#F1F5F9]/85 sm:text-lg">
                  {selectedDestination.overview}
                </p>
                <button
                  type="button"
                  onClick={() => startPlanningForDestination(selectedDestination)}
                  className="tp-btn-press mt-6 inline-flex items-center gap-2 rounded-full bg-[#FF9F43] px-6 py-3 text-sm font-bold text-[#0B1120] shadow-lg shadow-[#FF9F43]/20 hover:bg-[#FFB366]"
                >
                  Generate My Trip
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              {[
                { label: 'Best time to visit', value: selectedDestination.bestTime, icon: Calendar, color: 'text-[#38BDF8]' },
                { label: 'Recommended stay', value: selectedDestination.duration, icon: Clock, color: 'text-[#A78BFA]' },
                { label: 'Estimated budget / person', value: selectedDestination.budget, icon: Wallet, color: 'text-[#4ADE80]' },
              ].map((item) => {
                const Icon = item.icon
                return (
                  <article key={item.label} className="rounded-2xl border border-[#334155] bg-[#172337] p-4 shadow-md shadow-black/15">
                    <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#94A3B8]">
                      <Icon className={`h-3.5 w-3.5 ${item.color}`} aria-hidden="true" />
                      {item.label}
                    </p>
                    <p className="mt-2 font-display text-lg font-bold text-[#F1F5F9]">{item.value}</p>
                    {item.label === 'Estimated budget / person' && (
                      <p className="mt-1 text-xs text-[#94A3B8]">Indicative estimate; excludes travel to the destination.</p>
                    )}
                  </article>
                )
              })}
            </div>

            <div className="mt-10 grid gap-8 lg:grid-cols-[1.25fr_0.75fr]">
              <section>
                <SectionHeading
                  eyebrow="Sample outline"
                  title="Suggested itinerary"
                />
                <div className="mt-5 space-y-3">
                  {selectedDestination.itinerary.map((day, index) => (
                    <article key={day.title} className="flex gap-4 rounded-2xl border border-[#334155] bg-[#172337] p-4 shadow-md shadow-black/15 sm:p-5">
                      <span className="font-display flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#FF9F43]/35 bg-[#FF9F43]/15 text-sm font-bold text-[#FF9F43]">
                        {index + 1}
                      </span>
                      <div>
                        <h3 className="font-display font-bold text-[#F1F5F9]">Day {index + 1}: {day.title}</h3>
                        <p className="mt-1 text-sm leading-6 text-[#94A3B8]">{day.plan}</p>
                      </div>
                    </article>
                  ))}
                </div>
              </section>

              <div className="space-y-5">
                <section className="rounded-2xl border border-[#334155] bg-[#172337] p-5">
                  <h2 className="font-display text-lg font-bold text-[#F1F5F9]">Popular attractions</h2>
                  <ul className="mt-3 space-y-2">
                    {selectedDestination.attractions.map((attraction) => (
                      <li key={attraction} className="flex gap-2.5 text-sm leading-5 text-[#94A3B8]">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#A78BFA]" aria-hidden="true" />
                        <span>{attraction}</span>
                      </li>
                    ))}
                  </ul>
                </section>
                <section className="rounded-2xl border border-[#334155] bg-[#172337] p-5">
                  <h2 className="font-display text-lg font-bold text-[#F1F5F9]">Local food to try</h2>
                  <ul className="mt-3 space-y-2">
                    {selectedDestination.food.map((item) => (
                      <li key={item} className="flex gap-2.5 text-sm leading-5 text-[#94A3B8]">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#FB7185]" aria-hidden="true" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </section>
                <section className="rounded-2xl border border-[#4ADE80]/25 bg-[#172337] p-5">
                  <h2 className="font-display text-lg font-bold text-[#F1F5F9]">Travel tips</h2>
                  <ul className="mt-3 space-y-2.5">
                    {selectedDestination.tips.map((tip) => (
                      <li key={tip} className="flex gap-2.5 text-sm leading-5 text-[#F1F5F9]/85">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#4ADE80]" aria-hidden="true" />
                        <span>{tip}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>
            </div>
          </section>
        ) : (
          <>
            {/* Popular Escapes Section */}
            <section id="explore" className="mx-auto max-w-7xl scroll-mt-20 px-5 py-16 sm:px-8 sm:py-20 lg:px-10">
              <div className="mb-9 flex flex-wrap items-end justify-between gap-4">
                <SectionHeading
                  eyebrow="Get inspired"
                  title="Popular escapes"
                  subtitle="Curated scenic destinations across India. Click any card to view highlights and start planning immediately."
                />
              </div>

              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {visibleDestinations.map((place, index) => (
                  <Reveal key={place.name} delay={Math.min(index * 45, 280)}>
                    <article className="group h-full">
                      <button
                        type="button"
                        onClick={() => setSelectedDestination(place)}
                        className="flex h-full w-full flex-col overflow-hidden rounded-3xl border border-[#334155] bg-[#172337] text-left
                        shadow-lg shadow-black/20 transition duration-300 hover:-translate-y-1.5 hover:border-[#FF9F43]/50
                        hover:shadow-2xl hover:shadow-black/40 focus-visible:outline focus-visible:outline-2
                        focus-visible:outline-offset-4 focus-visible:outline-[#FF9F43]"
                      >
                        <div className="relative h-56 overflow-hidden bg-[#10192B]">
                          <DestinationImage
                            name={place.name}
                            state={place.state}
                            className="absolute inset-0 h-full w-full"
                            imgClassName="h-full w-full object-cover transition duration-500 group-hover:scale-110"
                            placeholderLabel={place.name}
                            overlayClassName="bg-gradient-to-t from-[#0B1120]/80 via-[#0B1120]/15 to-transparent"
                          />
                          <span className="absolute right-3 top-3 rounded-full border border-white/15 bg-[#0B1120]/75 px-3 py-1
                            text-[11px] font-semibold text-[#F1F5F9] backdrop-blur-sm">
                            {place.state}
                          </span>
                          {/* Animated contextual hover/focus info overlay */}
                          <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2 rounded-xl border border-white/15 bg-[#0B1120]/80 px-3 py-2 text-[11px] font-medium text-[#F1F5F9] backdrop-blur-md transition duration-300 translate-y-2 opacity-0 group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100">
                            <span className="truncate">{place.duration}</span>
                            <span className="shrink-0 font-bold text-[#FF9F43]">{place.budget}</span>
                          </div>
                        </div>

                        <div className="flex flex-1 flex-col p-5">
                          <div className="flex items-center justify-between gap-3">
                            <h3 className="font-display text-lg font-bold tracking-tight text-[#F1F5F9]">
                              {place.name}
                            </h3>
                            <ArrowRight
                              aria-hidden="true"
                              className="h-4 w-4 shrink-0 text-[#FF9F43] transition duration-300 group-hover:translate-x-1"
                            />
                          </div>
                          <p className="mt-2 line-clamp-2 min-h-[2.75rem] text-sm leading-6 text-[#94A3B8]">
                            {place.description}
                          </p>
                          <p className="mt-auto pt-4 text-xs font-bold uppercase tracking-[0.14em] text-[#38BDF8]">
                            Explore destination
                          </p>
                        </div>
                      </button>
                    </article>
                  </Reveal>
                ))}
              </div>

              {destinations.length > 8 && (
                <div className="mt-9 text-center">
                  <button
                    type="button"
                    onClick={() => setShowAllDestinations((isShowingAll) => !isShowingAll)}
                    className="tp-btn-press rounded-full border border-[#334155] bg-[#172337] px-6 py-3 text-sm font-semibold
                    text-[#F1F5F9] shadow-md shadow-black/20 hover:border-[#FF9F43]/50 hover:text-[#FF9F43]"
                  >
                    {showAllDestinations ? 'Show fewer destinations' : `Show all ${destinations.length} destinations`}
                  </button>
                </div>
              )}
            </section>

            {/* Features Showcase */}
            <section id="features" className="scroll-mt-20 border-y border-[#334155]/60 bg-[#10192B]/65 py-16 sm:py-20">
              <div className="mx-auto max-w-7xl px-5 sm:px-8 lg:px-10">
                <SectionHeading
                  eyebrow="Built for real trips"
                  title="Everything you need in one planner"
                  subtitle="From the first destination idea to splitting the final expense with your group."
                  accentColor="text-[#38BDF8]"
                />
                <div className="mt-9 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {FEATURE_HIGHLIGHTS.map((feature, index) => {
                    const Icon = feature.icon
                    return (
                      <Reveal key={feature.title} delay={Math.min(index * 55, 250)}>
                        <article className="flex h-full flex-col rounded-3xl border border-[#334155] bg-[#172337] p-6 shadow-md shadow-black/15 transition duration-300 hover:border-[#475569]">
                          <span className={`flex h-11 w-11 items-center justify-center rounded-2xl border ${feature.bg} ${feature.accent}`} aria-hidden="true">
                            <Icon className="h-5 w-5" />
                          </span>
                          <h3 className="mt-4 font-display text-lg font-bold text-[#F1F5F9]">
                            {feature.title}
                          </h3>
                          <p className="mt-2 text-sm leading-6 text-[#94A3B8]">
                            {feature.description}
                          </p>
                        </article>
                      </Reveal>
                    )
                  })}
                </div>
              </div>
            </section>

            {/* How It Works */}
            <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8 sm:py-20 lg:px-10">
              <SectionHeading
                eyebrow="Simple workflow"
                title="How TripPartner works"
                subtitle="Three straightforward steps from idea to ready-to-travel itinerary."
              />
              <div className="mt-9 grid gap-5 md:grid-cols-3">
                {HOW_IT_WORKS_STEPS.map((item, index) => (
                  <Reveal key={item.step} delay={index * 70}>
                    <article className="relative flex h-full flex-col rounded-3xl border border-[#334155] bg-[#172337] p-6">
                      <span className={`font-display inline-flex h-11 w-11 items-center justify-center rounded-2xl border text-sm font-bold ${item.accent}`}>
                        {item.step}
                      </span>
                      <h3 className="mt-4 font-display text-lg font-bold text-[#F1F5F9]">
                        {item.title}
                      </h3>
                      <p className="mt-2 text-sm leading-6 text-[#94A3B8]">
                        {item.description}
                      </p>
                    </article>
                  </Reveal>
                ))}
              </div>

              <div className="mt-10 flex flex-col items-center justify-between gap-5 rounded-[2rem] border border-[#FF9F43]/30 bg-[#172337] p-7 text-center sm:flex-row sm:p-9 sm:text-left">
                <div>
                  <h3 className="font-display text-2xl font-bold text-[#F1F5F9]">
                    Ready to plan your next trip?
                  </h3>
                  <p className="mt-1.5 text-sm text-[#94A3B8]">
                    Build a personalized itinerary, review budgets honestly, and organize your group in minutes.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPlanner(true)}
                  className="tp-btn-press inline-flex shrink-0 items-center gap-2 rounded-full bg-[#FF9F43] px-7 py-3.5 text-sm font-bold text-[#0B1120] shadow-lg shadow-[#FF9F43]/20 hover:bg-[#FFB366]"
                >
                  <Compass className="h-4 w-4" aria-hidden="true" />
                  Start Planning
                </button>
              </div>
            </section>
          </>
        )}
      </main>

      {/* Professional Midnight Footer */}
      <footer className="border-t border-[#334155]/70 bg-[#10192B]">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-5 py-8 text-center sm:flex-row sm:px-8 sm:text-left lg:px-10">
          <BrandMark size="sm" showTag />
          <div className="flex flex-wrap items-center justify-center gap-6 text-sm text-[#94A3B8]">
            <a href="#home" className="transition hover:text-[#F1F5F9]">Home</a>
            <a href="#explore" className="transition hover:text-[#F1F5F9]">Explore</a>
            <a href="#features" className="transition hover:text-[#F1F5F9]">Features</a>
            <Link to="/my-trips" className="transition hover:text-[#F1F5F9]">My Trips</Link>
            <Link to="/privacy-policy" className="transition hover:text-[#F1F5F9]">Privacy Policy</Link>
            <Link to="/terms-of-service" className="transition hover:text-[#F1F5F9]">Terms of Service</Link>
          </div>
          <p className="text-xs text-[#64748B]">Thoughtful AI travel planning for India.</p>
        </div>
      </footer>
    </div>
  )
}

export default App
