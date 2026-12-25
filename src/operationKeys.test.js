import assert from 'node:assert/strict'
import test from 'node:test'
import { clearOperationKey, getOrCreateOperationKey } from './operationKeys.js'

const storage = new Map()
globalThis.sessionStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: (key) => storage.delete(key),
}

test('an operation key is stable for the same request and rotates for changed inputs', () => {
  const request = { destination: 'Mysuru', days: 2 }
  const first = getOrCreateOperationKey('regenerate:trip-1', request)
  const retry = getOrCreateOperationKey('regenerate:trip-1', request)
  const changed = getOrCreateOperationKey('regenerate:trip-1', {
    ...request,
    days: 3,
  })

  assert.equal(first, retry)
  assert.notEqual(first, changed)
  clearOperationKey('regenerate:trip-1')
  assert.notEqual(getOrCreateOperationKey('regenerate:trip-1', request), first)
})
