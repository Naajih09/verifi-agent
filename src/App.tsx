import { ReactNode, useCallback, useEffect, useMemo, useState } from 'react'
import {
  BusinessDto,
  BusinessWorkspaceDto,
  ClaimAssessment,
} from '../shared/domain.js'
import AuthScreen from './components/AuthScreen.js'
import ClaimsTab from './components/ClaimsTab.js'
import CreateBusiness from './components/CreateBusiness.js'
import PackTab from './components/PackTab.js'
import StellarPanel from './components/StellarPanel.js'
import {
  darkBtn,
  inputCls,
  Mutate,
  parseSensitive,
  primaryBtn,
  scoreBarColor,
  VERDICT_STYLE,
} from './components/ui.js'
import { api, ApiError, BusinessInput, setAuthToken } from './lib/api.js'
import { devAuthEnabled, supabase, supabaseConfigured, type Session } from './lib/supabase.js'

/**
 * Verifi web client — mobile-first (designed at 360px, scales up).
 * Bottom navigation + single-column flows on phones; top tabs and
 * two-column layouts from `md:`/`lg:` up. All data comes from the
 * API/database; nothing business-critical lives in localStorage.
 */

type Tab = 'home' | 'claims' | 'memory' | 'pack' | 'stellar'

const TABS: Array<{ key: Tab; label: string; icon: ReactNode }> = [
  {
    key: 'home',
    label: 'Home',
    icon: <path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />,
  },
  {
    key: 'claims',
    label: 'Claims',
    icon: <path d="M6 3h9l4 4v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm3 13 2 2 4-4-1.4-1.4L11 15.2l-.6-.6z" />,
  },
  {
    key: 'memory',
    label: 'Memory',
    icon: <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 5h-2v6l5 3 1-1.7-4-2.4z" />,
  },
  {
    key: 'pack',
    label: 'Proof pack',
    icon: <path d="M12 2 3 6v2h18V6zm-7 8v8H3v2h18v-2h-2v-8h-3v8h-3v-8h-2v8H8v-8z" />,
  },
  {
    key: 'stellar',
    label: 'Stellar',
    icon: <path d="M12 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6zm-1 7.3V20h2V9.3a5 5 0 0 0 2-.8l2.6 2.6L19 9.7l-2.6-2.6A7 7 0 0 1 12 9a7 7 0 0 1-4.4-1.9L5 9.7l1.4 1.4L9 8.5a5 5 0 0 0 2 .8zM4 14a8 8 0 0 0 16 0h-2.2a5.8 5.8 0 0 1-11.6 0z" />,
  },
]

/**
 * Auth gate: with Supabase configured, the workspace only opens for a
 * signed-in session and the API receives the Supabase access token.
 * Local dev may bypass with VITE_DEV_AUTH=true + server AUTH_MODE=dev.
 * A production build without Supabase env shows a config error — never
 * fake auth.
 */
export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(
    supabase ? undefined : null,
  )

  useEffect(() => {
    if (!supabase) return
    void supabase.auth.getSession().then(({ data }) => {
      setAuthToken(data.session?.access_token ?? null)
      setSession(data.session)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
      setAuthToken(next?.access_token ?? null)
      setSession(next)
    })
    return () => listener.subscription.unsubscribe()
  }, [])

  if (supabaseConfigured) {
    if (session === undefined) {
      return (
        <div className="mx-auto w-full max-w-md px-4 pt-16">
          <LoadingSkeleton />
        </div>
      )
    }
    if (!session) return <AuthScreen />
    return (
      <VerifiApp
        userEmail={session.user.email ?? ''}
        onSignOut={() => void supabase?.auth.signOut()}
      />
    )
  }

  if (devAuthEnabled) return <VerifiApp userEmail="Local dev" devMode />
  return <ConfigError />
}

function ConfigError() {
  return (
    <div className="mx-auto w-full max-w-md px-4 pt-16">
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h1 className="text-xl font-extrabold">
          Verifi<span className="text-emerald-500">.</span>
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Sign-in is not configured yet. Set <code>VITE_SUPABASE_URL</code> and{' '}
          <code>VITE_SUPABASE_ANON_KEY</code> (see docs/supabase-setup.md), then
          redeploy.
        </p>
      </section>
    </div>
  )
}

function VerifiApp(props: { userEmail: string; onSignOut?: () => void; devMode?: boolean }) {
  const { userEmail, onSignOut, devMode } = props
  const [tab, setTab] = useState<Tab>('home')
  const [businesses, setBusinesses] = useState<BusinessDto[] | null>(null)
  const [workspace, setWorkspace] = useState<BusinessWorkspaceDto | null>(null)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [reveal, setRevealState] = useState<Record<string, boolean>>({})

  const fail = (e: unknown) =>
    setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.')

  const loadBusiness = useCallback(async (id: string) => {
    setBusy('Loading business…')
    try {
      setWorkspace(await api.getWorkspace(id))
      setRevealState({})
      setError('')
    } catch (e) {
      fail(e)
    } finally {
      setBusy('')
    }
  }, [])

  useEffect(() => {
    ;(async () => {
      try {
        const list = await api.listBusinesses()
        setBusinesses(list)
        if (list.length > 0) await loadBusiness(list[0].id)
      } catch (e) {
        setBusinesses([])
        fail(e)
      }
    })()
  }, [loadBusiness])

  const mutate: Mutate = async (label, fn) => {
    setBusy(label)
    setError('')
    try {
      setWorkspace(await fn())
      setBusinesses(await api.listBusinesses())
    } catch (e) {
      fail(e)
    } finally {
      setBusy('')
    }
  }

  const ws = workspace
  const assessments = useMemo(
    () =>
      new Map<string, ClaimAssessment>(
        (ws?.latestVerification?.results ?? []).map((a) => [a.claimId, a]),
      ),
    [ws],
  )

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 bg-[#0b1220] text-white shadow">
        <div className="mx-auto max-w-6xl px-4 pb-3 pt-4">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-2xl font-extrabold tracking-tight">
                Verifi<span className="text-emerald-400">.</span>
              </h1>
              <p className="truncate text-xs text-slate-300 sm:text-sm">
                Proof, not promises<span className="hidden sm:inline"> — for SME founders &amp; investors</span>.
              </p>
            </div>
            {ws && !creating && (
              <div className="shrink-0 rounded-2xl bg-white/10 px-4 py-2 text-center">
                <div className="text-2xl font-extrabold leading-none text-emerald-400">
                  {ws.trustScore ?? '—'}
                </div>
                <div className="mt-1 text-[10px] uppercase tracking-wider text-slate-300">
                  Trust / 100
                </div>
              </div>
            )}
          </div>

          <div className="mt-3 flex items-center justify-between gap-3 text-xs text-slate-300">
            <span className="min-w-0 truncate">
              {devMode ? 'Local dev mode (no sign-in)' : userEmail}
            </span>
            {onSignOut && (
              <button
                onClick={onSignOut}
                className="min-h-11 shrink-0 rounded-xl bg-white/10 px-4 font-semibold text-white transition hover:bg-white/20"
              >
                Sign out
              </button>
            )}
          </div>

          {businesses && businesses.length > 0 && (
            <div className="mt-3">
              <label htmlFor="business-picker" className="sr-only">
                Business
              </label>
              <select
                id="business-picker"
                className="min-h-11 w-full min-w-0 rounded-xl border border-white/20 bg-white/10 px-3 text-base text-white outline-none sm:max-w-md [&>option]:text-slate-900"
                value={creating ? '__new' : (ws?.business.id ?? '')}
                onChange={(e) => {
                  if (e.target.value === '__new') {
                    setCreating(true)
                  } else {
                    setCreating(false)
                    void loadBusiness(e.target.value)
                  }
                }}
              >
                {businesses.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                    {b.isDemo ? ' · demo data' : ''}
                  </option>
                ))}
                <option value="__new">+ Create another business</option>
              </select>
            </div>
          )}

          {/* Top tabs: tablet/desktop. Phones use the bottom bar. */}
          {ws && !creating && (
            <nav className="mt-3 hidden gap-2 md:flex" aria-label="Sections">
              {TABS.map((t) => (
                <button
                  key={t.key}
                  onClick={() => setTab(t.key)}
                  className={`inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold transition ${
                    tab === t.key
                      ? 'bg-emerald-500 text-white'
                      : 'bg-white/10 text-slate-200 hover:bg-white/20'
                  }`}
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden>
                    {t.icon}
                  </svg>
                  {t.label}
                </button>
              ))}
            </nav>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 pb-28 pt-4 md:pb-10 lg:max-w-6xl">
        {error && (
          <div
            role="alert"
            className="mb-4 flex items-start justify-between gap-3 rounded-2xl bg-rose-50 p-4 text-sm font-medium text-rose-800"
          >
            <span>⚠️ {error}</span>
            <button
              className="min-h-11 shrink-0 px-2 font-bold"
              onClick={() => setError('')}
              aria-label="Dismiss"
            >
              ✕
            </button>
          </div>
        )}
        {busy && (
          <p
            className="mb-4 rounded-2xl bg-emerald-50 p-3 text-sm font-medium text-emerald-800"
            aria-live="polite"
          >
            {busy}
          </p>
        )}

        {businesses === null ? (
          <LoadingSkeleton />
        ) : creating || businesses.length === 0 ? (
          <CreateBusiness
            first={businesses.length === 0}
            busy={Boolean(busy)}
            onCancel={businesses.length > 0 ? () => setCreating(false) : undefined}
            onCreate={async (input) => {
              setBusy('Creating your business…')
              setError('')
              try {
                const created = await api.createBusiness(input)
                setWorkspace(created)
                setBusinesses(await api.listBusinesses())
                setCreating(false)
                setTab('claims')
              } catch (e) {
                fail(e)
              } finally {
                setBusy('')
              }
            }}
          />
        ) : !ws ? (
          <LoadingSkeleton />
        ) : (
          <>
            {ws.business.isDemo && (
              <p className="mb-4 rounded-2xl bg-amber-50 p-3 text-sm font-medium text-amber-900">
                You are viewing the fictional demo business (seeded explicitly). Create your real
                business from the picker above — demo data never mixes with real data.
              </p>
            )}
            {tab === 'home' && (
              <HomeTab
                ws={ws}
                assessments={assessments}
                busy={Boolean(busy)}
                onVerify={() =>
                  mutate('Running rules-based verification…', () =>
                    api.runVerification(ws.business.id),
                  )
                }
                onGoClaims={() => setTab('claims')}
                onSaveBusiness={(input) =>
                  mutate('Saving business…', () => api.updateBusiness(ws.business.id, input))
                }
              />
            )}
            {tab === 'claims' && (
              <ClaimsTab ws={ws} assessments={assessments} busy={Boolean(busy)} mutate={mutate} />
            )}
            {tab === 'memory' && <MemoryTab ws={ws} />}
            {tab === 'pack' && (
              <PackTab
                ws={ws}
                reveal={reveal}
                setReveal={(fn) => setRevealState(fn)}
                busy={Boolean(busy)}
                mutate={mutate}
                onGoStellar={() => setTab('stellar')}
              />
            )}
            {tab === 'stellar' && (
              <StellarPanel
                pack={ws.proofPacks[0] ?? null}
                stale={ws.verificationStale}
                onGoPack={() => setTab('pack')}
                onRecord={async (record) => {
                  const pack = ws.proofPacks[0]
                  if (!pack) return
                  await mutate('Recording Stellar result…', () =>
                    api.recordStellar(ws.business.id, pack.id, record),
                  )
                }}
              />
            )}
          </>
        )}

        <footer className="mt-10 text-center text-xs leading-relaxed text-slate-400">
          Verifi checks claims with a transparent rules-based engine — every score shows its
          reasons. It is not a substitute for investor due diligence.
        </footer>
      </main>

      {/* Bottom navigation: phones only, thumb-reachable, 56px targets. */}
      {ws && !creating && (
        <nav
          aria-label="Sections"
          className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
        >
          <div className="mx-auto grid max-w-3xl grid-cols-5">
            {TABS.map((t) => (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                aria-current={tab === t.key ? 'page' : undefined}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-2 text-[11px] font-semibold ${
                  tab === t.key ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                <svg viewBox="0 0 24 24" className="h-6 w-6 fill-current" aria-hidden>
                  {t.icon}
                </svg>
                {t.label}
              </button>
            ))}
          </div>
        </nav>
      )}
    </div>
  )
}

function LoadingSkeleton() {
  return (
    <div className="space-y-4" aria-label="Loading">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-28 animate-pulse rounded-3xl bg-white shadow-sm" />
      ))}
      <p className="text-center text-sm text-slate-500">Loading your workspace…</p>
    </div>
  )
}

function HomeTab(props: {
  ws: BusinessWorkspaceDto
  assessments: Map<string, ClaimAssessment>
  busy: boolean
  onVerify: () => void
  onGoClaims: () => void
  onSaveBusiness: (input: Partial<BusinessInput>) => void
}) {
  const { ws } = props
  const b = ws.business
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({
    name: b.name,
    sector: b.sector,
    city: b.city,
    country: b.country,
    foundedYear: String(b.foundedYear),
    pitch: b.pitch,
    sensitive: Object.entries(b.sensitiveFields)
      .map(([k, v]) => `${k}: ${v}`)
      .join('\n'),
  })

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <section className="min-w-0 rounded-3xl bg-white p-5 shadow-sm lg:col-span-2">
        <h2 className="text-xl font-bold">{b.name}</h2>
        <p className="mt-0.5 text-sm text-slate-500">
          {b.sector} · {b.city}, {b.country} · since {b.foundedYear}
        </p>
        <p className="mt-3 text-sm leading-relaxed">{b.pitch}</p>

        {ws.claims.length === 0 ? (
          <div className="mt-5 rounded-2xl bg-slate-50 p-4 text-sm">
            <p className="font-semibold">No claims yet.</p>
            <p className="mt-1 text-slate-600">
              Add the claims investors will ask about — revenue, customers, registration, team —
              then attach evidence for each.
            </p>
            <button onClick={props.onGoClaims} className={`${primaryBtn} mt-3 w-full sm:w-auto`}>
              Add your first claim
            </button>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {ws.claims.map((c) => {
              const a = props.assessments.get(c.id)
              return (
                <div key={c.id}>
                  <div className="flex items-start justify-between gap-3 text-sm">
                    <span className="font-medium leading-snug">{c.statement}</span>
                    {a ? (
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${VERDICT_STYLE[a.verdict]}`}
                      >
                        {a.verdict.replace(/_/g, ' ')} · {a.score}
                      </span>
                    ) : (
                      <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                        not verified
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full ${a ? scoreBarColor(a.score) : 'bg-slate-300'}`}
                      style={{ width: `${a?.score ?? 0}%` }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        )}

        <button
          onClick={() => setEditing((v) => !v)}
          className="mt-5 inline-flex min-h-11 items-center px-2 text-sm font-semibold text-emerald-700"
        >
          {editing ? 'Close editor' : 'Edit business profile'}
        </button>
        {editing && (
          <form
            className="mt-2 space-y-3 border-t border-slate-100 pt-4"
            onSubmit={(e) => {
              e.preventDefault()
              props.onSaveBusiness({
                name: form.name,
                sector: form.sector,
                city: form.city,
                country: form.country,
                foundedYear: Number(form.foundedYear),
                pitch: form.pitch,
                sensitiveFields: parseSensitive(form.sensitive),
              })
              setEditing(false)
            }}
          >
            <input aria-label="Business name" className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            <input aria-label="Sector" className={inputCls} value={form.sector} onChange={(e) => setForm({ ...form, sector: e.target.value })} required />
            <div className="grid grid-cols-2 gap-3">
              <input aria-label="City" className={inputCls} value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} required />
              <input aria-label="Country" className={inputCls} value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} required />
            </div>
            <input aria-label="Founded year" type="number" inputMode="numeric" className={inputCls} value={form.foundedYear} onChange={(e) => setForm({ ...form, foundedYear: e.target.value })} required />
            <textarea aria-label="Pitch" rows={3} className={`${inputCls} min-h-24`} value={form.pitch} onChange={(e) => setForm({ ...form, pitch: e.target.value })} required />
            <textarea aria-label="Private fields" rows={3} className={`${inputCls} min-h-24`} value={form.sensitive} onChange={(e) => setForm({ ...form, sensitive: e.target.value })} placeholder="Private fields, one per line: Label: value" />
            <button type="submit" disabled={props.busy} className={`${darkBtn} w-full sm:w-auto`}>
              Save profile
            </button>
          </form>
        )}
      </section>

      <div className="space-y-4">
        <section className="rounded-3xl bg-white p-5 shadow-sm">
          <h3 className="font-bold">Verification</h3>
          <p className="mt-1 text-sm leading-relaxed text-slate-500">
            A transparent rules-based engine checks every claim against its evidence — document
            strength, recency, relevance, numeric consistency and corroboration. Runs are saved,
            so score changes are auditable.
          </p>
          {ws.latestVerification ? (
            <p className="mt-2 text-sm">
              Last run {ws.latestVerification.createdAt.slice(0, 10)} · trust score{' '}
              <strong>{ws.latestVerification.trustScore}/100</strong>
              {ws.verificationStale && (
                <span className="mt-1 block font-medium text-amber-700">
                  Claims or evidence changed since then — re-run to update scores.
                </span>
              )}
            </p>
          ) : (
            <p className="mt-2 text-sm text-slate-500">Not verified yet.</p>
          )}
          <button
            onClick={props.onVerify}
            disabled={props.busy || ws.claims.length === 0}
            className={`${primaryBtn} mt-3 w-full`}
          >
            ▶ Run verification
          </button>
        </section>

        <section className="rounded-3xl bg-white p-5 shadow-sm">
          <h3 className="font-bold">Next best actions</h3>
          {ws.nextActions.length === 0 ? (
            <p className="mt-2 text-sm text-emerald-700">
              {ws.claims.length === 0
                ? 'Add claims and evidence to get guidance here.'
                : 'Every claim is verified. You are ready to share a proof pack.'}
            </p>
          ) : (
            <ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-relaxed text-slate-700">
              {ws.nextActions.map((a, i) => (
                <li key={i}>{a}</li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}

function MemoryTab({ ws }: { ws: BusinessWorkspaceDto }) {
  return (
    <section className="rounded-3xl bg-white p-5 shadow-sm">
      <h2 className="text-lg font-bold">Memory &amp; audit trail</h2>
      <p className="mt-1 text-sm leading-relaxed text-slate-500">
        Every claim, document, verification run and score change is remembered in the database —
        so a verdict from month 1 can be audited in month 3, and investors can see why a score
        moved.
      </p>
      {ws.memoryEvents.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">Nothing recorded yet.</p>
      ) : (
        <ol className="mt-5">
          {ws.memoryEvents.map((m) => (
            <li key={m.id} className="relative border-l-2 border-emerald-200 pb-5 pl-6 last:pb-0">
              <span className="absolute -left-[7px] top-1 h-3 w-3 rounded-full bg-emerald-500" />
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                {m.createdAt.slice(0, 10)} · {m.kind.replace(/_/g, ' ')}
              </div>
              <p className="mt-0.5 text-sm leading-relaxed">{m.summary}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
