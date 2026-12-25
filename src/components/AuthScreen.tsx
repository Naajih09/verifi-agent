import { FormEvent, useEffect, useState } from 'react'
import {
  isCompleteOtpCode,
  normalizeOtpCode,
  OTP_RESEND_COOLDOWN_SECONDS,
  otpErrorMessage,
} from '../lib/auth-code.js'
import { supabase } from '../lib/supabase.js'
import { ghostBtn, inputCls, labelCls, primaryBtn } from './ui.js'

/**
 * Sign-in / sign-up (Supabase Auth), mobile-first: single column, 16px
 * inputs (no iOS zoom), ≥44px targets, thumb-reachable primary action.
 * Modes: email+password sign-in, create account, email code (6-digit OTP).
 */

type Mode = 'signin' | 'signup' | 'code'

const MODES: Array<{ key: Mode; label: string }> = [
  { key: 'signin', label: 'Sign in' },
  { key: 'signup', label: 'Create account' },
  { key: 'code', label: 'Email code' },
]

export default function AuthScreen() {
  const [mode, setMode] = useState<Mode>('signin')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [code, setCode] = useState('')
  const [codeSentTo, setCodeSentTo] = useState('')
  const [cooldown, setCooldown] = useState(0)

  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  async function sendCode() {
    if (!supabase) return
    const target = email.trim()
    const { error } = await supabase.auth.signInWithOtp({
      email: target,
      // Keep redirect as fallback if the email template also carries a link.
      options: { emailRedirectTo: window.location.origin },
    })
    if (error) throw error
    setCodeSentTo(target)
    setCode('')
    setCooldown(OTP_RESEND_COOLDOWN_SECONDS)
    setNotice(`We sent a 6-digit sign-in code to ${target}. Enter it below.`)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (mode === 'code') {
        if (!codeSentTo || codeSentTo !== email.trim()) {
          await sendCode()
        } else {
          if (!isCompleteOtpCode(code)) {
            throw new Error('Enter the full 6-digit code from your email.')
          }
          const { error } = await supabase.auth.verifyOtp({
            email: codeSentTo,
            token: code,
            type: 'email',
          })
          if (error) throw error
          // onAuthStateChange in App opens the workspace.
        }
      } else if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: window.location.origin,
            data: name.trim() ? { full_name: name.trim() } : undefined,
          },
        })
        if (error) throw error
        if (!data.session) {
          setNotice(
            'Account created. Confirm your email from the link we sent, then sign in.',
          )
          setMode('signin')
        }
        // With a session, onAuthStateChange in App opens the workspace.
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        })
        if (error) throw error
      }
    } catch (err) {
      setError(err instanceof Error ? otpErrorMessage(err.message) : 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen">
      <header className="bg-[#0b1220] text-white">
        <div className="mx-auto max-w-md px-4 pb-8 pt-10">
          <h1 className="text-3xl font-extrabold tracking-tight">
            Verifi<span className="text-emerald-400">.</span>
          </h1>
          <p className="mt-1 text-sm text-slate-300">
            Proof, not promises — verify your business claims and share an
            investor-ready proof pack.
          </p>
        </div>
      </header>

      <main className="mx-auto w-full max-w-md px-4 pb-16">
        <section className="-mt-4 rounded-3xl bg-white p-5 shadow-sm">
          <div
            className="grid grid-cols-3 gap-1 rounded-2xl bg-slate-100 p-1"
            role="tablist"
            aria-label="Sign-in method"
          >
            {MODES.map((m) => (
              <button
                key={m.key}
                role="tab"
                aria-selected={mode === m.key}
                onClick={() => {
                  setMode(m.key)
                  setError('')
                  setNotice('')
                }}
                className={`min-h-11 rounded-xl px-1 text-[13px] font-semibold leading-tight sm:text-sm transition ${
                  mode === m.key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <h2 className="mt-5 text-lg font-bold">
            {mode === 'signin'
              ? 'Welcome back'
              : mode === 'signup'
                ? 'Create your account'
                : 'Sign in with a code'}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-500">
            {mode === 'code'
              ? 'No password needed — we email you a 6-digit sign-in code.'
              : 'Your businesses, claims and evidence stay private to your account.'}
          </p>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-2xl bg-rose-50 p-3 text-sm font-medium text-rose-800"
            >
              ⚠️ {error}
            </div>
          )}
          {notice && (
            <div
              role="status"
              className="mt-4 rounded-2xl bg-emerald-50 p-3 text-sm font-medium text-emerald-800"
            >
              {notice}
            </div>
          )}

          <form className="mt-4 space-y-4" onSubmit={submit}>
            {mode === 'signup' && (
              <div>
                <label htmlFor="auth-name" className={labelCls}>
                  Your name
                </label>
                <input
                  id="auth-name"
                  className={inputCls}
                  autoComplete="name"
                  placeholder="e.g. Amina Bello"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
            )}
            <div>
              <label htmlFor="auth-email" className={labelCls}>
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                required
                className={inputCls}
                autoComplete="email"
                inputMode="email"
                placeholder="you@business.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            {mode !== 'code' && (
              <div>
                <label htmlFor="auth-password" className={labelCls}>
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={8}
                  className={inputCls}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  placeholder={mode === 'signup' ? 'At least 8 characters' : 'Your password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            )}
            {mode === 'code' && codeSentTo && (
              <div>
                <label htmlFor="auth-code" className={labelCls}>
                  6-digit code from your email
                </label>
                <input
                  id="auth-code"
                  className={`${inputCls} text-center text-xl font-bold tracking-[0.4em]`}
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  placeholder="123456"
                  value={code}
                  onChange={(e) => setCode(normalizeOtpCode(e.target.value))}
                />
                <div className="mt-2 flex items-center justify-between text-sm">
                  <button
                    type="button"
                    className="font-semibold text-emerald-700 disabled:text-slate-400"
                    disabled={busy || cooldown > 0}
                    onClick={async () => {
                      setBusy(true); setError(''); setNotice('')
                      try { await sendCode() } catch (err) {
                        setError(err instanceof Error ? otpErrorMessage(err.message) : 'Could not resend the code.')
                      } finally { setBusy(false) }
                    }}
                  >
                    {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
                  </button>
                  <button
                    type="button"
                    className="font-semibold text-slate-500"
                    onClick={() => { setCodeSentTo(''); setCode(''); setNotice('') }}
                  >
                    Use a different email
                  </button>
                </div>
              </div>
            )}
            <button type="submit" disabled={busy} className={`${primaryBtn} w-full`}>
              {busy
                ? 'Please wait…'
                : mode === 'signin'
                  ? 'Sign in'
                  : mode === 'signup'
                    ? 'Create account'
                    : codeSentTo && codeSentTo === email.trim()
                      ? 'Verify code and sign in'
                      : 'Email me a sign-in code'}
            </button>
          </form>

          {mode === 'signin' && (
            <button
              type="button"
              className={`${ghostBtn} mt-3 w-full`}
              onClick={() => setMode('code')}
            >
              Forgot password? Use an email code
            </button>
          )}
        </section>

        <p className="mt-6 text-center text-xs leading-relaxed text-slate-400">
          Evidence documents are stored privately and only shared with investors
          when you choose to reveal them in a proof pack.
        </p>
      </main>
    </div>
  )
}
