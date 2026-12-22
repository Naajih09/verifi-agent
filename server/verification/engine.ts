import {
  BusinessDto,
  ClaimAssessment,
  ProofPackContent,
  Verdict,
} from '../../shared/domain.js'
import {
  DEFAULT_CHECKS,
  EngineClaim,
  EngineEvidence,
  EvidenceCheck,
} from './checks.js'

/**
 * Verifi verification engine (server-side service).
 *
 * Rules-based and deterministic: the same claims + evidence always produce
 * the same scores, and every score decomposes into per-check points with
 * plain-language reasons. That auditability is the product — an investor can
 * see exactly why a verdict was given. Future LLM/OCR/bank-API checks plug
 * into the same EvidenceCheck interface (see checks.ts); they must return
 * score + reasons in the same shape so verdicts stay explainable.
 */

export const ENGINE_VERSION = 'rules-v2'

export function verdictFor(score: number): Verdict {
  if (score >= 80) return 'verified'
  if (score >= 55) return 'partially_supported'
  if (score >= 30) return 'weak'
  return 'unsupported'
}

export function assessClaim(
  claim: EngineClaim,
  evidence: EngineEvidence[],
  now = new Date(),
  checks: EvidenceCheck[] = DEFAULT_CHECKS,
): ClaimAssessment {
  const results = checks.map((check) => {
    const r = check.run(claim, evidence, now)
    return {
      check: check.id,
      label: check.label,
      score: r.score,
      weight: check.weight,
      points: Math.round(r.score * check.weight * 10) / 10,
      reasons: r.reasons,
      gaps: r.gaps,
      ...(r.contradicted ? { contradicted: true } : {}),
    }
  })

  const contradicted = results.some((r) => r.contradicted)
  let score = Math.round(results.reduce((s, r) => s + r.points, 0))
  score = Math.max(0, Math.min(100, score))
  if (evidence.length === 0) score = 0
  if (contradicted) score = Math.min(score, 34)

  return {
    claimId: claim.id,
    score,
    verdict: contradicted && score < 35 ? 'contradicted' : verdictFor(score),
    reasons: results.flatMap((r) => r.reasons),
    gaps: results.flatMap((r) => r.gaps),
    evidenceUsed: evidence.map((e) => e.id),
    checks: results,
  }
}

export function assessBusiness(
  claims: EngineClaim[],
  evidenceByClaim: Map<string, EngineEvidence[]>,
  now = new Date(),
): ClaimAssessment[] {
  return claims.map((c) => assessClaim(c, evidenceByClaim.get(c.id) ?? [], now))
}

export function trustScore(assessments: ClaimAssessment[]): number {
  if (assessments.length === 0) return 0
  // Weakest-link aware: average blended with the minimum, so one unsupported
  // headline claim drags the whole pack down — exactly how investors read it.
  const avg = assessments.reduce((s, a) => s + a.score, 0) / assessments.length
  const min = Math.min(...assessments.map((a) => a.score))
  return Math.round(avg * 0.7 + min * 0.3)
}

/** Next best actions, ranked by weakest claim first. */
export function nextActions(
  claims: EngineClaim[],
  assessments: ClaimAssessment[],
): string[] {
  const byId = new Map(assessments.map((a) => [a.claimId, a]))
  return [...claims]
    .sort((a, b) => (byId.get(a.id)?.score ?? 0) - (byId.get(b.id)?.score ?? 0))
    .flatMap((c) => {
      const a = byId.get(c.id)
      if (!a) return [`${c.statement} — run verification to score this claim.`]
      if (a.score >= 80) return []
      return a.gaps.slice(0, 1).map((g) => `${c.statement} — ${g}`)
    })
    .slice(0, 4)
}

/** FNV-1a fingerprint — deterministic, dependency-free. The SHA-256 Stellar attestation hash is the cryptographic anchor. */
export function fingerprint(input: string): string {
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0
    h2 = Math.imul(h2 + c, 0x85ebca6b) >>> 0
  }
  return `vrf_${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`
}

export interface PackClaimInput extends EngineClaim {
  evidence: EngineEvidence[]
}

/**
 * Build the investor proof pack content from a business, its claims/evidence
 * and a verification run's assessments. Private evidence counts toward the
 * score but is never listed; sensitive fields appear only if revealed.
 */
export function buildProofPackContent(
  business: Pick<
    BusinessDto,
    'name' | 'sector' | 'city' | 'country' | 'foundedYear' | 'pitch' | 'sensitiveFields'
  >,
  claims: PackClaimInput[],
  assessments: ClaimAssessment[],
  reveal: Record<string, boolean>,
  now = new Date(),
): ProofPackContent {
  const byId = new Map(assessments.map((a) => [a.claimId, a]))
  const packClaims = claims.map((c) => {
    const a = byId.get(c.id)
    return {
      statement: c.statement,
      category: c.category,
      verdict: a?.verdict ?? ('unsupported' as Verdict),
      score: a?.score ?? 0,
      evidenceTitles: c.evidence.filter((e) => e.shareable).map((e) => e.title),
      hiddenEvidenceCount: c.evidence.filter((e) => !e.shareable).length,
    }
  })
  const revealedFields: Record<string, string> = {}
  for (const [k, v] of Object.entries(business.sensitiveFields)) {
    if (reveal[k]) revealedFields[k] = v
  }
  const core = {
    business: {
      name: business.name,
      sector: business.sector,
      city: business.city,
      country: business.country,
      foundedYear: business.foundedYear,
      pitch: business.pitch,
    },
    trustScore: trustScore(assessments),
    claims: packClaims,
    revealedFields,
  }
  // Fingerprint covers pack content only (not generatedAt), so regenerating
  // an unchanged pack yields the same fingerprint — required for the Stellar
  // attestation hash to stay stable and verifiable.
  return { ...core, generatedAt: now.toISOString(), fingerprint: fingerprint(JSON.stringify(core)) }
}

/** Narrate score changes between two verification runs (memory timeline). */
export function diffRuns(
  previous: ClaimAssessment[] | null,
  current: ClaimAssessment[],
  claims: EngineClaim[],
): Array<{ kind: 'verification_run' | 'score_change'; summary: string }> {
  const events: Array<{ kind: 'verification_run' | 'score_change'; summary: string }> = [
    {
      kind: 'verification_run',
      summary: `Verification run complete. Trust score ${trustScore(current)}/100 across ${current.length} claim(s).`,
    },
  ]
  if (!previous) return events
  const prevById = new Map(previous.map((a) => [a.claimId, a]))
  for (const cur of current) {
    const prev = prevById.get(cur.claimId)
    const claim = claims.find((c) => c.id === cur.claimId)
    if (!prev || !claim || cur.score === prev.score) continue
    events.push({
      kind: 'score_change',
      summary: `"${claim.statement}" moved ${prev.score} → ${cur.score} (${prev.verdict.replace(/_/g, ' ')} → ${cur.verdict.replace(/_/g, ' ')}).`,
    })
  }
  return events
}
