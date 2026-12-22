/**
 * Verifi Stellar testnet demo (CLI).
 *
 * Builds the seeded demo proof pack, anchors its attestation hash on
 * Stellar testnet, then releases a proof-based XLM tranche investor -> SME.
 * Prints both tx hashes + explorer links as JSON.
 *
 * Run:  npm run stellar:demo
 *
 * Keys: ephemeral testnet keypairs generated in memory and funded by
 * Friendbot. Optionally set STELLAR_SECRET to anchor from your own TESTNET
 * account instead — never commit a secret, never use a mainnet secret.
 */
import { assessClaim, buildProofPack } from '../src/lib/agent'
import { seedClaims, seedEvidence, seedProfile } from '../src/lib/seed'
import { anchorProofPack, releaseTranche } from '../src/lib/stellar'

const assessments = seedClaims.map((c) => assessClaim(c, seedEvidence))
const pack = buildProofPack(seedProfile, seedClaims, seedEvidence, assessments, {})

console.log(`Demo pack: ${pack.business.name} · trust score ${pack.trustScore}/100 · ${pack.fingerprint}`)

const attestation = await anchorProofPack(
  pack,
  (s) => console.log('›', s),
  process.env.STELLAR_SECRET || undefined,
)
console.log('ATTESTATION', JSON.stringify(attestation, null, 2))

const disbursement = await releaseTranche(pack, (s) => console.log('›', s))
console.log('DISBURSEMENT', JSON.stringify(disbursement, null, 2))
