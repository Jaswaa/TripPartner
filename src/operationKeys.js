const STORAGE_PREFIX = 'trippartner.operation-key.v1:'

export const getOrCreateOperationKey = (scope, request) => {
  const storageKey = `${STORAGE_PREFIX}${scope}`
  const fingerprint = JSON.stringify(request)
  const stored = sessionStorage.getItem(storageKey)

  if (stored) {
    try {
      const operation = JSON.parse(stored)
      if (operation.fingerprint === fingerprint && typeof operation.key === 'string') {
        return operation.key
      }
    } catch {
      sessionStorage.removeItem(storageKey)
    }
  }

  const key = globalThis.crypto.randomUUID()
  sessionStorage.setItem(storageKey, JSON.stringify({ fingerprint, key }))
  return key
}

export const clearOperationKey = (scope) => {
  sessionStorage.removeItem(`${STORAGE_PREFIX}${scope}`)
}
