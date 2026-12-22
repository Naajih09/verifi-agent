import {
  CheckResult,
  ClaimCategory,
  EvidenceKind,
  EVIDENCE_STRENGTH,
  formatValue,
  labelKind,
} from '../../shared/domain.js'

/**
 * Pluggable evidence checks for the rules-based verification engine.
 *
 * Each check is a pure function: (claim, its evidence, now) -> CheckResult
 * with a 0..1 quality score, a point weight, and plain-language reasons/gaps.
 * The engine (engine.ts) sums points across checks. Adding a new signal —
 * e.g. an OCR document-reading check, a bank-API balance check, or a CAC
 * registry lookup — means writing one more function here and registering it
 * in DEFAULT_CHECKS; nothing else changes.
 *
 * This is deliberately NOT an "AI judge": it is transparent, deterministic
 * rules over structured fields. See README "Verification engine" for the
 * production seams (LLM extraction, OCR, bank/registry APIs).
 */

export interface EngineClaim {
  id: string
  category: ClaimCategory
  statement: string
  value: number | null
  unit: string | null
}

export interface EngineEvidence {
  id: string
  kind: EvidenceKind
  title: string
  detail: string
  value: number | null
  issuedAt: string // ISO date
  shareable: boolean
  hasFile?: boolean
}

export interface EvidenceCheck {
  id: string
  label: string
  weight: number
  run(claim: EngineClaim, evidence: EngineEvidence[], now: Date): Omit<CheckResult, 'check' | 'label' | 'weight' | 'points'>
}

const DAY = 24 * 60 * 60 * 1000

export function ageDays(iso: string, now: Date): number {
  return Math.max(0, (now.getTime() - new Date(iso).getTime()) / DAY)
}

/** Evidence decays: a bank statement from last week beats one from last year. */
export function recencyFactor(iso: string, now: Date): number {
  const d = ageDays(iso, now)
  if (d <= 45) return 1
  if (d <= 120) return 0.85
  if (d <= 365) return 0.65
  return 0.4
}

const STOP = new Set([
  'the', 'and', 'for', 'with', 'our', 'per', 'from', 'that', 'this', 'over',
  'more', 'than', 'have', 'has', 'are', 'was', 'were', 'monthly', 'every',
])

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

/** Is there evidence at all, and how strong is the strongest document type? */
export const documentPresenceCheck: EvidenceCheck = {
  id: 'document_presence',
  label: 'Document strength',
  weight: 40,
  run(_claim, evidence) {
    if (evidence.length === 0) {
      return {
        score: 0,
        reasons: ['No evidence attached yet — this is currently just a promise.'],
        gaps: ['Attach at least one independent document (bank statement, invoice, registration).'],
      }
    }
    const best = [...evidence].sort(
      (a, b) => EVIDENCE_STRENGTH[b.kind] - EVIDENCE_STRENGTH[a.kind],
    )[0]
    const gaps: string[] = []
    if (!evidence.some((e) => EVIDENCE_STRENGTH[e.kind] >= 0.8)) {
      gaps.push('No high-strength evidence yet (bank statement, registration, contract or platform export).')
    }
    if (evidence.every((e) => !e.shareable)) {
      gaps.push('All evidence is private — investors will see the score but not the proof. Consider sharing at least one item.')
    }
    return {
      score: EVIDENCE_STRENGTH[best.kind],
      reasons: [
        `Strongest document: "${best.title}" (${labelKind(best.kind)}${best.hasFile ? ', file uploaded' : ''}).`,
      ],
      gaps,
    }
  },
}

/** How recent is the newest evidence? Stale proof proves little about today. */
export const recencyCheck: EvidenceCheck = {
  id: 'recency',
  label: 'Recency',
  weight: 15,
  run(_claim, evidence, now) {
    if (evidence.length === 0) return { score: 0, reasons: [], gaps: [] }
    const newest = [...evidence].sort(
      (a, b) => ageDays(a.issuedAt, now) - ageDays(b.issuedAt, now),
    )[0]
    const days = Math.round(ageDays(newest.issuedAt, now))
    const gaps: string[] = []
    if (days > 120) gaps.push('Newest evidence is over 4 months old — add a recent document.')
    return {
      score: recencyFactor(newest.issuedAt, now),
      reasons: [`Newest evidence "${newest.title}" is ${days} day(s) old.`],
      gaps,
    }
  },
}

/**
 * Does the evidence text actually talk about what the claim asserts?
 * Keyword overlap today; the production seam is LLM/OCR extraction reading
 * the uploaded document itself.
 */
export const relevanceCheck: EvidenceCheck = {
  id: 'relevance',
  label: 'Relevance',
  weight: 10,
  run(claim, evidence) {
    if (evidence.length === 0) return { score: 0, reasons: [], gaps: [] }
    const claimWords = keywords(claim.statement)
    const best = Math.max(
      ...evidence.map((e) => overlap(claimWords, keywords(`${e.title} ${e.detail}`))),
    )
    // Floor: attached-to-this-claim evidence is presumed somewhat relevant
    // even when wording differs; the check rewards explicit alignment.
    const score = Math.max(0.35, best)
    return {
      score,
      reasons:
        best >= 0.5
          ? ['Evidence wording directly matches the claim.']
          : ['Evidence is attached to this claim but its wording only partly matches — describe what it shows.'],
      gaps: best < 0.35 ? ['Evidence descriptions barely mention the claim — add detail so investors can connect them.'] : [],
    }
  },
}

/**
 * Do the figures in the evidence match the figure claimed? Evidence that
 * contradicts the claim is flagged, never hidden.
 */
export const numericConsistencyCheck: EvidenceCheck = {
  id: 'numeric_consistency',
  label: 'Numeric consistency',
  weight: 25,
  run(claim, evidence) {
    if (evidence.length === 0) return { score: 0, reasons: [], gaps: [] }
    if (claim.value == null || claim.value <= 0) {
      return {
        score: 0.8,
        reasons: ['Claim states no figure, so there is no number to contradict.'],
        gaps: ['Adding a figure to the claim would let evidence verify it precisely.'],
      }
    }
    const withValues = evidence.filter((e) => e.value != null)
    if (withValues.length === 0) {
      return {
        score: 0.3,
        reasons: [],
        gaps: ['Claim states a number but no evidence shows a comparable figure.'],
      }
    }
    const reasons: string[] = []
    let bestFactor = 0
    let contradicted = false
    for (const ev of withValues) {
      const ratio = (ev.value as number) / claim.value
      let factor: number
      if (ratio >= 0.9) {
        factor = 1
        reasons.push(`"${ev.title}" shows ${formatValue(ev.value as number, claim.unit)}, matching the claimed ${formatValue(claim.value, claim.unit)}.`)
      } else if (ratio >= 0.6) {
        factor = 0.7
        reasons.push(`"${ev.title}" supports part of the claim (${formatValue(ev.value as number, claim.unit)} of ${formatValue(claim.value, claim.unit)} claimed).`)
      } else if (ratio < 0.35) {
        factor = 0.1
        contradicted = true
        reasons.push(`⚠️ "${ev.title}" shows only ${formatValue(ev.value as number, claim.unit)} against ${formatValue(claim.value, claim.unit)} claimed — this contradicts the claim as stated.`)
      } else {
        factor = 0.45
        reasons.push(`"${ev.title}" shows ${formatValue(ev.value as number, claim.unit)}, below the claimed ${formatValue(claim.value, claim.unit)}.`)
      }
      bestFactor = Math.max(bestFactor, factor)
    }
    // A contradicting document caps the check even if another document agrees:
    // investors will ask about the discrepancy either way.
    if (contradicted) bestFactor = Math.min(bestFactor, 0.2)
    return { score: bestFactor, reasons, gaps: [], contradicted }
  },
}

/** Independent evidence types agreeing raises confidence. */
export const corroborationCheck: EvidenceCheck = {
  id: 'corroboration',
  label: 'Corroboration',
  weight: 10,
  run(_claim, evidence) {
    if (evidence.length === 0) return { score: 0, reasons: [], gaps: [] }
    const kinds = new Set(evidence.map((e) => e.kind))
    const score = Math.min(1, 0.34 + (kinds.size - 1) * 0.33)
    return {
      score,
      reasons:
        kinds.size > 1
          ? [`${kinds.size} independent evidence types corroborate this claim.`]
          : [],
      gaps:
        kinds.size === 1
          ? ['Only one evidence type — a second, independent source would corroborate this claim.']
          : [],
    }
  },
}

export const DEFAULT_CHECKS: EvidenceCheck[] = [
  documentPresenceCheck,
  recencyCheck,
  relevanceCheck,
  numericConsistencyCheck,
  corroborationCheck,
]
