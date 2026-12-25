import { describe, expect, it } from 'vitest'
import { isCompleteOtpCode, normalizeOtpCode, otpErrorKind, otpErrorMessage } from './auth-code.js'
describe('email code helpers', () => {
  it('normalizes pasted codes to 6 digits', () => {
    expect(normalizeOtpCode(' 12-34 5678 ')).toBe('123456')
    expect(normalizeOtpCode('abc')).toBe('')
  })
  it('checks completeness', () => {
    expect(isCompleteOtpCode('123456')).toBe(true)
    expect(isCompleteOtpCode('12345')).toBe(false)
  })
  it('maps errors', () => {
    expect(otpErrorKind('Token has expired')).toBe('expired')
    expect(otpErrorKind('For security purposes, you can only request this after 60 seconds')).toBe('rateLimited')
    expect(otpErrorKind('Invalid token')).toBe('invalid')
    expect(otpErrorMessage('Invalid token')).toContain('not correct')
  })
})
