import { describe, expect, it } from 'vitest'
import { demoBusiness, demoClaims, demoEvidence } from '../../prisma/demo-data.js'
import { EngineClaim, EngineEvidence } from './checks.js'
import {
  assessBusiness,
  assessClaim,
  buildProofPackContent,
  diffRuns,
  fingerprint,
  trustScore,
} from './engine.js'

const NOW = new Date('2026-12-22')

const claims: EngineClaim[] = demoClaims.map((c) => ({
  id: c.key,
  category: c.category,
  statement: c.statement,
  value: c.value ?? null,
  unit: c.unit ?? null,
}))

function evidenceFor(claimKey: string): EngineEvidence[] {
  return demoEvidence
    .filter((e) => e.claimKey === claimKey)
    .map((e, i) => ({
      id: `${claimKey}-ev-${i}`,
      kind: e.kind,
      title: e.title,
      detail: e.detail,
      value: e.value ?? null,
      issuedAt: e.issuedAt,
      shareable: e.shareable,
    }))
}

describe('assessClaim (rules-based engine, pluggable checks)', () => {
  it('scores a claim with matching bank + invoice evidence highly, with check breakdown', () => {
    const claim = claims.find((c) => c.id === 'revenue')!
    const a = assessClaim(claim, evidenceFor('revenue'), NOW)
    expect(a.score).toBeGreaterThanOrEqual(70)
    expect(a.reasons.join(' ')).toMatch(/matching|supports/)
    expect(a.checks.map((c) => c.check)).toEqual([
      'document_presence',
      'recency',
      'relevance',
      'numeric_consistency',
      'corroboration',
    ])
    const totalWeight = a.checks.reduce((s, c) => s + c.weight, 0)
    expect(totalWeight).toBe(100)
    for (const c of a.checks) {
      expect(c.points).toBeLessThanOrEqual(c.weight)
      expect(c.score).toBeGreaterThanOrEqual(0)
      expect(c.score).toBeLessThanOrEqual(1)
    }
  })

  it('scores a claim with no evidence as unsupported with a gap', () => {
    const claim = claims.find((c) => c.id === 'growth')!
    const a = assessClaim(claim, [], NOW)
    expect(a.verdict).toBe('unsupported')
    expect(a.score).toBe(0)
    expect(a.gaps.length).toBeGreaterThan(0)
  })

  it('flags evidence that contradicts the claimed figure', () => {
    const claim = { ...claims[0], value: 20_000_000 }
    const a = assessClaim(claim, evidenceFor('revenue'), NOW)
    expect(a.verdict).toBe('contradicted')
    expect(a.score).toBeLessThan(35)
    expect(a.checks.find((c) => c.check === 'numeric_consistency')?.contradicted).toBe(true)
  })

  it('is deterministic: same input, same score', () => {
    const claim = claims[1]
    const a = assessClaim(claim, evidenceFor('customers'), NOW)
    const b = assessClaim(claim, evidenceFor('customers'), NOW)
    expect(a).toEqual(b)
  })
})

describe('proof pack privacy', () => {
  function pack(reveal: Record<string, boolean> = {}) {
    const byClaim = new Map(claims.map((c) => [c.id, evidenceFor(c.id)]))
    const assessments = assessBusiness(claims, byClaim, NOW)
    return buildProofPackContent(
      demoBusiness,
      claims.map((c) => ({ ...c, evidence: evidenceFor(c.id) })),
      assessments,
      reveal,
      NOW,
    )
  }

  it('hides private evidence titles and unrevealed sensitive fields', () => {
    const p = pack()
    const json = JSON.stringify(p)
    expect(json).not.toContain('GTBank business statement')
    expect(json).not.toContain('RC 1847392')
    expect(p.claims[0].hiddenEvidenceCount).toBe(1)
  })

  it('reveals only the fields the founder chose', () => {
    const p = pack({ 'CAC registration number': true })
    expect(p.revealedFields).toEqual({ 'CAC registration number': 'RC 1847392' })
  })

  it('fingerprint is stable for unchanged content and changes with content', () => {
    expect(pack().fingerprint).toBe(pack().fingerprint)
    expect(fingerprint('a')).not.toBe(fingerprint('b'))
  })
})

describe('memory diff + trust score', () => {
  it('records score changes between runs', () => {
    const empty = new Map(claims.map((c) => [c.id, [] as EngineEvidence[]]))
    const full = new Map(claims.map((c) => [c.id, evidenceFor(c.id)]))
    const before = assessBusiness(claims, empty, NOW)
    const after = assessBusiness(claims, full, NOW)
    const events = diffRuns(before, after, claims)
    expect(events.some((e) => e.kind === 'score_change')).toBe(true)
    expect(events[0].kind).toBe('verification_run')
    expect(trustScore(after)).toBeGreaterThan(trustScore(before))
  })
})
