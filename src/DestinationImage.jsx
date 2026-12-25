import { useEffect, useRef, useState } from 'react'
import {
  formatAttributionText,
  getCachedDestinationImageDetails,
  loadDestinationImageDetails,
} from './destinationImages.js'

const ATTRIBUTION_POSITION_CLASSES = {
  'bottom-right': 'bottom-2.5 right-3',
  'bottom-left': 'bottom-2.5 left-3',
  'top-right': 'right-3 top-3',
}

function NeutralPlaceholder({ label, className }) {
  return (
    <div
      className={`flex flex-col items-center justify-center bg-gradient-to-br
      from-[#0B1120] via-[#172337] to-[#1E2D45] text-[#94A3B8] ${className}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 64 48"
        fill="none"
        className="h-10 w-12 opacity-75"
        aria-hidden="true"
      >
        <path
          d="M6 40L22 18L33 32L41 22L58 40H6Z"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <circle cx="44" cy="12" r="4" stroke="currentColor" strokeWidth="2.5" />
      </svg>
      {label && (
        <span className="mt-1.5 max-w-[85%] truncate text-[11px] font-medium tracking-wide text-[#94A3B8]">
          {label}
        </span>
      )}
    </div>
  )
}

export default function DestinationImage({
  name,
  state = '',
  className = 'h-20 w-full sm:h-24',
  imgClassName = 'h-full w-full object-cover',
  overlayClassName = '',
  eager = false,
  decorative = true,
  showAttribution = false,
  attributionPosition = 'bottom-right',
  placeholderLabel = '',
}) {
  const imageKey = `${String(name ?? '').trim()}::${String(state ?? '').trim()}`
  const syncCurated = getCachedDestinationImageDetails(name, state)
  const [stateSnapshot, setStateSnapshot] = useState(() => ({
    key: imageKey,
    status: syncCurated ? 'loaded' : 'idle',
    details: syncCurated,
  }))
  const [shouldLoad, setShouldLoad] = useState(
    Boolean(syncCurated) || eager || typeof IntersectionObserver === 'undefined',
  )
  const containerRef = useRef(null)

  const currentSnapshot = stateSnapshot.key === imageKey
    ? stateSnapshot
    : {
      key: imageKey,
      status: syncCurated ? 'loaded' : 'idle',
      details: syncCurated,
    }

  useEffect(() => {
    if (syncCurated || eager || shouldLoad || typeof IntersectionObserver === 'undefined') {
      return undefined
    }

    const element = containerRef.current
    if (!element) {
      return undefined
    }

    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setShouldLoad(true)
        observer.disconnect()
      }
    }, { rootMargin: '250px' })

    observer.observe(element)
    return () => observer.disconnect()
  }, [eager, shouldLoad, syncCurated, imageKey])

  useEffect(() => {
    if (syncCurated || (!shouldLoad && !eager)) {
      return undefined
    }

    let active = true
    loadDestinationImageDetails(name, { state })
      .then((details) => {
        if (!active) return
        setStateSnapshot({
          key: imageKey,
          status: details?.url ? 'loaded' : 'unavailable',
          details: details?.url ? details : null,
        })
      })
      .catch(() => {
        if (!active) return
        setStateSnapshot({
          key: imageKey,
          status: 'unavailable',
          details: null,
        })
      })

    return () => {
      active = false
    }
  }, [eager, imageKey, name, shouldLoad, state, syncCurated])

  const details = currentSnapshot.details
  const isUnavailable = currentSnapshot.status === 'unavailable'
  const attributionText = formatAttributionText(details)

  const positionClass = /\b(absolute|fixed|sticky|relative)\b/.test(className) ? '' : 'relative'

  if (isUnavailable) {
    return (
      <div ref={containerRef} className={`${positionClass} overflow-hidden ${className}`}>
        <NeutralPlaceholder label={placeholderLabel} className="absolute inset-0 h-full w-full" />
        {overlayClassName && (
          <div aria-hidden="true" className={`pointer-events-none absolute inset-0 ${overlayClassName}`} />
        )}
      </div>
    )
  }

  return (
    <div
      ref={containerRef}
      className={`${positionClass} overflow-hidden ${className} ${
        details?.url ? '' : 'tp-skeleton'
      }`}
    >
      {details?.url && (
        <img
          src={details.url}
          alt={decorative ? '' : (details.alt || `Scenic view of ${name}`)}
          aria-hidden={decorative ? 'true' : undefined}
          className={`absolute inset-0 ${imgClassName}`}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => {
            setStateSnapshot({
              key: imageKey,
              status: 'unavailable',
              details: null,
            })
          }}
        />
      )}

      {overlayClassName && (
        <div aria-hidden="true" className={`pointer-events-none absolute inset-0 ${overlayClassName}`} />
      )}

      {showAttribution && details?.url && attributionText && (
        <a
          href={details.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          title={`Image credit: ${attributionText}`}
          onClick={(event) => event.stopPropagation()}
          className={`absolute z-20 max-w-[calc(100%-1.5rem)] truncate rounded-full border border-white/10 bg-[#0B1120]/70 px-2.5 py-1
          text-[10px] font-medium leading-none text-[#F1F5F9]/85 backdrop-blur-sm transition hover:bg-[#0B1120]/90
          hover:text-white ${ATTRIBUTION_POSITION_CLASSES[attributionPosition] || ATTRIBUTION_POSITION_CLASSES['bottom-right']}`}
        >
          Photo: {attributionText}
        </a>
      )}
    </div>
  )
}
