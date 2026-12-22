import { useState } from 'react'
import { BusinessWorkspaceDto } from '../../shared/domain.js'
import { api } from '../lib/api.js'
import { ghostBtn, Mutate, primaryBtn, VERDICT_STYLE } from './ui.js'

export default function PackTab(props: {
  ws: BusinessWorkspaceDto
  reveal: Record<string, boolean>
  setReveal: (fn: (r: Record<string, boolean>) => Record<string, boolean>) => void
  busy: boolean
  mutate: Mutate
  onGoStellar: () => void
}) {
  const { ws, reveal, setReveal, mutate } = props
  const [copied, setCopied] = useState(false)
  const latest = ws.proofPacks[0]
  const allEvidence = ws.claims.flatMap((c) => c.evidence)

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
      <section className="min-w-0 rounded-3xl bg-white p-5 shadow-sm lg:col-span-2">
        <h2 className="text-lg font-bold">Privacy controls</h2>
        <p className="mt-1 text-sm leading-relaxed text-slate-500">
          You decide what investors see. Private evidence still counts toward the score —
          investors see the verdict, not the raw document. Private fields stay hidden unless you
          reveal them in the pack you generate.
        </p>

        <h3 className="mt-5 text-sm font-bold uppercase tracking-wide text-slate-400">Private fields</h3>
        {Object.keys(ws.business.sensitiveFields).length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">
            None recorded. Add them in Home → Edit business profile.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {Object.entries(ws.business.sensitiveFields).map(([k, v]) => (
              <li key={k} className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-3 py-2 text-sm">
                <span className="min-w-0">
                  <span className="font-medium">{k}</span>
                  <span className="block truncate text-xs text-slate-500">
                    {reveal[k] ? v : '•••• hidden'}
                  </span>
                </span>
                <button
                  onClick={() => setReveal((r) => ({ ...r, [k]: !r[k] }))}
                  className={`min-h-11 shrink-0 rounded-full px-4 text-xs font-semibold ${
                    reveal[k] ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {reveal[k] ? 'Reveal' : 'Private'}
                </button>
              </li>
            ))}
          </ul>
        )}

        <h3 className="mt-5 text-sm font-bold uppercase tracking-wide text-slate-400">Evidence visibility</h3>
        {allEvidence.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No evidence yet — add some in Claims.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {allEvidence.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-3 py-2 text-sm">
                <span className="min-w-0 truncate font-medium">{e.title}</span>
                <button
                  onClick={() =>
                    mutate('Updating visibility…', () =>
                      api.setEvidenceShareable(ws.business.id, e.id, !e.shareable),
                    )
                  }
                  className={`min-h-11 shrink-0 rounded-full px-4 text-xs font-semibold ${
                    e.shareable ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {e.shareable ? 'Shared' : 'Private'}
                </button>
              </li>
            ))}
          </ul>
        )}

        <button
          disabled={props.busy || ws.claims.length === 0}
          onClick={() =>
            mutate('Generating proof pack…', async () => {
              const { workspace } = await api.generateProofPack(ws.business.id, reveal)
              return workspace
            })
          }
          className={`${primaryBtn} mt-5 w-full`}
        >
          Generate investor proof pack
        </button>
        {ws.claims.length === 0 && (
          <p className="mt-2 text-xs text-slate-500">Add at least one claim first.</p>
        )}
      </section>

      <section className="min-w-0 rounded-3xl bg-[#0b1220] p-5 text-white shadow-sm lg:col-span-3">
        {!latest ? (
          <div>
            <h2 className="text-lg font-bold">Investor proof pack</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              No pack generated yet. Set your privacy choices, then generate one — it is saved to
              your account with a fingerprint, ready to share or anchor on Stellar.
            </p>
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-lg font-bold">Investor proof pack</h2>
                <p className="truncate text-sm text-slate-400">
                  {latest.content.business.name} · {latest.content.business.city},{' '}
                  {latest.content.business.country}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <div className="text-3xl font-extrabold text-emerald-400">{latest.trustScore}</div>
                <div className="text-[11px] uppercase tracking-wider text-slate-400">Trust score</div>
              </div>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">{latest.content.business.pitch}</p>
            <ul className="mt-4 space-y-3">
              {latest.content.claims.map((c, i) => (
                <li key={i} className="rounded-2xl bg-white/5 p-3">
                  <div className="flex items-start justify-between gap-3 text-sm">
                    <span className="font-medium leading-snug">{c.statement}</span>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${VERDICT_STYLE[c.verdict]}`}>
                      {c.verdict.replace(/_/g, ' ')} · {c.score}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">
                    {c.evidenceTitles.length > 0
                      ? `Proof: ${c.evidenceTitles.join('; ')}`
                      : 'No shareable proof attached'}
                    {c.hiddenEvidenceCount > 0 &&
                      ` · +${c.hiddenEvidenceCount} private item(s) checked by Verifi, not disclosed`}
                  </p>
                </li>
              ))}
            </ul>
            {Object.keys(latest.content.revealedFields).length > 0 && (
              <div className="mt-4 rounded-2xl bg-white/5 p-3 text-sm">
                <div className="text-xs font-bold uppercase tracking-wide text-slate-400">
                  Revealed by founder
                </div>
                {Object.entries(latest.content.revealedFields).map(([k, v]) => (
                  <p key={k} className="mt-1 break-words">
                    <span className="text-slate-400">{k}:</span> {v}
                  </p>
                ))}
              </div>
            )}
            <div className="mt-4 space-y-3">
              <code className="block break-all rounded-xl bg-white/10 px-3 py-2 font-mono text-xs text-emerald-300">
                {latest.fingerprint}
              </code>
              <p className="text-xs text-slate-400">
                Fingerprint — any change to this pack changes it. Generated{' '}
                {latest.createdAt.slice(0, 10)}.
                {latest.stellarTxHash
                  ? ` Anchored on Stellar testnet (ledger ${latest.stellarLedger}).`
                  : ' Not anchored on Stellar yet.'}
              </p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  onClick={() => {
                    void navigator.clipboard?.writeText(JSON.stringify(latest.content, null, 2))
                    setCopied(true)
                    setTimeout(() => setCopied(false), 2000)
                  }}
                  className={`${primaryBtn} flex-1`}
                >
                  {copied ? 'Copied ✓' : 'Copy pack JSON'}
                </button>
                <button
                  onClick={props.onGoStellar}
                  className={`${ghostBtn} flex-1 border-white/30 bg-transparent text-white hover:bg-white/10`}
                >
                  Anchor on Stellar →
                </button>
              </div>
            </div>
          </>
        )}

        {ws.proofPacks.length > 1 && (
          <div className="mt-6 border-t border-white/10 pt-4">
            <h3 className="text-sm font-bold uppercase tracking-wide text-slate-400">Previous packs</h3>
            <ul className="mt-2 space-y-2 text-sm text-slate-300">
              {ws.proofPacks.slice(1).map((p) => (
                <li key={p.id} className="flex flex-wrap justify-between gap-2">
                  <span>
                    {p.createdAt.slice(0, 10)} · score {p.trustScore}
                    {p.stellarTxHash ? ' · anchored ⚓' : ''}
                  </span>
                  <code className="font-mono text-xs text-slate-400">{p.fingerprint}</code>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  )
}
