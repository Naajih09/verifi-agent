import { FormEvent, useState } from 'react'
import {
  BusinessWorkspaceDto,
  ClaimAssessment,
  ClaimCategory,
  CLAIM_CATEGORIES,
  ClaimDto,
  EVIDENCE_KINDS,
  EvidenceKind,
  formatValue,
  labelKind,
} from '../../shared/domain.js'
import { api } from '../lib/api.js'
import { darkBtn, ghostBtn, inputCls, labelCls, Mutate, primaryBtn, VERDICT_STYLE } from './ui.js'

export default function ClaimsTab(props: {
  ws: BusinessWorkspaceDto
  assessments: Map<string, ClaimAssessment>
  busy: boolean
  mutate: Mutate
}) {
  const { ws, mutate } = props
  const [statement, setStatement] = useState('')
  const [category, setCategory] = useState<ClaimCategory>('revenue')
  const [value, setValue] = useState('')
  const [unit, setUnit] = useState('NGN')
  const [showForm, setShowForm] = useState(ws.claims.length === 0)

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">Claims &amp; evidence</h2>
        <button onClick={() => setShowForm((v) => !v)} className={darkBtn}>
          {showForm ? 'Close' : '+ Add claim'}
        </button>
      </div>

      {showForm && (
        <form
          className="space-y-3 rounded-3xl bg-white p-5 shadow-sm"
          onSubmit={async (e) => {
            e.preventDefault()
            await mutate('Adding claim…', () =>
              api.addClaim(ws.business.id, {
                category,
                statement: statement.trim(),
                value: value ? Number(value) : undefined,
                unit: value ? unit.trim() || undefined : undefined,
              }),
            )
            setStatement('')
            setValue('')
            setShowForm(false)
          }}
        >
          <div>
            <label className={labelCls} htmlFor="claim-statement">Claim</label>
            <input
              id="claim-statement"
              required
              className={inputCls}
              placeholder="e.g. Monthly revenue of NGN 2,000,000"
              value={statement}
              onChange={(e) => setStatement(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className={labelCls} htmlFor="claim-category">Category</label>
              <select id="claim-category" className={inputCls} value={category} onChange={(e) => setCategory(e.target.value as ClaimCategory)}>
                {CLAIM_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="claim-value">Figure (optional)</label>
              <input id="claim-value" className={inputCls} placeholder="2000000" inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} />
            </div>
            <div>
              <label className={labelCls} htmlFor="claim-unit">Unit</label>
              <input id="claim-unit" className={inputCls} placeholder="NGN" value={unit} onChange={(e) => setUnit(e.target.value)} />
            </div>
          </div>
          <button type="submit" disabled={props.busy} className={`${primaryBtn} w-full sm:w-auto`}>
            Add claim
          </button>
        </form>
      )}

      {ws.claims.length === 0 && !showForm && (
        <p className="rounded-3xl bg-white p-5 text-sm text-slate-600 shadow-sm">
          No claims yet. Add your first claim above.
        </p>
      )}

      {ws.claims.map((claim) => (
        <ClaimCard
          key={claim.id}
          ws={ws}
          claim={claim}
          assessment={props.assessments.get(claim.id)}
          busy={props.busy}
          mutate={mutate}
        />
      ))}
    </div>
  )
}

function ClaimCard(props: {
  ws: BusinessWorkspaceDto
  claim: ClaimDto
  assessment?: ClaimAssessment
  busy: boolean
  mutate: Mutate
}) {
  const { ws, claim, assessment: a, mutate } = props
  const [showEvidenceForm, setShowEvidenceForm] = useState(false)
  const [kind, setKind] = useState<EvidenceKind>('invoice')
  const [title, setTitle] = useState('')
  const [detail, setDetail] = useState('')
  const [evValue, setEvValue] = useState('')
  const [issuedAt, setIssuedAt] = useState(new Date().toISOString().slice(0, 10))
  const [shareable, setShareable] = useState(true)
  const [file, setFile] = useState<File | null>(null)
  const [localError, setLocalError] = useState('')

  async function submitEvidence(e: FormEvent) {
    e.preventDefault()
    setLocalError('')
    try {
      let uploaded: { key: string; provider: 'local' | 's3' | 'supabase' } | undefined
      if (file) {
        if (file.size > 5 * 1024 * 1024) throw new Error('File is larger than 5 MB')
        uploaded = await api.uploadFile(ws.business.id, file)
      }
      await mutate('Attaching evidence…', () =>
        api.addEvidence(ws.business.id, claim.id, {
          kind,
          title: title.trim(),
          detail: detail.trim() || title.trim(),
          value: evValue ? Number(evValue) : undefined,
          issuedAt,
          shareable,
          fileKey: uploaded?.key,
          fileName: file?.name,
          mimeType: file?.type || undefined,
          sizeBytes: file?.size,
          storageProvider: uploaded?.provider,
        }),
      )
      setTitle('')
      setDetail('')
      setEvValue('')
      setFile(null)
      setShowEvidenceForm(false)
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Upload failed')
    }
  }

  return (
    <article className="rounded-3xl bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="min-w-0 flex-1 font-bold leading-snug">{claim.statement}</h3>
        {a ? (
          <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${VERDICT_STYLE[a.verdict]}`}>
            {a.verdict.replace(/_/g, ' ')} · {a.score}/100
          </span>
        ) : (
          <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
            not verified
          </span>
        )}
      </div>
      <p className="mt-1 text-xs uppercase tracking-wide text-slate-400">
        {claim.category}
        {claim.value != null && ` · claims ${formatValue(claim.value, claim.unit)}`}
      </p>

      {a ? (
        <>
          <ul className="mt-3 space-y-1.5 text-sm leading-relaxed text-slate-700">
            {a.reasons.map((r, i) => (
              <li key={i}>✓ {r}</li>
            ))}
            {a.gaps.map((g, i) => (
              <li key={`g${i}`} className="text-amber-700">→ {g}</li>
            ))}
          </ul>
          <details className="mt-3">
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-emerald-700">
              How this score was calculated
            </summary>
            <ul className="mt-1 space-y-2">
              {a.checks.map((c) => (
                <li key={c.check} className="text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="font-medium text-slate-700">{c.label}</span>
                    <span className="text-slate-500">{c.points} / {c.weight} pts</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full bg-emerald-500" style={{ width: `${(c.points / c.weight) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </details>
        </>
      ) : (
        <p className="mt-3 text-sm text-slate-500">
          Attach evidence, then run verification from Home to score this claim.
        </p>
      )}

      {claim.evidence.length > 0 && (
        <ul className="mt-3 space-y-2 border-t border-slate-100 pt-3">
          {claim.evidence.map((ev) => (
            <li key={ev.id} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="min-w-0 flex-1">
                <span className="font-medium">{ev.title}</span>
                <span className="block text-xs text-slate-500 sm:inline">
                  {' '}· {labelKind(ev.kind)} · {ev.issuedAt}
                  {ev.value != null && ` · shows ${formatValue(ev.value, claim.unit)}`}
                  {ev.hasFile && ` · 📎 ${ev.fileName ?? 'file attached'}`}
                </span>
              </span>
              <button
                onClick={() =>
                  mutate('Updating visibility…', () =>
                    api.setEvidenceShareable(ws.business.id, ev.id, !ev.shareable),
                  )
                }
                className={`min-h-11 shrink-0 rounded-full px-4 text-xs font-semibold ${
                  ev.shareable ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
                }`}
                aria-label={`Toggle sharing for ${ev.title}`}
              >
                {ev.shareable ? 'Shared' : 'Private'}
              </button>
              <button
                onClick={() => {
                  if (confirm(`Delete evidence "${ev.title}"?`)) {
                    void mutate('Deleting evidence…', () => api.deleteEvidence(ws.business.id, ev.id))
                  }
                }}
                className="min-h-11 shrink-0 rounded-full px-3 text-xs font-semibold text-rose-600"
                aria-label={`Delete ${ev.title}`}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <button onClick={() => setShowEvidenceForm((v) => !v)} className={ghostBtn}>
          {showEvidenceForm ? 'Close' : '+ Add evidence'}
        </button>
        <button
          onClick={() => {
            if (confirm(`Delete claim "${claim.statement}" and its evidence?`)) {
              void mutate('Deleting claim…', () => api.deleteClaim(ws.business.id, claim.id))
            }
          }}
          className="inline-flex min-h-11 items-center rounded-xl px-4 font-semibold text-rose-600"
        >
          Delete claim
        </button>
      </div>

      {showEvidenceForm && (
        <form onSubmit={submitEvidence} className="mt-3 space-y-3 border-t border-slate-100 pt-4">
          <div>
            <label className={labelCls}>Document type</label>
            <select className={inputCls} value={kind} onChange={(e) => setKind(e.target.value as EvidenceKind)}>
              {EVIDENCE_KINDS.map((k) => (
                <option key={k} value={k}>{labelKind(k)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Title</label>
            <input required className={inputCls} placeholder="e.g. December bank statement" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div>
            <label className={labelCls}>What does it show?</label>
            <input className={inputCls} placeholder="e.g. Total credits from customers in December" value={detail} onChange={(e) => setDetail(e.target.value)} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls}>Figure it shows (optional)</label>
              <input className={inputCls} inputMode="numeric" placeholder="e.g. 1980000" value={evValue} onChange={(e) => setEvValue(e.target.value)} />
            </div>
            <div>
              <label className={labelCls}>Document date</label>
              <input required type="date" className={inputCls} value={issuedAt} onChange={(e) => setIssuedAt(e.target.value)} />
            </div>
          </div>
          <div>
            <label className={labelCls}>Attach file (optional, max 5 MB)</label>
            <input
              type="file"
              className="min-h-11 w-full rounded-xl border border-dashed border-slate-300 px-3 py-2 text-sm"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
            <p className="mt-1 text-xs text-slate-500">
              The file is stored privately; investors only see it if you mark the evidence shared.
            </p>
          </div>
          <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
            <input
              type="checkbox"
              className="h-5 w-5 accent-emerald-600"
              checked={shareable}
              onChange={(e) => setShareable(e.target.checked)}
            />
            Shareable with investors
          </label>
          {localError && <p className="text-sm font-medium text-rose-700">⚠️ {localError}</p>}
          <button type="submit" disabled={props.busy} className={`${primaryBtn} w-full sm:w-auto`}>
            Attach evidence
          </button>
        </form>
      )}
    </article>
  )
}
