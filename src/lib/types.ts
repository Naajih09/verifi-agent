export type ClaimCategory =
  | 'revenue'
  | 'customers'
  | 'operations'
  | 'compliance'
  | 'team'
  | 'impact'

export type EvidenceKind =
  | 'bank_statement'
  | 'invoice'
  | 'receipt'
  | 'registration'
  | 'photo'
  | 'contract'
  | 'platform_export'
  | 'testimonial'
  | 'other'

/** How strongly an evidence type can support a claim, 0..1. */
export const EVIDENCE_STRENGTH: Record<EvidenceKind, number> = {
  bank_statement: 0.95,
  registration: 0.9,
  contract: 0.85,
  platform_export: 0.8,
  invoice: 0.75,
  receipt: 0.6,
  photo: 0.45,
  testimonial: 0.35,
  other: 0.3,
}

export interface BusinessProfile {
  name: string
  sector: string
  city: string
  country: string
  foundedYear: number
  pitch: string
  /** Sensitive fields the founder may keep private in a proof pack. */
  sensitive: Record<string, string>
}

export interface Claim {
  id: string
  category: ClaimCategory
  statement: string
  /** Optional numeric value the claim asserts (e.g. monthly revenue in NGN). */
  value?: number
  unit?: string
  createdAt: string // ISO date
}

export interface Evidence {
  id: string
  claimId: string
  kind: EvidenceKind
  title: string
  detail: string
  /** Optional numeric value the evidence shows, same unit as the claim. */
  value?: number
  issuedAt: string // ISO date
  /** Founder-controlled: may this evidence be shown to investors? */
  shareable: boolean
}

export type Verdict = 'verified' | 'partially_supported' | 'weak' | 'unsupported' | 'contradicted'

export interface ClaimAssessment {
  claimId: string
  score: number // 0..100
  verdict: Verdict
  reasons: string[]
  gaps: string[]
  evidenceUsed: string[]
}

export interface MemoryEvent {
  id: string
  at: string // ISO date
  kind: 'claim_added' | 'evidence_added' | 'verification_run' | 'score_change' | 'pack_shared' | 'note'
  summary: string
}

export interface ProofPack {
  generatedAt: string
  business: { name: string; sector: string; city: string; country: string; foundedYear: number; pitch: string }
  trustScore: number
  claims: Array<{
    statement: string
    category: ClaimCategory
    verdict: Verdict
    score: number
    /** Only shareable evidence is listed; hidden evidence contributes to the score but is not disclosed. */
    evidenceTitles: string[]
    hiddenEvidenceCount: number
  }>
  /** Sensitive fields the founder chose to reveal. Everything else stays private. */
  revealedFields: Record<string, string>
  /** Deterministic fingerprint so an investor can confirm the pack wasn't altered after generation. */
  fingerprint: string
}
