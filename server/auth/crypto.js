import { createHmac, randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto'
import { promisify } from 'node:util'

const scryptAsync = promisify(scrypt)
const SCRYPT_COST = 32_768
const SCRYPT_BLOCK_SIZE = 8
const SCRYPT_PARALLELIZATION = 1
const SCRYPT_KEY_LENGTH = 64
const SCRYPT_MAX_MEMORY = 64 * 1024 * 1024

const derivePasswordKey = (password, salt) => scryptAsync(
  password,
  salt,
  SCRYPT_KEY_LENGTH,
  {
    N: SCRYPT_COST,
    r: SCRYPT_BLOCK_SIZE,
    p: SCRYPT_PARALLELIZATION,
    maxmem: SCRYPT_MAX_MEMORY,
  },
)

export const hashPassword = async (password) => {
  const salt = randomBytes(16)
  const derivedKey = await derivePasswordKey(password, salt)

  return [
    'scrypt',
    SCRYPT_COST,
    SCRYPT_BLOCK_SIZE,
    SCRYPT_PARALLELIZATION,
    salt.toString('hex'),
    derivedKey.toString('hex'),
  ].join('$')
}

export const verifyPassword = async (password, encodedHash) => {
  const [algorithm, cost, blockSize, parallelization, saltHex, keyHex, extra] =
    typeof encodedHash === 'string' ? encodedHash.split('$') : []

  if (
    algorithm !== 'scrypt'
    || Number(cost) !== SCRYPT_COST
    || Number(blockSize) !== SCRYPT_BLOCK_SIZE
    || Number(parallelization) !== SCRYPT_PARALLELIZATION
    || !/^[a-f0-9]{32}$/i.test(saltHex || '')
    || !/^[a-f0-9]{128}$/i.test(keyHex || '')
    || extra !== undefined
  ) {
    return false
  }

  const expectedKey = Buffer.from(keyHex, 'hex')
  const actualKey = await derivePasswordKey(password, Buffer.from(saltHex, 'hex'))

  return timingSafeEqual(expectedKey, actualKey)
}

export const hashRefreshToken = (token) => createHash('sha256')
  .update(token)
  .digest('hex')

const createCsrfMac = (nonce, secret) => createHmac(
  'sha256',
  createHmac('sha256', secret).update('trippartner-csrf-v1').digest(),
)
  .update(nonce)
  .digest('base64url')

export const createCsrfToken = (secret) => {
  const nonce = randomBytes(32).toString('base64url')
  return `${nonce}.${createCsrfMac(nonce, secret)}`
}

export const verifyCsrfToken = (token, secret) => {
  if (typeof token !== 'string') return false

  const [nonce, mac, extra] = token.split('.')
  if (
    extra !== undefined
    || !/^[A-Za-z0-9_-]{43}$/.test(nonce || '')
    || !/^[A-Za-z0-9_-]{43}$/.test(mac || '')
  ) {
    return false
  }

  const expected = Buffer.from(createCsrfMac(nonce, secret))
  const actual = Buffer.from(mac)
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

export const createRefreshToken = () => randomBytes(32).toString('base64url')
