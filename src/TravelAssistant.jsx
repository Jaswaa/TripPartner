import { useEffect, useRef, useState } from 'react'
import { Compass, Send, Sparkles, X } from 'lucide-react'
import { postAssistantMessage } from './tripApi.js'
import { useAuth } from './auth/useAuth.js'
import { StatusNotice } from './components/ui/Primitives.jsx'
import { normalizeCityDisplayName } from '../shared/circuitPlanner.js'

const MAX_HISTORY_MESSAGES = 10
const SUGGESTIONS = [
  'How can we reduce our trip budget?',
  'Suggest adventure activities.',
  'What should we pack?',
  'Suggest alternative tourist attractions.',
  'How can we improve our itinerary?',
]

const formatINR = (amount) => `₹${Number(amount).toLocaleString('en-IN')}`

function TravelAssistant({
  tripId,
  destination,
  departureLocation,
  days,
  travellers,
  budgetPerPersonINR,
  totalGroupBudgetINR,
}) {
  const { csrfToken } = useAuth()
  const [isOpen, setIsOpen] = useState(false)
  const [messages, setMessages] = useState([])
  const [history, setHistory] = useState([])
  const [draft, setDraft] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [error, setError] = useState('')
  const conversationRef = useRef(null)
  const requestControllerRef = useRef(null)
  const sendingRef = useRef(false)

  useEffect(() => () => requestControllerRef.current?.abort(), [])

  useEffect(() => {
    if (!isOpen) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return
    const conversation = conversationRef.current
    conversation?.scrollTo({
      top: conversation.scrollHeight,
      behavior: 'smooth',
    })
  }, [error, history, isOpen, isSending, messages])

  const sendMessage = async (value) => {
    const message = value.trim()
    if (!message || sendingRef.current) return

    sendingRef.current = true
    setIsSending(true)
    setError('')
    setDraft('')
    setMessages((current) => [...current, { role: 'user', content: message }])

    const controller = new AbortController()
    requestControllerRef.current = controller
    let timedOut = false
    const timeoutId = window.setTimeout(() => {
      timedOut = true
      controller.abort()
    }, 35_000)

    try {
      const result = await postAssistantMessage(
        tripId,
        message,
        history.slice(-MAX_HISTORY_MESSAGES),
        csrfToken,
        controller.signal,
      )
      if (typeof result.message !== 'string' || !result.message.trim()) {
        throw new Error('TripPartner AI sent an empty reply. Please try again.')
      }

      const assistantMessage = {
        role: 'assistant',
        content: result.message.trim(),
      }
      setMessages((current) => [...current, assistantMessage])
      setHistory((current) => [
        ...current,
        { role: 'user', content: message },
        assistantMessage,
      ].slice(-MAX_HISTORY_MESSAGES))
    } catch (requestError) {
      if (requestError.name === 'AbortError') {
        if (timedOut) {
          setError('TripPartner AI took too long to reply. Please try again.')
        }
      } else {
        setError(requestError.message || 'TripPartner AI could not reply. Please try again.')
      }
    } finally {
      window.clearTimeout(timeoutId)
      sendingRef.current = false
      setIsSending(false)
      requestControllerRef.current = null
    }
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    sendMessage(draft)
  }

  const personalizedSuggestions = [
    SUGGESTIONS[0],
    `Suggest adventure activities in ${destination}.`,
    SUGGESTIONS[2],
    `Suggest alternative attractions in ${destination}.`,
    SUGGESTIONS[4],
  ]

  return (
    <>
      {isOpen && (
        <section
          role="dialog"
          aria-label="TripPartner AI travel assistant"
          className="tp-animate-drawer fixed bottom-20 left-3 right-3 z-50 flex max-h-[calc(100dvh-6.25rem)]
          w-auto flex-col overflow-hidden rounded-3xl border border-[#334155] bg-[#10192B]
          shadow-2xl shadow-black/60 sm:bottom-24 sm:left-auto sm:right-6 sm:w-[25rem]"
        >
          <header className="flex items-start justify-between gap-3 border-b border-[#334155] bg-[#172337] px-4 py-3.5">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#FF9F43]/30 bg-[#FF9F43]/15 text-[#FF9F43]">
                <Compass className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="font-display text-base font-bold text-[#F1F5F9]">TripPartner AI</h2>
                <p className="text-xs text-[#94A3B8]">Your context-aware travel assistant</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Close travel assistant"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#94A3B8]
              transition hover:bg-[#1E2D45] hover:text-[#F1F5F9] focus-visible:outline
              focus-visible:outline-2 focus-visible:outline-[#FF9F43]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </header>

          <div className="border-b border-[#334155]/70 bg-[#0B1120]/70 px-4 py-2.5">
            <p className="truncate text-xs font-semibold text-[#F1F5F9]">
              {normalizeCityDisplayName(departureLocation)} <span className="text-[#FF9F43]">→</span> {destination}
            </p>
            <p className="tp-tabular mt-0.5 text-[11px] text-[#94A3B8]">
              {days} {Number(days) === 1 ? 'day' : 'days'} · {travellers}{' '}
              {Number(travellers) === 1 ? 'traveller' : 'travellers'} ·{' '}
              {formatINR(budgetPerPersonINR)}/person · {formatINR(totalGroupBudgetINR)} total
            </p>
          </div>

          <div
            ref={conversationRef}
            aria-live="polite"
            aria-relevant="additions text"
            className="planner-scroll-region min-h-44 flex-1 space-y-3 overflow-y-auto px-3.5 py-4"
          >
            <div className="max-w-[88%] rounded-2xl rounded-bl-md border border-[#334155]/80 bg-[#172337] px-3.5 py-2.5 text-sm leading-relaxed text-[#F1F5F9]">
              Hi! I’m ready to help with your <span className="font-semibold text-[#FF9F43]">{destination}</span> trip.
              Ask me about your schedule, budget, food, transport, or what to pack.
            </div>

            {messages.map((message, index) => (
              <div
                key={`${message.role}-${index}`}
                className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <p className={`max-w-[88%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                  message.role === 'user'
                    ? 'rounded-br-md bg-[#FF9F43] font-medium text-[#0B1120]'
                    : 'rounded-bl-md border border-[#334155]/80 bg-[#172337] text-[#F1F5F9]'
                }`}>
                  {message.content}
                </p>
              </div>
            ))}

            {messages.length === 0 && (
              <div className="pt-1">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#94A3B8]">
                  Suggested questions
                </p>
                <div className="flex flex-wrap gap-2">
                  {personalizedSuggestions.map((question) => (
                    <button
                      key={question}
                      type="button"
                      disabled={isSending}
                      onClick={() => sendMessage(question)}
                      className="rounded-xl border border-[#334155] bg-[#172337] px-3 py-1.5 text-left
                      text-xs font-medium text-[#38BDF8] transition hover:border-[#38BDF8]/50
                      hover:bg-[#1E2D45] disabled:opacity-50"
                    >
                      {question}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {isSending && (
              <div role="status" className="inline-flex items-center gap-2 rounded-2xl rounded-bl-md border border-[#334155]/80 bg-[#172337] px-3.5 py-2.5 text-xs text-[#94A3B8]">
                <span className="flex gap-1" aria-hidden="true">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#FF9F43] [animation-delay:-0.3s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#FF9F43] [animation-delay:-0.15s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#FF9F43]" />
                </span>
                Thinking…
              </div>
            )}

            {error && (
              <StatusNotice tone="warning" className="text-xs">{error}</StatusNotice>
            )}
          </div>

          <form onSubmit={handleSubmit} className="flex items-center gap-2 border-t border-[#334155] bg-[#172337]/90 p-3">
            <label className="sr-only" htmlFor="travel-assistant-message">Your message</label>
            <input
              id="travel-assistant-message"
              value={draft}
              maxLength={2_000}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Ask about your trip…"
              disabled={isSending}
              className="h-11 min-w-0 flex-1 rounded-xl border border-[#334155] bg-[#0B1120] px-3.5
              text-sm text-[#F1F5F9] placeholder:text-[#64748B] outline-none transition
              focus:border-[#FF9F43] focus:ring-4 focus:ring-[#FF9F43]/15 disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={!draft.trim() || isSending}
              aria-label="Send message"
              className="tp-btn-press flex h-11 w-11 shrink-0 items-center justify-center rounded-xl
              bg-[#FF9F43] text-[#0B1120] hover:bg-[#FFB366] focus-visible:outline focus-visible:outline-2
              focus-visible:outline-offset-2 focus-visible:outline-[#FF9F43] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
        className="tp-btn-press fixed bottom-4 right-3 z-50 inline-flex items-center gap-2 rounded-full
        border border-[#FF9F43]/40 bg-[#172337] px-4 py-3 text-sm font-bold text-[#F1F5F9]
        shadow-xl shadow-black/50 backdrop-blur-md hover:border-[#FF9F43] hover:bg-[#1E2D45]
        focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2
        focus-visible:outline-[#FF9F43] sm:bottom-6 sm:right-6 sm:px-5"
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#FF9F43] text-[#0B1120]">
          {isOpen ? <X className="h-3.5 w-3.5" aria-hidden="true" /> : <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />}
        </span>
        <span>{isOpen ? 'Close AI' : 'Ask TripPartner AI'}</span>
      </button>
    </>
  )
}

export default TravelAssistant
