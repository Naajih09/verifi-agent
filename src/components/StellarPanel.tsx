import { useEffect, useState } from 'react'
import { attestationHash, trancheAmountXlm, TRANCHE_FLOOR, TRANCHE_MAX_XLM } from '../lib/attestation'
import type { AttestationResult, DisbursementResult } from '../lib/stellar'
import { ProofPack } from '../lib/types'

/**
 * Stellar testnet panel: anchor the current proof pack on-chain, then
 * release a proof-based tranche. The Stellar SDK is loaded lazily on first
 * click so the core demo stays light. Only public results (tx hashes,
 * addresses) are persisted — ephemeral secrets never leave memory.
 */

function load<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(`verifi:${key}`)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

export default function StellarPanel({ pack }: { pack: ProofPack }) {
  const [packHash, setPackHash] = useState<string>('')
  const [attestation, setAttestation] = useState<AttestationResult | null>(() => load('stellarAttestation'))
  const [disbursement, setDisbursement] = useState<DisbursementResult | null>(() => load('stellarDisbursement'))
  const [log, setLog] = useState<string[]>([])
  const [busy, setBusy] = useState<'anchor' | 'tranche' | null>(null)
  const [error, setError] = useState<string>('')

  useEffect(() => {
    let live = true
    attestationHash(pack).then((h) => live && setPackHash(h))
    return () => {
      live = false
    }
  }, [pack])

  const anchoredCurrent = attestation && packHash && attestation.packHash === packHash
  const tranche = trancheAmountXlm(pack.trustScore)

  async function anchor() {
    setBusy('anchor')
    setError('')
    setLog([])
    try {
      const stellar = await import('../lib/stellar')
      const result = await stellar.anchorProofPack(pack, (s) => setLog((l) => [...l, s]))
      setAttestation(result)
      localStorage.setItem('verifi:stellarAttestation', JSON.stringify(result))
      setLog((l) => [...l, `Anchored in ledger ${result.ledger}.`])
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  async function release() {
    setBusy('tranche')
    setError('')
    setLog([])
    try {
      const stellar = await import('../lib/stellar')
      const result = await stellar.releaseTranche(pack, (s) => setLog((l) => [...l, s]))
      setDisbursement(result)
      localStorage.setItem('verifi:stellarDisbursement', JSON.stringify(result))
      setLog((l) => [...l, `Tranche released in ledger ${result.ledger}.`])
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <section className="rounded-2xl bg-white p-5 shadow-sm">
        <h2 className="text-lg font-bold">1 · Anchor proof on Stellar</h2>
        <p className="mt-1 text-sm text-slate-500">
          The proof pack is hashed (SHA-256 over a privacy-minimal payload — no evidence titles, no
          sensitive fields) and anchored on <strong>Stellar testnet</strong> as a memo hash, with the
          pack fingerprint and trust score written as account data. Anyone holding the pack can
          recompute the hash and verify it against the chain; the chain reveals nothing private.
        </p>
        <div className="mt-3 rounded-xl bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-600 break-all">
          pack fingerprint: {pack.fingerprint}
          <br />
          attestation hash: {packHash || 'computing…'}
          <br />
          trust score: {pack.trustScore}/100
        </div>
        <button
          onClick={anchor}
          disabled={busy !== null}
          className="mt-4 w-full rounded-xl bg-[#0b1220] px-4 py-2.5 font-semibold text-white disabled:opacity-50"
        >
          {busy === 'anchor' ? 'Anchoring…' : anchoredCurrent ? 'Re-anchor current pack' : '⚓ Anchor on Stellar testnet'}
        </button>
        {attestation && (
          <div className={`mt-4 rounded-xl p-3 text-sm ${anchoredCurrent ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900'}`}>
            <p className="font-semibold">
              {anchoredCurrent ? '✓ Current pack anchored' : '⚠️ Anchored pack differs from current pack (evidence/score changed)'}
            </p>
            <p className="mt-1 break-all font-mono text-[11px]">tx: {attestation.txHash}</p>
            <p className="mt-1 break-all font-mono text-[11px]">attestor: {attestation.attestor}</p>
            <p className="mt-1 text-xs">
              Ledger {attestation.ledger} · {attestation.at.slice(0, 10)} ·{' '}
              <a className="font-semibold underline" href={attestation.explorerUrl} target="_blank" rel="noreferrer">
                View on Stellar Expert ↗
              </a>
            </p>
          </div>
        )}
      </section>

      <section className="rounded-2xl bg-white p-5 shadow-sm">
        <h2 className="text-lg font-bold">2 · Release proof-based tranche</h2>
        <p className="mt-1 text-sm text-slate-500">
          An investor commits up to {TRANCHE_MAX_XLM} XLM (testnet). The agent releases a share
          proportional to the verified trust score — below {TRANCHE_FLOOR}/100 nothing moves. The
          payment memo carries the attestation hash, permanently binding the money to the exact proof
          that justified it.
        </p>
        <div className="mt-3 rounded-xl bg-slate-50 p-3 text-sm">
          Trust score <strong>{pack.trustScore}/100</strong> → releasable now:{' '}
          <strong className="text-emerald-700">{tranche} testnet XLM</strong>
          {tranche === '0' && <span className="text-rose-600"> (below floor — add evidence first)</span>}
        </div>
        <button
          onClick={release}
          disabled={busy !== null || tranche === '0'}
          className="mt-4 w-full rounded-xl bg-emerald-600 px-4 py-2.5 font-semibold text-white disabled:opacity-50"
        >
          {busy === 'tranche' ? 'Releasing…' : `Release ${tranche} XLM tranche to SME`}
        </button>
        {disbursement && (
          <div className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
            <p className="font-semibold">✓ {disbursement.amountXlm} testnet XLM released investor → SME</p>
            <p className="mt-1 break-all font-mono text-[11px]">tx: {disbursement.txHash}</p>
            <p className="mt-1 break-all font-mono text-[11px]">SME account: {disbursement.sme}</p>
            <p className="mt-1 text-xs">
              Ledger {disbursement.ledger} · {disbursement.at.slice(0, 10)} ·{' '}
              <a className="font-semibold underline" href={disbursement.explorerUrl} target="_blank" rel="noreferrer">
                View on Stellar Expert ↗
              </a>
            </p>
          </div>
        )}
        <p className="mt-4 text-xs text-slate-400">
          Demo accounts are ephemeral testnet keypairs generated in your browser and funded by
          Friendbot — no real funds, no seed phrases stored or sent anywhere. Production would sign
          with founder/investor wallets and settle in USDC (same payment operation, issued asset +
          trustline).
        </p>
      </section>

      {(log.length > 0 || error) && (
        <section className="rounded-2xl bg-white p-5 shadow-sm md:col-span-2">
          {log.length > 0 && (
            <ul className="space-y-1 font-mono text-xs text-slate-700">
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
