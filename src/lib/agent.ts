import {
  Claim,
  ClaimAssessment,
  Evidence,
  EVIDENCE_STRENGTH,
  MemoryEvent,
  ProofPack,
  BusinessProfile,
  Verdict,
} from './types'

/**
 * Verifi agent engine (local, deterministic).
 *
 * This is the demoable core: it runs entirely in the browser with no API
 * keys, so judges can try it instantly. The seams for production are:
 *  - `assessClaim`  -> swap/augment with an LLM judge that reads evidence
 *                      documents (OCR + reasoning) instead of structured fields.
 *  - memory events  -> persist to a context/memory store (e.g. YugabyteDB +
 *                      vector search) so the agent recalls prior context.
 *  - proof pack     -> anchor `fingerprint` on-chain (e.g. BNB Chain) and/or
 *                      prove score thresholds with ZK without revealing inputs.
 */

const DAY = 24 * 60 * 60 * 1000

function ageDays(iso: string, now: Date): number {
  return Math.max(0, (now.getTime() - new Date(iso).getTime()) / DAY)
}

/** Evidence decays: a bank statement from last week beats one from last year. */
function recencyFactor(iso: string, now: Date): number {
  const d = ageDays(iso, now)
  if (d <= 45) return 1
  if (d <= 120) return 0.85
  if (d <= 365) return 0.65
  return 0.4
}

const STOP = new Set(['the', 'and', 'for', 'with', 'our', 'per', 'from', 'that', 'this', 'over', 'more', 'than', 'have', 'has', 'are', 'was', 'were', 'monthly', 'every'])

function keywords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 3 && !STOP.has(w)),
  )
}

function overlap(a: Set<string>, b: Set<string>): number {
  if (a.size === 0) return 0
  let hit = 0
  for (const w of a) if (b.has(w)) hit++
  return hit / a.size
}

export function verdictFor(score: number): Verdict {
  if (score >= 80) return 'verified'
  if (score >= 55) return 'partially_supported'
  if (score >= 30) return 'weak'
  return 'unsupported'
}

export function assessClaim(claim: Claim, evidence: Evidence[], now = new Date()): ClaimAssessment {
  const mine = evidence.filter((e) => e.claimId === claim.id)
  const reasons: string[] = []
  const gaps: string[] = []

  if (mine.length === 0) {
    return {
      claimId: claim.id,
      score: 0,
      verdict: 'unsupported',
      reasons: ['No evidence attached yet — this is currently just a promise.'],
      gaps: ['Attach at least one independent document (bank statement, invoice, registration).'],
      evidenceUsed: [],
    }
  }

  const claimWords = keywords(claim.statement)
  let best = 0
  let contradicted = false

  for (const ev of mine) {
    const strength = EVIDENCE_STRENGTH[ev.kind]
    const recency = recencyFactor(ev.issuedAt, now)
    const relevance = Math.max(0.35, overlap(claimWords, keywords(`${ev.title} ${ev.detail}`)))

    let valueFactor = 1
    if (claim.value != null && ev.value != null && claim.value > 0) {
      const ratio = ev.value / claim.value
      if (ratio >= 0.9) {
        valueFactor = 1
        reasons.push(`"${ev.title}" shows ${formatValue(ev.value, claim.unit)}, matching the claimed ${formatValue(claim.value, claim.unit)}.`)
      } else if (ratio >= 0.6) {
        valueFactor = 0.7
        reasons.push(`"${ev.title}" supports part of the claim (${formatValue(ev.value, claim.unit)} of ${formatValue(claim.value, claim.unit)} claimed).`)
      } else if (ratio < 0.35) {
        valueFactor = 0.25
        contradicted = true
        reasons.push(`⚠️ "${ev.title}" shows only ${formatValue(ev.value, claim.unit)} against ${formatValue(claim.value, claim.unit)} claimed — this contradicts the claim as stated.`)
      } else {
        valueFactor = 0.5
        reasons.push(`"${ev.title}" shows ${formatValue(ev.value, claim.unit)}, below the claimed ${formatValue(claim.value, claim.unit)}.`)
      }
    } else {
      reasons.push(`"${ev.title}" (${labelKind(ev.kind)}) is attached as supporting evidence.`)
    }

    const contribution = strength * recency * relevance * valueFactor
    best = Math.max(best, contribution)
  }

  // Corroboration: independent evidence types agreeing raises confidence.
  const kinds = new Set(mine.map((e) => e.kind))
  const corroboration = Math.min(0.18, (kinds.size - 1) * 0.06)
  if (kinds.size > 1) reasons.push(`${kinds.size} independent evidence types corroborate this claim.`)

  let score = Math.round(Math.min(1, best + corroboration) * 100)
  if (contradicted) score = Math.min(score, 34)

  const newest = Math.min(...mine.map((e) => ageDays(e.issuedAt, now)))
  if (newest > 120) gaps.push('Newest evidence is over 4 months old — add a recent document.')
  if (!mine.some((e) => EVIDENCE_STRENGTH[e.kind] >= 0.8))
    gaps.push('No high-strength evidence yet (bank statement, registration, contract or platform export).')
  if (claim.value != null && !mine.some((e) => e.value != null))
    gaps.push('Claim states a number but no evidence shows a comparable figure.')
  if (mine.every((e) => !e.shareable))
    gaps.push('All evidence is private — investors will see the score but not the proof. Consider sharing at least one item.')

  return {
    claimId: claim.id,
    score,
    verdict: contradicted && score < 35 ? 'contradicted' : verdictFor(score),
    reasons,
    gaps,
    evidenceUsed: mine.map((e) => e.id),
  }
}

export function trustScore(assessments: ClaimAssessment[]): number {
  if (assessments.length === 0) return 0
  // Weakest-link aware: average blended with the minimum, so one unsupported
  // headline claim drags the whole pack down — exactly how investors read it.
  const avg = assessments.reduce((s, a) => s + a.score, 0) / assessments.length
  const min = Math.min(...assessments.map((a) => a.score))
  return Math.round(avg * 0.7 + min * 0.3)
}

export function formatValue(v: number, unit?: string): string {
  const n = v >= 1000 ? v.toLocaleString('en-NG') : String(v)
  return unit ? `${unit} ${n}` : n
}

export function labelKind(kind: Evidence['kind']): string {
  return kind.replace(/_/g, ' ')
}

/** FNV-1a fingerprint — deterministic, dependency-free. Production seam: SHA-256 + on-chain anchor. */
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

export function buildProofPack(
  profile: BusinessProfile,
  claims: Claim[],
  evidence: Evidence[],
  assessments: ClaimAssessment[],
  reveal: Record<string, boolean>,
  now = new Date(),
): ProofPack {
  const byId = new Map(assessments.map((a) => [a.claimId, a]))
  const packClaims = claims.map((c) => {
    const ev = evidence.filter((e) => e.claimId === c.id)
    const a = byId.get(c.id)
    return {
      statement: c.statement,
      category: c.category,
      verdict: a?.verdict ?? ('unsupported' as Verdict),
      score: a?.score ?? 0,
      evidenceTitles: ev.filter((e) => e.shareable).map((e) => e.title),
      hiddenEvidenceCount: ev.filter((e) => !e.shareable).length,
    }
  })
  const revealedFields: Record<string, string> = {}
  for (const [k, v] of Object.entries(profile.sensitive)) {
    if (reveal[k]) revealedFields[k] = v
  }
  const core = {
    business: {
      name: profile.name,
      sector: profile.sector,
      city: profile.city,
      country: profile.country,
      foundedYear: profile.foundedYear,
      pitch: profile.pitch,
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

/**
 * Agent memory: compare a new verification run against what the agent
 * remembers, and narrate what changed. This is the "remember everything"
 * behaviour — context persists across sessions instead of resetting.
 */
export function diffMemory(
  previous: ClaimAssessment[] | null,
  current: ClaimAssessment[],
  claims: Claim[],
  now = new Date(),
): MemoryEvent[] {
  const events: MemoryEvent[] = [
    {
      id: `run-${now.getTime()}`,
      at: now.toISOString(),
      kind: 'verification_run',
      summary: `Verification run complete. Trust score ${trustScore(current)}/100 across ${current.length} claims.`,
    },
  ]
  if (!previous) return events
  const prevById = new Map(previous.map((a) => [a.claimId, a]))
  for (const cur of current) {
    const prev = prevById.get(cur.claimId)
    const claim = claims.find((c) => c.id === cur.claimId)
    if (!prev || !claim) continue
    if (cur.score !== prev.score) {
      events.push({
        id: `chg-${cur.claimId}-${now.getTime()}`,
        at: now.toISOString(),
        kind: 'score_change',
        summary: `"${claim.statement}" moved ${prev.score} → ${cur.score} (${prev.verdict.replace(/_/g, ' ')} → ${cur.verdict.replace(/_/g, ' ')}).`,
      })
    }
  }
  return events
}

/** Next best actions, ranked — what the agent nudges the founder to do. */
export function nextActions(claims: Claim[], assessments: ClaimAssessment[]): string[] {
  const byId = new Map(assessments.map((a) => [a.claimId, a]))
  return [...claims]
    .sort((a, b) => (byId.get(a.id)?.score ?? 0) - (byId.get(b.id)?.score ?? 0))
    .flatMap((c) => {
      const a = byId.get(c.id)
      if (!a || a.score >= 80) return []
      return a.gaps.slice(0, 1).map((g) => `${c.statement} — ${g}`)
    })
    .slice(0, 4)
}
