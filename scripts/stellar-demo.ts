/**
 * Verifi Stellar testnet demo (CLI) — explicitly fictional demo data.
 *
 * Builds a proof pack from prisma/demo-data.ts with the real verification
 * engine, anchors its attestation hash on Stellar testnet, then releases a
 * proof-based XLM tranche investor -> SME. Prints both tx hashes as JSON.
 *
 * Run:  npm run stellar:demo
 *
 * Keys: ephemeral testnet keypairs generated in memory and funded by
 * Friendbot. Optionally set STELLAR_SECRET to anchor from your own TESTNET
 * account instead — never commit a secret, never use a mainnet secret.
 */
import { demoBusiness, demoClaims, demoEvidence } from '../prisma/demo-data.js'
import { EngineClaim, EngineEvidence } from '../server/verification/checks.js'
import { assessBusiness, buildProofPackContent } from '../server/verification/engine.js'
import { anchorProofPack, releaseTranche } from '../src/lib/stellar.js'

const claims: EngineClaim[] = demoClaims.map((c) => ({
  id: c.key,
  category: c.category,
  statement: c.statement,
  value: c.value ?? null,
  unit: c.unit ?? null,
}))
const evidenceFor = (key: string): EngineEvidence[] =>
  demoEvidence
    .filter((e) => e.claimKey === key)
    .map((e, i) => ({
      id: `${key}-${i}`,
      kind: e.kind,
      title: e.title,
      detail: e.detail,
      value: e.value ?? null,
      issuedAt: e.issuedAt,
      shareable: e.shareable,
    }))

const assessments = assessBusiness(
  claims,
  new Map(claims.map((c) => [c.id, evidenceFor(c.id)])),
)
const pack = buildProofPackContent(
  demoBusiness,
  claims.map((c) => ({ ...c, evidence: evidenceFor(c.id) })),
  assessments,
  {},
)

console.log(`Demo pack: ${pack.business.name} · trust score ${pack.trustScore}/100 · ${pack.fingerprint}`)

const attestation = await anchorProofPack(
  pack,
  (s) => console.log('›', s),
  process.env.STELLAR_SECRET || undefined,
)
console.log('ATTESTATION', JSON.stringify(attestation, null, 2))

const disbursement = await releaseTranche(pack, (s) => console.log('›', s))
console.log('DISBURSEMENT', JSON.stringify(disbursement, null, 2))
