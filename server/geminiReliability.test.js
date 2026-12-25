import assert from 'node:assert/strict'
import test from 'node:test'
import {
  GeminiRequestError,
  requestGeminiWithFallback,
} from './geminiReliability.js'

const createHttpError = (status) => Object.assign(
  new Error(`HTTP ${status}`),
  { status },
)

test('retries a transient primary failure and returns the successful primary model', async () => {
  const models = []
  const delays = []
  let requests = 0

  const result = await requestGeminiWithFallback({
    primaryModel: 'primary-model',
    fallbackModel: 'fallback-model',
    request: async (model) => {
      models.push(model)
      requests += 1
      if (requests === 1) throw createHttpError(503)
      return { output_text: '{"ok":true}' }
    },
    sleep: async (delay) => delays.push(delay),
    random: () => 0.5,
  })

  assert.deepEqual(models, ['primary-model', 'primary-model'])
  assert.deepEqual(delays, [1_000])
  assert.equal(result.model, 'primary-model')
  assert.equal(result.attempts, 2)
})

test('uses the fallback only after transient primary failures and stays within three attempts', async () => {
  const models = []
  const delays = []

  const result = await requestGeminiWithFallback({
    primaryModel: 'primary-model',
    fallbackModel: 'fallback-model',
    request: async (model) => {
      models.push(model)
      if (model === 'primary-model') throw createHttpError(503)
      return { output_text: '{"ok":true}' }
    },
    sleep: async (delay) => delays.push(delay),
    random: () => 0.5,
  })

  assert.deepEqual(models, ['primary-model', 'primary-model', 'fallback-model'])
  assert.deepEqual(delays, [1_000, 2_000])
  assert.equal(result.model, 'fallback-model')
  assert.equal(result.attempts, 3)
})

test('retries 429 responses and falls back within the three-attempt limit', async () => {
  const models = []

  const result = await requestGeminiWithFallback({
    primaryModel: 'primary-model',
    fallbackModel: 'fallback-model',
    request: async (model) => {
      models.push(model)
      if (model === 'primary-model') throw createHttpError(429)
      return { output_text: '{"ok":true}' }
    },
    sleep: async () => {},
    random: () => 0.5,
  })

  assert.deepEqual(models, ['primary-model', 'primary-model', 'fallback-model'])
  assert.equal(result.model, 'fallback-model')
  assert.equal(result.attempts, 3)
})

test('does not retry or fall back on permanent request or authentication errors', async () => {
  for (const status of [400, 403]) {
    const models = []

    await assert.rejects(
      requestGeminiWithFallback({
        primaryModel: 'primary-model',
        fallbackModel: 'fallback-model',
        request: async (model) => {
          models.push(model)
          throw createHttpError(status)
        },
        sleep: async () => assert.fail('permanent errors must not be retried'),
      }),
      (error) => error instanceof GeminiRequestError
        && error.status === status
        && error.attempts === 1,
    )

    assert.deepEqual(models, ['primary-model'])
  }
})

test('retries connection failures on the primary model without using fallback', async () => {
  const models = []
  const connectionError = Object.assign(new Error('connection reset'), {
    name: 'ConnectionError',
    code: 'ECONNRESET',
  })

  await assert.rejects(
    requestGeminiWithFallback({
      primaryModel: 'primary-model',
      fallbackModel: 'fallback-model',
      request: async (model) => {
        models.push(model)
        throw connectionError
      },
      sleep: async () => {},
      random: () => 0.5,
    }),
    (error) => error instanceof GeminiRequestError
      && error.failureReason === 'network_error'
      && error.attempts === 2,
  )

  assert.deepEqual(models, ['primary-model', 'primary-model'])
})

test('retries request timeouts on the primary model without using fallback', async () => {
  const models = []
  const timeoutError = Object.assign(new Error('request timeout'), {
    name: 'RequestTimeoutError',
  })

  await assert.rejects(
    requestGeminiWithFallback({
      primaryModel: 'primary-model',
      fallbackModel: 'fallback-model',
      request: async (model) => {
        models.push(model)
        throw timeoutError
      },
      sleep: async () => {},
      random: () => 0.5,
    }),
    (error) => error instanceof GeminiRequestError
      && error.failureReason === 'timeout'
      && error.attempts === 2,
  )

  assert.deepEqual(models, ['primary-model', 'primary-model'])
})
