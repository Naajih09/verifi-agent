import { useEffect, useState } from 'react'
import { ProofPackDto } from '../../shared/domain.js'
import {
  attestationHash,
  trancheAmountXlm,
  TRANCHE_FLOOR,
  TRANCHE_MAX_XLM,
} from '../lib/attestation.js'
import { darkBtn, primaryBtn } from './ui.js'

/**
 * Stellar testnet panel, bound to a persisted proof pack.
 *
 * Anchor: SHA-256 attestation hash of the pack is written to Stellar testnet
 * (memo hash + manageData). Tranche: testnet XLM released in proportion to
 * the trust score, memo-bound to the same hash. Results are recorded back
 * through the API onto the proof_packs row (no localStorage). Ephemeral
 * Friendbot-funded keypairs only — secrets never leave browser memory.
 * Production: founder/investor wallets (Freighter) + USDC.
 */

type StellarRecord =
  | { kind: 'anchor'; attestationHash: string; txHash: string; ledger: number }
  | { kind: 'tranche'; txHash: string; amountXlm: string; ledger: number }

export default function StellarPanel(props: {
  pack: ProofPackDto | null
  stale: boolean
  onGoPack: () => void
  onRecord: (record: StellarRecord) => Promise<void>
}) {
  const { pack } = props
  const [packHash, setPackHash] = useState('')
  const [log, setLog] = useState<string[]>([])
  const [busy, setBusy] = useState<'anchor' | 'tranche' | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    if (pack) attestationHash(pack.content).then((h) => live && setPackHash(h))
    return () => {
      live = false
    }
  }, [pack])

  if (!pack) {
    return (
      <section className="min-w-0 rounded-3xl bg-white p-5 shadow-sm">
        <h2 className="text-lg font-bold">Stellar attestation</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Generate an investor proof pack first — its fingerprint is what gets anchored on Stellar
          testnet, and its trust score decides the proof-based tranche.
        </p>
        <button onClick={props.onGoPack} className={`${primaryBtn} mt-4 w-full sm:w-auto`}>
          Go to proof pack
        </button>
      </section>
    )
  }

  const anchored = Boolean(pack.stellarTxHash)
  const tranche = trancheAmountXlm(pack.trustScore)
  const explorer = (tx: string) => `https://stellar.expert/explorer/testnet/tx/${tx}`

  async function anchor() {
    if (!pack) return
    setBusy('anchor')
    setError('')
    setLog([])
    try {
      const stellar = await import('../lib/stellar.js')
      const result = await stellar.anchorProofPack(pack.content, (s) => setLog((l) => [...l, s]))
      await props.onRecord({
        kind: 'anchor',
        attestationHash: result.packHash,
        txHash: result.txHash,
        ledger: result.ledger,
      })
      setLog((l) => [...l, `Anchored in ledger ${result.ledger} and saved to your proof pack.`])
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  async function release() {
    if (!pack) return
    setBusy('tranche')
    setError('')
    setLog([])
    try {
      const stellar = await import('../lib/stellar.js')
      const result = await stellar.releaseTranche(pack.content, (s) => setLog((l) => [...l, s]))
      await props.onRecord({
        kind: 'tranche',
        txHash: result.txHash,
        amountXlm: result.amountXlm,
        ledger: result.ledger,
      })
      setLog((l) => [...l, `Tranche released in ledger ${result.ledger} and saved.`])
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <section className="min-w-0 rounded-3xl bg-white p-5 shadow-sm">
        <h2 className="text-lg font-bold">1 · Anchor proof on Stellar</h2>
        <p className="mt-1 text-sm leading-relaxed text-slate-500">
          The proof pack is hashed (SHA-256 over a privacy-minimal payload — no evidence titles,
          no sensitive fields) and anchored on <strong>Stellar testnet</strong> as a memo hash,
          with the pack fingerprint and trust score written as account data. Anyone holding the
          pack can recompute the hash and verify it against the chain; the chain reveals nothing
          private.
        </p>
        {props.stale && (
          <p className="mt-3 rounded-2xl bg-amber-50 p-3 text-sm font-medium text-amber-900">
            Claims or evidence changed after this pack was generated. Generate a fresh pack before
            anchoring so the anchor matches your current proof.
          </p>
        )}
        <div className="mt-3 break-all rounded-2xl bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-600">
          pack fingerprint: {pack.fingerprint}
          <br />
          attestation hash: {packHash || 'computing…'}
          <br />
          trust score: {pack.trustScore}/100
        </div>
        <button onClick={anchor} disabled={busy !== null} className={`${darkBtn} mt-4 w-full`}>
          {busy === 'anchor' ? 'Anchoring…' : anchored ? 'Re-anchor this pack' : '⚓ Anchor on Stellar testnet'}
        </button>
        {pack.stellarTxHash && (
          <div className="mt-4 rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-900">
            <p className="font-semibold">✓ Anchored on Stellar testnet</p>
            <p className="mt-1 break-all font-mono text-[11px]">tx: {pack.stellarTxHash}</p>
            <p className="mt-1 text-xs">
              Ledger {pack.stellarLedger} · {pack.anchoredAt?.slice(0, 10)} ·{' '}
              <a className="font-semibold underline" href={explorer(pack.stellarTxHash)} target="_blank" rel="noreferrer">
                View on Stellar Expert ↗
              </a>
            </p>
          </div>
        )}
      </section>

      <section className="min-w-0 rounded-3xl bg-white p-5 shadow-sm">
        <h2 className="text-lg font-bold">2 · Release proof-based tranche</h2>
        <p className="mt-1 text-sm leading-relaxed text-slate-500">
          An investor commits up to {TRANCHE_MAX_XLM} XLM (testnet). Verifi releases a share
          proportional to the verified trust score — below {TRANCHE_FLOOR}/100 nothing moves. The
          payment memo carries the attestation hash, permanently binding the money to the exact
          proof that justified it.
        </p>
        <div className="mt-3 rounded-2xl bg-slate-50 p-3 text-sm">
          Trust score <strong>{pack.trustScore}/100</strong> → releasable now:{' '}
          <strong className="text-emerald-700">{tranche} testnet XLM</strong>
          {tranche === '0' && (
            <span className="text-rose-600"> (below floor — add evidence first)</span>
          )}
        </div>
        <button
          onClick={release}
          disabled={busy !== null || tranche === '0'}
          className={`${primaryBtn} mt-4 w-full`}
        >
          {busy === 'tranche' ? 'Releasing…' : `Release ${tranche} XLM tranche to SME`}
        </button>
        {pack.trancheTxHash && (
          <div className="mt-4 rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-900">
            <p className="font-semibold">
              ✓ {pack.trancheAmountXlm} testnet XLM released investor → SME
            </p>
            <p className="mt-1 break-all font-mono text-[11px]">tx: {pack.trancheTxHash}</p>
            <p className="mt-1 text-xs">
              Ledger {pack.trancheLedger} · {pack.trancheAt?.slice(0, 10)} ·{' '}
              <a className="font-semibold underline" href={explorer(pack.trancheTxHash)} target="_blank" rel="noreferrer">
                View on Stellar Expert ↗
              </a>
            </p>
          </div>
        )}
        <p className="mt-4 text-xs leading-relaxed text-slate-400">
          Demo accounts are ephemeral testnet keypairs generated in your browser and funded by
          Friendbot — no real funds, no seed phrases stored or sent anywhere. Production would sign
          with founder/investor wallets and settle in USDC (same payment operation, issued asset +
          trustline).
        </p>
      </section>

      {(log.length > 0 || error) && (
        <section className="min-w-0 rounded-3xl bg-white p-5 shadow-sm lg:col-span-2">
          {log.length > 0 && (
            <ul className="space-y-1 break-words font-mono text-xs text-slate-700">
              {log.map((l, i) => (
                <li key={i}>› {l}</li>
              ))}
            </ul>
          )}
          {error && <p className="mt-2 text-sm font-medium text-rose-700">⚠️ {error}</p>}
        </section>
      )}
    </div>
  )
}
