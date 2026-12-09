import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import test from 'node:test'
import {
  createPasswordResetAttemptLimiter,
  createPasswordResetCode,
  hashPasswordResetCode,
  isValidPasswordResetToken,
} from './passwordReset.mjs'

test('genera y valida códigos de recuperación de seis dígitos', () => {
  const secret = randomBytes(32).toString('hex')
  const code = createPasswordResetCode()
  const storedHash = hashPasswordResetCode(code, secret)
  const zeroPrefixedCode = '001234'
  const zeroPrefixedHash = hashPasswordResetCode(zeroPrefixedCode, secret)

  assert.match(code, /^\d{6}$/)
  assert.equal(isValidPasswordResetToken(code, storedHash, secret), true)
  assert.equal(isValidPasswordResetToken(zeroPrefixedCode, zeroPrefixedHash, secret), true)
  assert.equal(isValidPasswordResetToken(code, storedHash, `${secret}different`), false)
  assert.equal(isValidPasswordResetToken('12345x', storedHash, secret), false)
})

test('acepta tokens largos existentes durante su vigencia', () => {
  const legacyToken = randomBytes(32).toString('hex')
  const legacyHash = createHash('sha256').update(legacyToken).digest('hex')

  assert.equal(isValidPasswordResetToken(legacyToken, legacyHash, 'unused-secret'), true)
  assert.equal(isValidPasswordResetToken(`${legacyToken}0`, legacyHash, 'unused-secret'), false)
})

test('limita a tres intentos por IP durante diez minutos', () => {
  const allowAttempt = createPasswordResetAttemptLimiter()
  const now = 1_000_000

  assert.equal(allowAttempt('192.0.2.1', now), true)
  assert.equal(allowAttempt('192.0.2.1', now + 1), true)
  assert.equal(allowAttempt('192.0.2.1', now + 2), true)
  assert.equal(allowAttempt('192.0.2.1', now + 3), false)
  assert.equal(allowAttempt('192.0.2.2', now + 3), true)
  assert.equal(allowAttempt('192.0.2.1', now + 10 * 60 * 1000), true)
})
