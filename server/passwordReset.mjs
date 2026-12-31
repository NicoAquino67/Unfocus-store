import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'

const passwordResetCodePattern = /^\d{6}$/
const legacyPasswordResetTokenPattern = /^[a-f0-9]{64}$/i
const passwordResetAttemptWindowMs = 10 * 60 * 1000
const maximumPasswordResetAttempts = 3

export const createPasswordResetCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0')

export const readPasswordResetHmacSecret = (env = process.env) => {
  const configuredSecret = env.PASSWORD_RESET_HMAC_SECRET?.trim()
  if (env.NODE_ENV === 'production' && (!configuredSecret || Buffer.byteLength(configuredSecret) < 32)) {
    throw new Error('PASSWORD_RESET_HMAC_SECRET es obligatorio en producción y debe tener al menos 32 bytes.')
  }
  return configuredSecret || randomBytes(32).toString('hex')
}

export const hashPasswordResetCode = (code, secret) => createHmac('sha256', secret).update(code).digest('hex')

const safelyMatchesHash = (candidate, storedHash) => {
  if (!/^[a-f0-9]{64}$/i.test(storedHash)) return false
  const candidateBuffer = Buffer.from(candidate, 'hex')
  const storedBuffer = Buffer.from(storedHash, 'hex')
  return candidateBuffer.length === storedBuffer.length && timingSafeEqual(candidateBuffer, storedBuffer)
}

export const isValidPasswordResetToken = (token, storedHash, secret) => {
  if (passwordResetCodePattern.test(token)) {
    return safelyMatchesHash(hashPasswordResetCode(token, secret), storedHash)
  }
  if (legacyPasswordResetTokenPattern.test(token)) {
    const legacyHash = createHash('sha256').update(token).digest('hex')
    return safelyMatchesHash(legacyHash, storedHash)
  }
  return false
}

export function createPasswordResetAttemptLimiter() {
  const attemptsByIp = new Map()
  return (ip, now = Date.now()) => {
    const key = ip || 'unknown'
    const activeAttempts = (attemptsByIp.get(key) ?? []).filter((time) => now - time < passwordResetAttemptWindowMs)
    if (activeAttempts.length >= maximumPasswordResetAttempts) {
      attemptsByIp.set(key, activeAttempts)
      return false
    }
    activeAttempts.push(now)
    attemptsByIp.set(key, activeAttempts)
    return true
  }
}
