/** Email one-time-code helpers (Supabase Auth OTP). */
export const OTP_RESEND_COOLDOWN_SECONDS = 60
/** Supabase email OTP length configured for Verifi (Providers > Email). */
export const OTP_CODE_LENGTH = 6
export function normalizeOtpCode(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, OTP_CODE_LENGTH)
}
export function isCompleteOtpCode(code: string): boolean {
  return new RegExp(`^\\d{${OTP_CODE_LENGTH}}$`).test(code)
}
export type OtpErrorKind = 'expired' | 'invalid' | 'rateLimited' | 'other'
export function otpErrorKind(message: string): OtpErrorKind {
  const m = message.toLowerCase()
  if (m.includes('expired')) return 'expired'
  if (m.includes('rate limit') || m.includes('too many') || m.includes('security purposes')) return 'rateLimited'
  if (m.includes('invalid') || m.includes('token') || m.includes('otp')) return 'invalid'
  return 'other'
}
export function otpErrorMessage(message: string): string {
  switch (otpErrorKind(message)) {
    case 'expired': return 'That code has expired. Request a new code and try again.'
    case 'rateLimited': return 'Too many code requests. Please wait a minute, then try again.'
    case 'invalid': return 'That code is not correct. Check the 6 digits and try again.'
    default: return message
  }
}
