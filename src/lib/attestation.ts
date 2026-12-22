import { ProofPackContent } from '../../shared/domain.js'

/**
 * Proof-pack attestation payload + hashing (pure logic, no network).
 *
 * The attestation is what gets anchored on Stellar: a SHA-256 hash of a
 * canonical, privacy-minimal summary of the proof pack. It deliberately
 * contains NO evidence titles, NO revealed sensitive fields and NO private
 * data — only the business name, trust score, per-claim verdicts/scores and
 * the pack fingerprint. Anyone holding the pack can recompute the hash and
 * check it against the on-chain memo; nobody can reconstruct private data
 * from the hash.
 */

export interface AttestationPayload {
  app: 'verifi'
  version: 1
  business: string
  country: string
  trustScore: number
  fingerprint: string
  claims: Array<{ statement: string; verdict: string; score: number }>
}

export function attestationPayload(pack: ProofPackContent): AttestationPayload {
  return {
    app: 'verifi',
    version: 1,
    business: pack.business.name,
    country: pack.business.country,
    trustScore: pack.trustScore,
    fingerprint: pack.fingerprint,
    claims: pack.claims.map((c) => ({
      statement: c.statement,
      verdict: c.verdict,
      score: c.score,
    })),
  }
}

/** Stable JSON: object keys sorted at every depth, so hashing is order-independent. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`
}

/** SHA-256 hex via WebCrypto (browser + Node >= 19). */
export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input)
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export async function attestationHash(pack: ProofPackContent): Promise<string> {
  return sha256Hex(canonicalJson(attestationPayload(pack)))
}

export function hexToBytes(hex: string): Uint8Array {
  if (!/^[0-9a-fA-F]*$/.test(hex) || hex.length % 2 !== 0) throw new Error(`Invalid hex: ${hex}`)
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return out
}

/**
 * Proof-based tranche: an investor commits a maximum amount and the agent
 * releases a share proportional to the verified trust score. Below the
 * floor nothing moves — promises don't unlock funds, proof does.
 */
export const TRANCHE_FLOOR = 20
export const TRANCHE_MAX_XLM = 100

export function trancheAmountXlm(trustScore: number, maxXlm = TRANCHE_MAX_XLM): string {
  if (trustScore < TRANCHE_FLOOR) return '0'
  const amount = (maxXlm * Math.min(100, trustScore)) / 100
  // Stellar amounts carry at most 7 decimal places.
  return amount.toFixed(7).replace(/\.?0+$/, '')
}
