export const GEMINI_MAX_ATTEMPTS = 3
export const FALLBACK_ITINERARY_MODEL = 'gemini-helium'
export const FALLBACK_RECOMMENDATION_MODEL = 'gemini-3.5-flash-lite'

const RETRY_BASE_DELAY_MS = 1_000
const RETRY_MAX_DELAY_MS = 4_000
const NETWORK_ERROR_CODES = new Set([
  'ECONNABORTED',
  'ECONNREFUSED',
  'ECONNRESET',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ENOTFOUND',
  'EAI_AGAIN',
  'ETIMEDOUT',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_SOCKET',
])
const TRANSIENT_API_CODES = new Set([
  'INTERNAL',
  'RESOURCE_EXHAUSTED',
  'UNAVAILABLE',
])

const getErrorChain = (error) => {
  const chain = []
  const seen = new Set()
  let current = error

  while (current && typeof current === 'object' && !seen.has(current)) {
    chain.push(current)
    seen.add(current)
    current = current.cause
  }

  return chain
}

export const getGeminiErrorStatus = (error) => {
  for (const cause of getErrorChain(error)) {
    const status = Number(cause.status ?? cause.statusCode ?? cause.response?.status)
    if (Number.isInteger(status) && status >= 100 && status <= 599) {
      return status
    }
  }

  return undefined
}

const getErrorCodes = (error) => getErrorChain(error)
  .map((cause) => typeof cause.code === 'string' ? cause.code.toUpperCase() : '')

const hasErrorName = (error, names) => getErrorChain(error)
  .some((cause) => names.has(cause.name))

const hasErrorCode = (error, codes) => getErrorCodes(error)
  .some((code) => codes.has(code))

export const getGeminiFailureReason = (error) => {
  const status = getGeminiErrorStatus(error)

  if (status === 429 || hasErrorCode(error, new Set(['RESOURCE_EXHAUSTED']))) {
    return 'rate_limited'
  }

  if (
    status === 408
    || hasErrorName(error, new Set(['RequestTimeoutError', 'TimeoutError', 'APIConnectionTimeoutError']))
    || hasErrorCode(error, new Set(['ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT']))
  ) {
    return 'timeout'
  }

  if (status >= 500 || hasErrorCode(error, new Set(['INTERNAL', 'UNAVAILABLE']))) {
    return 'server_error'
  }

  if (
    hasErrorName(error, new Set(['ConnectionError', 'APIConnectionError']))
    || hasErrorCode(error, NETWORK_ERROR_CODES)
  ) {
    return 'network_error'
  }

  return status ? `http_${status}` : 'request_error'
}

export const isRetryableGeminiError = (error) => {
  const status = getGeminiErrorStatus(error)

  return status === 408
    || status === 429
    || (status >= 500 && status <= 599)
    || hasErrorName(error, new Set([
      'RequestTimeoutError',
      'TimeoutError',
      'ConnectionError',
      'APIConnectionError',
      'APIConnectionTimeoutError',
    ]))
    || hasErrorCode(error, NETWORK_ERROR_CODES)
    || hasErrorCode(error, TRANSIENT_API_CODES)
}

export const canFallbackAfterGeminiError = (error) => {
  const status = getGeminiErrorStatus(error)

  return status === 408
    || status === 429
    || (status >= 500 && status <= 599)
    || hasErrorCode(error, TRANSIENT_API_CODES)
}

export class GeminiRequestError extends Error {
  constructor(cause, { model, attempts }) {
    super('Gemini itinerary request failed')
    this.name = 'GeminiRequestError'
    this.cause = cause
    this.model = model
    this.attempts = attempts
    this.status = getGeminiErrorStatus(cause)
    this.failureReason = getGeminiFailureReason(cause)
  }
}

const wait = (milliseconds) => new Promise((resolve) => {
  setTimeout(resolve, milliseconds)
})

const getRetryDelay = (retryIndex, random) => {
  const exponentialDelay = Math.min(
    RETRY_MAX_DELAY_MS,
    RETRY_BASE_DELAY_MS * (2 ** retryIndex),
  )

  return Math.round(exponentialDelay * (0.8 + (random() * 0.4)))
}

export const requestGeminiWithFallback = async ({
  primaryModel,
  fallbackModel = FALLBACK_ITINERARY_MODEL,
  request,
  sleep = wait,
  random = Math.random,
  shouldRetry = isRetryableGeminiError,
  shouldFallback = canFallbackAfterGeminiError,
  getRetryReason = getGeminiFailureReason,
  shouldContinue = () => true,
  onAttempt = () => {},
  onRetry = () => {},
}) => {
  let attempts = 0
  let lastModel = primaryModel

  const attempt = async (model) => {
    attempts += 1
    lastModel = model
    onAttempt({ model, attempt: attempts, maxAttempts: GEMINI_MAX_ATTEMPTS })
    return request(model)
  }

  const fail = (cause) => {
    throw new GeminiRequestError(cause, { model: lastModel, attempts })
  }

  const scheduleRetry = async (cause, nextModel, retryIndex) => {
    const delayMs = getRetryDelay(retryIndex, random)
    onRetry({
      model: lastModel,
      nextModel,
      nextAttempt: attempts + 1,
      maxAttempts: GEMINI_MAX_ATTEMPTS,
      delayMs,
      reason: getRetryReason(cause),
    })
    await sleep(delayMs)
  }

  let primaryError
  try {
    return {
      interaction: await attempt(primaryModel),
      model: primaryModel,
      attempts,
    }
  } catch (error) {
    primaryError = error
    if (!shouldRetry(error) || !shouldContinue(error, primaryModel, attempts)) {
      fail(error)
    }
  }

  await scheduleRetry(primaryError, primaryModel, 0)

  try {
    return {
      interaction: await attempt(primaryModel),
      model: primaryModel,
      attempts,
    }
  } catch (error) {
    primaryError = error
    if (
      !shouldRetry(error)
      || !shouldFallback(error)
      || fallbackModel === primaryModel
      || !shouldContinue(error, fallbackModel, attempts)
    ) {
      fail(error)
    }
  }

  await scheduleRetry(primaryError, fallbackModel, 1)

  try {
    return {
      interaction: await attempt(fallbackModel),
      model: fallbackModel,
      attempts,
    }
  } catch (error) {
    fail(error)
  }
}
