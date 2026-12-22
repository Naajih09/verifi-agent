import { Account, Keypair } from '@stellar/stellar-sdk'
import { describe, expect, it } from 'vitest'
import { demoBusiness, demoClaims, demoEvidence } from '../../prisma/demo-data.js'
import {
  assessBusiness,
  buildProofPackContent,
} from '../../server/verification/engine.js'
import { EngineClaim, EngineEvidence } from '../../server/verification/checks.js'
import {
  attestationHash,
  attestationPayload,
  canonicalJson,
  sha256Hex,
  trancheAmountXlm,
} from './attestation.js'
import { buildAttestationTx, buildDisbursementTx, explorerTxUrl } from './stellar.js'

const NOW = new Date('2026-12-22')

function demoPack(reveal: Record<string, boolean> = {}) {
  const claims: EngineClaim[] = demoClaims.map((c) => ({
    id: c.key, category: c.category, statement: c.statement,
    value: c.value ?? null, unit: c.unit ?? null,
  }))
  const evidenceFor = (key: string): EngineEvidence[] =>
    demoEvidence.filter((e) => e.claimKey === key).map((e, i) => ({
      id: `${key}-${i}`, kind: e.kind, title: e.title, detail: e.detail,
      value: e.value ?? null, issuedAt: e.issuedAt, shareable: e.shareable,
    }))
  const assessments = assessBusiness(
    claims, new Map(claims.map((c) => [c.id, evidenceFor(c.id)])), NOW,
  )
  return buildProofPackContent(
    demoBusiness,
    claims.map((c) => ({ ...c, evidence: evidenceFor(c.id) })),
    assessments, reveal, NOW,
  )
}

describe('attestation payload privacy', () => {
  it('contains no evidence titles or sensitive field values', () => {
    const pack = demoPack({ 'CAC registration number': true })
    const json = JSON.stringify(attestationPayload(pack))
    expect(json).not.toContain('GTBank')
    expect(json).not.toContain('RC 1847392')
    expect(json).not.toContain('invoice batch')
    expect(attestationPayload(pack).trustScore).toBe(pack.trustScore)
    expect(attestationPayload(pack).fingerprint).toBe(pack.fingerprint)
  })

  it('canonical JSON is key-order independent', () => {
    expect(canonicalJson({ b: 1, a: { d: 4, c: 3 } })).toBe(canonicalJson({ a: { c: 3, d: 4 }, b: 1 }))
  })

  it('hash is deterministic and changes when the score changes', async () => {
    const pack = demoPack()
    const h1 = await attestationHash(pack)
    const h2 = await attestationHash(demoPack())
    expect(h1).toBe(h2)
    expect(h1).toMatch(/^[0-9a-f]{64}$/)
    const tampered = { ...pack, trustScore: pack.trustScore + 1 }
    expect(await attestationHash(tampered)).not.toBe(h1)
  })

  it('sha256Hex matches the known empty-string digest', async () => {
    expect(await sha256Hex('')).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    )
  })
})

describe('proof-based tranche', () => {
  it('releases nothing below the floor', () => {
    expect(trancheAmountXlm(0)).toBe('0')
    expect(trancheAmountXlm(19)).toBe('0')
  })
  it('scales with the trust score', () => {
    expect(trancheAmountXlm(20)).toBe('20')
    expect(trancheAmountXlm(50)).toBe('50')
    expect(trancheAmountXlm(100)).toBe('100')
    expect(trancheAmountXlm(33)).toBe('33')
  })
})

describe('stellar transaction building', () => {
  it('attestation tx carries memo hash + manageData fingerprint/score', async () => {
    const pack = demoPack()
    const hash = await attestationHash(pack)
    const source = new Account(Keypair.random().publicKey(), '1')
    const tx = buildAttestationTx(source, pack, hash)
    expect(tx.memo.type).toBe('hash')
    expect([...(tx.memo.value as Uint8Array)].map((b) => b.toString(16).padStart(2, '0')).join('')).toBe(hash)
    const ops = tx.operations
    expect(ops).toHaveLength(2)
    expect(ops[0]).toMatchObject({ type: 'manageData', name: 'verifi:proof' })
    expect(ops[1]).toMatchObject({ type: 'manageData', name: 'verifi:score' })
  })

  it('disbursement tx pays native XLM with the attestation memo hash', async () => {
    const pack = demoPack()
    const hash = await attestationHash(pack)
    const source = new Account(Keypair.random().publicKey(), '1')
    const dest = Keypair.random().publicKey()
    const tx = buildDisbursementTx(source, dest, trancheAmountXlm(pack.trustScore), hash)
    expect(tx.memo.type).toBe('hash')
    expect([...(tx.memo.value as Uint8Array)].map((b) => b.toString(16).padStart(2, '0')).join('')).toBe(hash)
    expect(tx.operations[0]).toMatchObject({ type: 'payment', destination: dest })
  })

  it('explorer URL points at testnet', () => {
    expect(explorerTxUrl('abc')).toBe('https://stellar.expert/explorer/testnet/tx/abc')
  })
})
