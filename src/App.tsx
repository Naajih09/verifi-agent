import { useEffect, useMemo, useState } from 'react'
import {
  assessClaim,
  buildProofPack,
  diffMemory,
  formatValue,
  labelKind,
  nextActions,
  trustScore,
} from './lib/agent'
import { seedClaims, seedEvidence, seedMemory, seedProfile } from './lib/seed'
import StellarPanel from './components/StellarPanel'
import {
  Claim,
  ClaimAssessment,
  ClaimCategory,
  Evidence,
  EvidenceKind,
  MemoryEvent,
  Verdict,
} from './lib/types'

type Tab = 'overview' | 'claims' | 'memory' | 'pack' | 'stellar'

const VERDICT_STYLE: Record<Verdict, string> = {
  verified: 'bg-emerald-100 text-emerald-800',
  partially_supported: 'bg-lime-100 text-lime-800',
  weak: 'bg-amber-100 text-amber-800',
  unsupported: 'bg-rose-100 text-rose-800',
  contradicted: 'bg-red-200 text-red-900',
}

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`verifi:${key}`)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

export default function App() {
  const [tab, setTab] = useState<Tab>('overview')
  const [claims, setClaims] = useState<Claim[]>(() => load('claims', seedClaims))
  const [evidence, setEvidence] = useState<Evidence[]>(() => load('evidence', seedEvidence))
  const [memory, setMemory] = useState<MemoryEvent[]>(() => load('memory', seedMemory))
  const [lastRun, setLastRun] = useState<ClaimAssessment[] | null>(() => load('lastRun', null))
  const [reveal, setReveal] = useState<Record<string, boolean>>({})
  const [copied, setCopied] = useState(false)
  const [agentLog, setAgentLog] = useState<string[]>([])

  useEffect(() => localStorage.setItem('verifi:claims', JSON.stringify(claims)), [claims])
  useEffect(() => localStorage.setItem('verifi:evidence', JSON.stringify(evidence)), [evidence])
  useEffect(() => localStorage.setItem('verifi:memory', JSON.stringify(memory)), [memory])
  useEffect(() => localStorage.setItem('verifi:lastRun', JSON.stringify(lastRun)), [lastRun])

  const assessments = useMemo(() => claims.map((c) => assessClaim(c, evidence)), [claims, evidence])
  const byId = useMemo(() => new Map(assessments.map((a) => [a.claimId, a])), [assessments])
  const score = trustScore(assessments)
  const actions = nextActions(claims, assessments)
  const pack = useMemo(
    () => buildProofPack(seedProfile, claims, evidence, assessments, reveal),
    [claims, evidence, assessments, reveal],
  )

  function runAgent() {
    const steps = [
      `Recalling ${memory.length} memory events for ${seedProfile.name}…`,
      `Checking ${claims.length} claims against ${evidence.length} evidence items…`,
      'Weighing evidence strength, recency, relevance and numeric consistency…',
      'Comparing against the previous verification run…',
    ]
    setAgentLog([])
    steps.forEach((s, i) => setTimeout(() => setAgentLog((l) => [...l, s]), 350 * (i + 1)))
    setTimeout(() => {
      const events = diffMemory(lastRun, assessments, claims)
      setMemory((m) => [...events, ...m])
      setLastRun(assessments)
      setAgentLog((l) => [...l, `Done. Trust score ${score}/100. ${events.length - 1} change(s) remembered.`])
    }, 350 * (steps.length + 1))
  }

  function addClaim(statement: string, category: ClaimCategory, value?: number, unit?: string) {
    const claim: Claim = {
      id: `c-${Date.now()}`,
      category,
      statement,
      value,
      unit,
      createdAt: new Date().toISOString().slice(0, 10),
    }
    setClaims((c) => [...c, claim])
    setMemory((m) => [
      { id: `m-${Date.now()}`, at: new Date().toISOString(), kind: 'claim_added', summary: `New claim added: "${statement}".` },
      ...m,
    ])
  }

  function addEvidence(ev: Omit<Evidence, 'id'>) {
    setEvidence((e) => [...e, { ...ev, id: `e-${Date.now()}` }])
    setMemory((m) => [
      { id: `m-${Date.now()}`, at: new Date().toISOString(), kind: 'evidence_added', summary: `Evidence added: "${ev.title}" (${labelKind(ev.kind)})${ev.shareable ? '' : ' — kept private'}.` },
      ...m,
    ])
  }

  function toggleShareable(id: string) {
    setEvidence((e) => e.map((x) => (x.id === id ? { ...x, shareable: !x.shareable } : x)))
  }

  function resetDemo() {
    localStorage.removeItem('verifi:claims')
    localStorage.removeItem('verifi:evidence')
    localStorage.removeItem('verifi:memory')
    localStorage.removeItem('verifi:lastRun')
    setClaims(seedClaims)
    setEvidence(seedEvidence)
    setMemory(seedMemory)
    setLastRun(null)
    setAgentLog([])
  }

  return (
    <div className="min-h-screen">
      <header className="bg-[#0b1220] text-white">
        <div className="mx-auto max-w-6xl px-4 py-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-3xl font-extrabold tracking-tight">
                Verifi<span className="text-emerald-400">.</span>
              </h1>
              <p className="mt-1 max-w-xl text-sm text-slate-300">
                Investors don't fund promises. They fund proof. Verifi is an AI agent that checks SME
                claims against evidence, remembers the business over time, and shares investor-ready
                proof — without exposing private data.
              </p>
            </div>
            <div className="rounded-2xl bg-white/10 px-5 py-4 text-center">
              <div className="text-4xl font-extrabold text-emerald-400">{score}</div>
              <div className="text-xs uppercase tracking-wider text-slate-300">Trust score / 100</div>
            </div>
          </div>
          <nav className="mt-5 flex flex-wrap gap-2">
            {(
              [
                ['overview', 'Overview'],
                ['claims', 'Claims & evidence'],
                ['memory', 'Agent memory'],
                ['pack', 'Investor proof pack'],
                ['stellar', 'Stellar ⚓'],
              ] as Array<[Tab, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
                  tab === key ? 'bg-emerald-500 text-white' : 'bg-white/10 text-slate-200 hover:bg-white/20'
                }`}
              >
                {label}
              </button>
            ))}
            <button onClick={resetDemo} className="ml-auto rounded-full px-3 py-1.5 text-xs text-slate-400 hover:text-white">
              Reset demo
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        {tab === 'overview' && (
          <div className="grid gap-6 md:grid-cols-3">
            <section className="rounded-2xl bg-white p-5 shadow-sm md:col-span-2">
              <h2 className="text-lg font-bold">{seedProfile.name}</h2>
              <p className="text-sm text-slate-500">
                {seedProfile.sector} · {seedProfile.city}, {seedProfile.country} · since {seedProfile.foundedYear}
              </p>
              <p className="mt-3 text-sm leading-relaxed">{seedProfile.pitch}</p>
              <div className="mt-5 space-y-3">
                {claims.map((c) => {
                  const a = byId.get(c.id)!
                  return (
                    <div key={c.id}>
                      <div className="flex items-center justify-between gap-3 text-sm">
                        <span className="font-medium">{c.statement}</span>
                        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${VERDICT_STYLE[a.verdict]}`}>
                          {a.verdict.replace(/_/g, ' ')} · {a.score}
                        </span>
                      </div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full ${a.score >= 80 ? 'bg-emerald-500' : a.score >= 55 ? 'bg-lime-500' : a.score >= 30 ? 'bg-amber-500' : 'bg-rose-500'}`}
                          style={{ width: `${a.score}%` }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>

            <section className="space-y-6">
              <div className="rounded-2xl bg-white p-5 shadow-sm">
                <h3 className="font-bold">Run the agent</h3>
                <p className="mt-1 text-sm text-slate-500">
                  Verifi re-checks every claim, compares with what it remembers, and records what changed.
                </p>
                <button
                  onClick={runAgent}
                  className="mt-3 w-full rounded-xl bg-emerald-600 px-4 py-2.5 font-semibold text-white hover:bg-emerald-700"
                >
                  ▶ Run verification
                </button>
                {agentLog.length > 0 && (
                  <ul className="mt-3 space-y-1 rounded-xl bg-slate-50 p-3 font-mono text-xs text-slate-700">
                    {agentLog.map((l, i) => (
                      <li key={i}>› {l}</li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="rounded-2xl bg-white p-5 shadow-sm">
                <h3 className="font-bold">Agent nudges</h3>
                {actions.length === 0 ? (
                  <p className="mt-2 text-sm text-emerald-700">Every claim is verified. Ready to share a proof pack.</p>
                ) : (
                  <ul className="mt-2 list-disc space-y-2 pl-5 text-sm text-slate-700">
                    {actions.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          </div>
        )}

        {tab === 'claims' && (
          <ClaimsTab
            claims={claims}
            evidence={evidence}
            byId={byId}
            onAddClaim={addClaim}
            onAddEvidence={addEvidence}
            onToggleShareable={toggleShareable}
          />
        )}

        {tab === 'memory' && (
          <section className="rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="text-lg font-bold">Agent memory</h2>
            <p className="mt-1 max-w-2xl text-sm text-slate-500">
              Verifi remembers every claim, document and score change — so a claim checked in month 1
              informs month 3, and investors can audit <em>why</em> a verdict changed. Memory persists
              across sessions (locally in this demo; a context store in production).
            </p>
            <ol className="mt-5 space-y-0">
              {memory.map((m) => (
                <li key={m.id} className="relative border-l-2 border-emerald-200 pb-5 pl-6 last:pb-0">
                  <span className="absolute -left-[7px] top-1 h-3 w-3 rounded-full bg-emerald-500" />
                  <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                    {m.at.slice(0, 10)} · {m.kind.replace(/_/g, ' ')}
                  </div>
                  <p className="mt-0.5 text-sm">{m.summary}</p>
                </li>
              ))}
            </ol>
          </section>
        )}

        {tab === 'pack' && (
          <div className="grid gap-6 md:grid-cols-5">
            <section className="rounded-2xl bg-white p-5 shadow-sm md:col-span-2">
              <h2 className="text-lg font-bold">Privacy controls</h2>
              <p className="mt-1 text-sm text-slate-500">
                The founder decides what investors see. Hidden evidence still counts toward the score —
                investors see the verdict, not the raw document. Sensitive fields stay private unless revealed.
              </p>
              <h3 className="mt-4 text-sm font-bold uppercase tracking-wide text-slate-400">Sensitive fields</h3>
              <ul className="mt-2 space-y-2">
                {Object.entries(seedProfile.sensitive).map(([k, v]) => (
                  <li key={k} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2 text-sm">
                    <span>
                      <span className="font-medium">{k}</span>
                      <span className="block text-xs text-slate-500">{reveal[k] ? v : '•••• hidden'}</span>
                    </span>
                    <button
                      onClick={() => setReveal((r) => ({ ...r, [k]: !r[k] }))}
                      className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${reveal[k] ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'}`}
                    >
                      {reveal[k] ? 'Shared' : 'Private'}
                    </button>
                  </li>
                ))}
              </ul>
              <h3 className="mt-5 text-sm font-bold uppercase tracking-wide text-slate-400">Evidence visibility</h3>
              <ul className="mt-2 space-y-2">
                {evidence.map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2 text-sm">
                    <span className="font-medium">{e.title}</span>
                    <button
                      onClick={() => toggleShareable(e.id)}
                      className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${e.shareable ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'}`}
                    >
                      {e.shareable ? 'Shared' : 'Private'}
                    </button>
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-2xl bg-[#0b1220] p-5 text-white shadow-sm md:col-span-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold">Investor proof pack</h2>
                  <p className="text-sm text-slate-400">
                    {pack.business.name} · {pack.business.city}, {pack.business.country}
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-3xl font-extrabold text-emerald-400">{pack.trustScore}</div>
                  <div className="text-[11px] uppercase tracking-wider text-slate-400">Trust score</div>
                </div>
              </div>
              <p className="mt-3 text-sm text-slate-300">{pack.business.pitch}</p>
              <ul className="mt-4 space-y-3">
                {pack.claims.map((c, i) => (
                  <li key={i} className="rounded-xl bg-white/5 p-3">
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="font-medium">{c.statement}</span>
                      <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${VERDICT_STYLE[c.verdict]}`}>
                        {c.verdict.replace(/_/g, ' ')} · {c.score}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      {c.evidenceTitles.length > 0
                        ? `Proof: ${c.evidenceTitles.join('; ')}`
                        : 'No shareable proof attached'}
                      {c.hiddenEvidenceCount > 0 &&
                        ` · +${c.hiddenEvidenceCount} private item(s) verified by agent, not disclosed`}
                    </p>
                  </li>
                ))}
              </ul>
              {Object.keys(pack.revealedFields).length > 0 && (
                <div className="mt-4 rounded-xl bg-white/5 p-3 text-sm">
                  <div className="text-xs font-bold uppercase tracking-wide text-slate-400">Revealed by founder</div>
                  {Object.entries(pack.revealedFields).map(([k, v]) => (
                    <p key={k} className="mt-1">
                      <span className="text-slate-400">{k}:</span> {v}
                    </p>
                  ))}
                </div>
              )}
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <code className="rounded-lg bg-white/10 px-2.5 py-1 font-mono text-xs text-emerald-300">
                  {pack.fingerprint}
                </code>
                <span className="text-xs text-slate-400">
                  Fingerprint — any change to this pack changes it. Generated {pack.generatedAt.slice(0, 10)}.
                </span>
                <button
                  onClick={() => {
                    navigator.clipboard?.writeText(JSON.stringify(pack, null, 2))
                    setCopied(true)
                    setTimeout(() => setCopied(false), 2000)
                  }}
                  className="ml-auto rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold hover:bg-emerald-500"
                >
                  {copied ? 'Copied ✓' : 'Copy pack JSON'}
                </button>
              </div>
            </section>
          </div>
        )}

        {tab === 'stellar' && <StellarPanel pack={pack} />}

        <footer className="mt-8 text-center text-xs text-slate-400">
          Verifi MVP — demo data is fictional. Agent logic runs locally; see README for production seams
          (LLM judge, context/memory store, on-chain proof anchoring).
        </footer>
      </main>
    </div>
  )
}

function ClaimsTab(props: {
  claims: Claim[]
  evidence: Evidence[]
  byId: Map<string, ClaimAssessment>
  onAddClaim: (s: string, c: ClaimCategory, v?: number, u?: string) => void
  onAddEvidence: (e: Omit<Evidence, 'id'>) => void
  onToggleShareable: (id: string) => void
}) {
  const [statement, setStatement] = useState('')
  const [category, setCategory] = useState<ClaimCategory>('revenue')
  const [value, setValue] = useState('')
  const [unit, setUnit] = useState('NGN')
  const [evClaim, setEvClaim] = useState(props.claims[0]?.id ?? '')
  const [evKind, setEvKind] = useState<EvidenceKind>('invoice')
  const [evTitle, setEvTitle] = useState('')
  const [evDetail, setEvDetail] = useState('')
  const [evValue, setEvValue] = useState('')
  const [evShareable, setEvShareable] = useState(true)

  const input = 'w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-emerald-500'

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        {props.claims.map((c) => {
          const a = props.byId.get(c.id)!
          const ev = props.evidence.filter((e) => e.claimId === c.id)
          return (
            <article key={c.id} className="rounded-2xl bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold">{c.statement}</h3>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${VERDICT_STYLE[a.verdict]}`}>
                  {a.verdict.replace(/_/g, ' ')} · {a.score}/100
                </span>
              </div>
              <p className="mt-0.5 text-xs uppercase tracking-wide text-slate-400">
                {c.category}
                {c.value != null && ` · claims ${formatValue(c.value, c.unit)}`}
              </p>
              <ul className="mt-3 space-y-1 text-sm text-slate-700">
                {a.reasons.map((r, i) => (
                  <li key={i}>✓ {r}</li>
                ))}
                {a.gaps.map((g, i) => (
                  <li key={`g${i}`} className="text-amber-700">
                    → {g}
                  </li>
                ))}
              </ul>
              {ev.length > 0 && (
                <ul className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                  {ev.map((e) => (
                    <li key={e.id} className="flex items-center justify-between gap-3 text-sm">
                      <span>
                        <span className="font-medium">{e.title}</span>
                        <span className="text-slate-500">
                          {' '}
                          · {labelKind(e.kind)} · {e.issuedAt}
                          {e.value != null && ` · shows ${formatValue(e.value, c.unit)}`}
                        </span>
                      </span>
                      <button
                        onClick={() => props.onToggleShareable(e.id)}
                        className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${e.shareable ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}`}
                      >
                        {e.shareable ? 'Shared' : 'Private'}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          )
        })}
      </div>

      <div className="space-y-6">
        <form
          className="rounded-2xl bg-white p-5 shadow-sm"
          onSubmit={(e) => {
            e.preventDefault()
            if (!statement.trim()) return
            props.onAddClaim(statement.trim(), category, value ? Number(value) : undefined, value ? unit : undefined)
            setStatement('')
            setValue('')
          }}
        >
          <h3 className="font-bold">Add a claim</h3>
          <div className="mt-3 space-y-2">
            <input className={input} placeholder="e.g. Monthly revenue of NGN 2,000,000" value={statement} onChange={(e) => setStatement(e.target.value)} />
            <div className="grid grid-cols-3 gap-2">
              <select className={input} value={category} onChange={(e) => setCategory(e.target.value as ClaimCategory)}>
                {(['revenue', 'customers', 'operations', 'compliance', 'team', 'impact'] as ClaimCategory[]).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <input className={input} placeholder="Value" inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} />
              <input className={input} placeholder="Unit" value={unit} onChange={(e) => setUnit(e.target.value)} />
            </div>
            <button className="w-full rounded-xl bg-[#0b1220] px-4 py-2 text-sm font-semibold text-white">Add claim</button>
          </div>
        </form>

        <form
          className="rounded-2xl bg-white p-5 shadow-sm"
          onSubmit={(e) => {
            e.preventDefault()
            if (!evTitle.trim() || !evClaim) return
            props.onAddEvidence({
              claimId: evClaim,
              kind: evKind,
              title: evTitle.trim(),
              detail: evDetail.trim() || evTitle.trim(),
              value: evValue ? Number(evValue) : undefined,
              issuedAt: new Date().toISOString().slice(0, 10),
              shareable: evShareable,
            })
            setEvTitle('')
            setEvDetail('')
            setEvValue('')
          }}
        >
          <h3 className="font-bold">Add evidence</h3>
          <div className="mt-3 space-y-2">
            <select className={input} value={evClaim} onChange={(e) => setEvClaim(e.target.value)}>
              {props.claims.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.statement}
                </option>
              ))}
            </select>
            <select className={input} value={evKind} onChange={(e) => setEvKind(e.target.value as EvidenceKind)}>
              {(Object.keys({ bank_statement: 1, invoice: 1, receipt: 1, registration: 1, photo: 1, contract: 1, platform_export: 1, testimonial: 1, other: 1 }) as EvidenceKind[]).map((k) => (
                <option key={k} value={k}>
                  {labelKind(k)}
                </option>
              ))}
            </select>
            <input className={input} placeholder="Title, e.g. December bank statement" value={evTitle} onChange={(e) => setEvTitle(e.target.value)} />
            <input className={input} placeholder="What does it show?" value={evDetail} onChange={(e) => setEvDetail(e.target.value)} />
            <input className={input} placeholder="Figure it shows (optional)" inputMode="numeric" value={evValue} onChange={(e) => setEvValue(e.target.value)} />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={evShareable} onChange={(e) => setEvShareable(e.target.checked)} />
              Shareable with investors
            </label>
            <button className="w-full rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white">Attach evidence</button>
          </div>
        </form>
      </div>
    </div>
  )
}
