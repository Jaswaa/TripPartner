/**
 * Bounded in-memory sliding-window rate limiter.
 * Periodically prunes expired buckets and enforces a hard maxEntries cap so
 * traffic from many unique IPs cannot grow memory unbounded on free-tier hosts.
 */
export const createSlidingWindowRateLimiter = ({
  maxRequests,
  windowMs,
  maxEntries = 10_000,
} = {}) => {
  const buckets = new Map()
  let lastCleanupAt = 0

  const prune = (now) => {
    for (const [key, timestamps] of buckets) {
      if (timestamps.length === 0 || now - timestamps[timestamps.length - 1] >= windowMs) {
        buckets.delete(key)
      }
    }
    if (buckets.size > maxEntries) {
      const overflow = buckets.size - maxEntries
      let removed = 0
      for (const key of buckets.keys()) {
        buckets.delete(key)
        removed += 1
        if (removed >= overflow) break
      }
    }
    lastCleanupAt = now
  }

  return (key, now = Date.now()) => {
    if (now - lastCleanupAt >= windowMs || buckets.size > maxEntries) {
      prune(now)
    }

    const recent = (buckets.get(key) ?? []).filter((ts) => now - ts < windowMs)
    if (recent.length >= maxRequests) {
      buckets.delete(key)
      buckets.set(key, recent)
      return Math.max(1, Math.ceil((windowMs - (now - recent[0])) / 1_000))
    }

    recent.push(now)
    buckets.delete(key)
    buckets.set(key, recent)
    if (buckets.size > maxEntries) {
      prune(now)
    }
    return 0
  }
}
