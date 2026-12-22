import { describe, expect, it } from 'vitest'
import { assessClaim, buildProofPack, diffMemory, fingerprint, trustScore } from './agent'
import { seedClaims, seedEvidence, seedProfile } from './seed'

const NOW = new Date('2026-12-22')

describe('assessClaim', () => {
  it('scores a claim with matching bank + invoice evidence as verified/partial', () => {
    const claim = seedClaims.find((c) => c.id === 'c-revenue')!
    const a = assessClaim(claim, seedEvidence, NOW)
    expect(a.score).toBeGreaterThanOrEqual(55)
    expect(a.reasons.join(' ')).toMatch(/matching|supports/)
  })

  it('scores a claim with no evidence as unsupported with a gap', () => {
    const claim = seedClaims.find((c) => c.id === 'c-growth')!
    const a = assessClaim(claim, seedEvidence, NOW)
    expect(a.verdict).toBe('unsupported')
    expect(a.score).toBe(0)
    expect(a.gaps.length).toBeGreaterThan(0)
  })

  it('flags evidence that contradicts the claimed figure', () => {
    const claim = { ...seedClaims[0], value: 20_000_000 }
    const a = assessClaim(claim, seedEvidence, NOW)
    expect(a.verdict).toBe('contradicted')
    expect(a.score).toBeLessThan(35)
  })
})

describe('proof pack privacy', () => {
  it('hides private evidence titles and unrevealed sensitive fields', () => {
    const assessments = seedClaims.map((c) => assessClaim(c, seedEvidence, NOW))
    const pack = buildProofPack(seedProfile, seedClaims, seedEvidence, assessments, {}, NOW)
    const json = JSON.stringify(pack)
    expect(json).not.toContain('GTBank business statement')
    expect(json).not.toContain('RC 1847392')
    expect(pack.claims[0].hiddenEvidenceCount).toBe(1)
  })

  it('reveals only the fields the founder chose', () => {
    const assessments = seedClaims.map((c) => assessClaim(c, seedEvidence, NOW))
    const pack = buildProofPack(
      seedProfile,
      seedClaims,
      seedEvidence,
      assessments,
      { 'CAC registration number': true },
      NOW,
    )
    expect(pack.revealedFields).toEqual({ 'CAC registration number': 'RC 1847392' })
  })

  it('fingerprint changes when pack content changes', () => {
    expect(fingerprint('a')).not.toBe(fingerprint('b'))
    expect(fingerprint('a')).toBe(fingerprint('a'))
  })
})

describe('memory + trust score', () => {
  it('records score changes between runs', () => {
    const before = seedClaims.map((c) => assessClaim(c, [], NOW))
    const after = seedClaims.map((c) => assessClaim(c, seedEvidence, NOW))
    const events = diffMemory(before, after, seedClaims, NOW)
    expect(events.some((e) => e.kind === 'score_change')).toBe(true)
    expect(trustScore(after)).toBeGreaterThan(trustScore(before))
  })
})
