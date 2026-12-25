import { useEffect, useRef, useState } from 'react'
import { Compass } from 'lucide-react'

const prefersReducedMotion = () => (
  typeof window !== 'undefined'
  && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
)

export function Reveal({ children, delay = 0, className = '' }) {
  const ref = useRef(null)
  const [visible, setVisible] = useState(() => (
    typeof IntersectionObserver === 'undefined' || prefersReducedMotion()
  ))

  useEffect(() => {
    if (visible || typeof IntersectionObserver === 'undefined') {
      return undefined
    }
    const element = ref.current
    if (!element) return undefined

    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setVisible(true)
        observer.disconnect()
      }
    }, { threshold: 0.08, rootMargin: '0px 0px -32px 0px' })

    observer.observe(element)
    return () => observer.disconnect()
  }, [visible])

  return (
    <div
      ref={ref}
      style={{ transitionDelay: delay ? `${delay}ms` : undefined }}
      className={`tp-reveal ${visible ? 'is-visible' : ''} ${className}`}
    >
      {children}
    </div>
  )
}

export function AnimatedCounter({ value, formatter, duration = 650, className = '' }) {
  const target = Number(value) || 0
  const [displayValue, setDisplayValue] = useState(() => (
    prefersReducedMotion() ? target : 0
  ))
  const prevTargetRef = useRef(prefersReducedMotion() ? target : 0)

  useEffect(() => {
    if (prefersReducedMotion()) {
      prevTargetRef.current = target
      return undefined
    }

    const startValue = prevTargetRef.current
    const diff = target - startValue
    if (diff === 0) return undefined

    const startTime = performance.now()
    let frameId = 0

    const tick = (now) => {
      const elapsed = now - startTime
      const progress = Math.min(elapsed / duration, 1)
      const eased = 1 - Math.pow(1 - progress, 3)
      const next = startValue + diff * eased
      setDisplayValue(progress >= 1 ? target : next)
      if (progress < 1) {
        frameId = requestAnimationFrame(tick)
      } else {
        prevTargetRef.current = target
      }
    }

    frameId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frameId)
  }, [duration, target])

  const shownValue = prefersReducedMotion() ? target : displayValue
  const formatted = formatter
    ? formatter(Math.round(shownValue))
    : Math.round(shownValue).toLocaleString('en-IN')

  return <span className={`tp-tabular ${className}`}>{formatted}</span>
}

export function CategoryDonutChart({
  items = [],
  centerLabel = 'Total',
  centerValue = '',
  formatter = (val) => `₹${Number(val).toLocaleString('en-IN')}`,
  size = 200,
}) {
  const [activeIndex, setActiveIndex] = useState(-1)
  const validItems = items.filter((item) => Number(item.value) > 0)
  const total = validItems.reduce((sum, item) => sum + Number(item.value), 0)

  if (total <= 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#334155] bg-[#10192B]/60 px-4 py-8 text-center">
        <p className="text-sm font-medium text-[#94A3B8]">No positive expense values to visualize yet.</p>
      </div>
    )
  }

  const radius = 74
  const strokeWidth = 20
  const circumference = 2 * Math.PI * radius
  const gap = validItems.length > 1 ? 3 : 0

  const segments = validItems.reduce((acc, item, index) => {
    const ratio = Number(item.value) / total
    const rawLength = ratio * circumference
    const length = Math.max(rawLength - gap, 2)
    const previousOffset = acc.length > 0 ? acc[acc.length - 1].nextOffset : 0
    acc.push({
      ...item,
      index,
      ratio,
      percent: Math.round(ratio * 100),
      strokeDasharray: `${length} ${circumference}`,
      strokeDashoffset: -previousOffset,
      nextOffset: previousOffset + rawLength,
    })
    return acc
  }, [])

  const activeSegment = activeIndex >= 0 ? segments[activeIndex] : null

  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:gap-8">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg
          viewBox="0 0 200 200"
          className="h-full w-full -rotate-90"
          role="img"
          aria-label={`Expense breakdown chart: ${segments.map((s) => `${s.label} ${s.percent}%`).join(', ')}`}
        >
          <circle
            cx="100"
            cy="100"
            r={radius}
            fill="none"
            stroke="#1E2D45"
            strokeWidth={strokeWidth}
          />
          {segments.map((segment) => {
            const isActive = activeIndex === segment.index
            const isDimmed = activeIndex >= 0 && !isActive
            return (
              <circle
                key={segment.label}
                cx="100"
                cy="100"
                r={radius}
                fill="none"
                stroke={segment.color}
                strokeWidth={isActive ? strokeWidth + 5 : strokeWidth}
                strokeDasharray={segment.strokeDasharray}
                strokeDashoffset={segment.strokeDashoffset}
                strokeLinecap="butt"
                tabIndex={0}
                aria-label={`${segment.label}: ${formatter(segment.value)} (${segment.percent}%)`}
                onMouseEnter={() => setActiveIndex(segment.index)}
                onMouseLeave={() => setActiveIndex(-1)}
                onFocus={() => setActiveIndex(segment.index)}
                onBlur={() => setActiveIndex(-1)}
                className="cursor-pointer outline-none transition-all duration-200"
                style={{ opacity: isDimmed ? 0.35 : 1 }}
              />
            )
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-8 text-center">
          <span className="max-w-[104px] truncate text-[9.5px] font-bold uppercase tracking-[0.1em] text-[#94A3B8]">
            {activeSegment ? activeSegment.label : centerLabel}
          </span>
          <span className="tp-tabular mt-1 text-base font-bold tracking-tight text-[#F1F5F9] sm:text-lg">
            {activeSegment ? formatter(activeSegment.value) : centerValue}
          </span>
          {activeSegment && (
            <span
              className="mt-0.5 text-[11px] font-semibold"
              style={{ color: activeSegment.color }}
            >
              {activeSegment.percent}% of total
            </span>
          )}
        </div>
      </div>

      <ul className="grid w-full flex-1 gap-2" aria-label="Chart breakdown">
        {segments.map((segment) => {
          const isActive = activeIndex === segment.index
          return (
            <li key={segment.label}>
              <button
                type="button"
                onMouseEnter={() => setActiveIndex(segment.index)}
                onMouseLeave={() => setActiveIndex(-1)}
                onFocus={() => setActiveIndex(segment.index)}
                onBlur={() => setActiveIndex(-1)}
                className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left transition ${
                  isActive
                    ? 'border-[#334155] bg-[#1E2D45]'
                    : 'border-transparent bg-[#10192B]/60 hover:border-[#334155] hover:bg-[#1E2D45]/70'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="h-3 w-3 shrink-0 rounded-full"
                    style={{ backgroundColor: segment.color }}
                    aria-hidden="true"
                  />
                  <span className="truncate text-sm font-medium text-[#F1F5F9]">
                    {segment.label}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2.5">
                  <span className="tp-tabular text-xs font-semibold text-[#94A3B8]">
                    {segment.percent}%
                  </span>
                  <span className="tp-tabular text-sm font-bold text-[#F1F5F9]">
                    {formatter(segment.value)}
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export function TravelLoader({ title, subtitle, skeletonCount = 3, showCards = false }) {
  return (
    <div className="py-5 text-center" role="status" aria-live="polite">
      <div className="relative mx-auto mb-5 flex h-20 w-20 items-center justify-center">
        <svg viewBox="0 0 80 80" className="absolute inset-0 h-full w-full" aria-hidden="true">
          <circle
            cx="40"
            cy="40"
            r="34"
            fill="none"
            stroke="#334155"
            strokeWidth="2"
            strokeDasharray="6 6"
            className="tp-dash-flow"
          />
          <circle cx="40" cy="40" r="24" fill="#172337" stroke="#FF9F43" strokeOpacity="0.35" strokeWidth="1.5" />
        </svg>
        <Compass className="tp-compass-drift relative z-10 h-8 w-8 text-[#FF9F43]" strokeWidth={2} />
      </div>

      <h2 id="planner-title" className="font-display text-xl font-bold text-[#F1F5F9] sm:text-2xl">
        {title}
      </h2>
      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[#94A3B8]">
        {subtitle}
      </p>

      {showCards ? (
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3" aria-hidden="true">
          {Array.from({ length: skeletonCount }).map((_, idx) => (
            <div key={idx} className="overflow-hidden rounded-2xl border border-[#334155] bg-[#172337]">
              <div className="tp-skeleton aspect-[4/3] w-full" />
              <div className="p-3">
                <div className="tp-skeleton h-3.5 w-3/4 rounded-md" />
                <div className="tp-skeleton mt-2 h-2.5 w-1/2 rounded-md" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-6 space-y-3 text-left" aria-hidden="true">
          {Array.from({ length: skeletonCount }).map((_, idx) => (
            <div key={idx} className="flex items-start gap-3 rounded-2xl border border-[#334155] bg-[#10192B]/80 p-3.5">
              <div className="tp-skeleton h-9 w-9 shrink-0 rounded-xl" />
              <div className="flex-1 space-y-2">
                <div className="tp-skeleton h-3.5 w-1/3 rounded-md" />
                <div className="tp-skeleton h-3 w-5/6 rounded-md" />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
