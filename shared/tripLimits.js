export const TRIP_LIMITS = Object.freeze({
  MIN_TRAVELLERS: 1,
  MAX_TRAVELLERS: 50,
  MIN_DAYS: 1,
  MAX_DAYS: 30,
  MIN_BUDGET_INR: 1,
  MAX_BUDGET_INR: 100_000_000,
  MAX_GROUP_TRAVELLERS: 100,
  MAX_GROUP_EXPENSES: 500,
  MAX_GROUP_PAYMENTS: 1_000,
  MAX_EXPENSE_INR: 100_000_000,
  MAX_PAYMENT_INR: 100_000_000,
})

const RESERVED_PROPERTY_KEYS = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'tostring',
  'valueof',
  'hasownproperty',
])

const hasControlCharacter = (text) => {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i)
    if (code <= 0x1F || code === 0x7F) return true
  }
  return false
}

export const isSafeCategoryName = (value) => {
  if (typeof value !== 'string') return false
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > 60) return false
  if (hasControlCharacter(trimmed)) return false
  return !RESERVED_PROPERTY_KEYS.has(trimmed.toLocaleLowerCase('en-US'))
}
