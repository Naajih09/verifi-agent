import {
  Asset,
  BASE_FEE,
  Horizon,
  Keypair,
  Memo,
  Networks,
  Operation,
  Transaction,
  TransactionBuilder,
  TransactionSource,
} from '@stellar/stellar-sdk'
import { attestationHash, attestationPayload, hexToBytes, trancheAmountXlm } from './attestation.js'
import { ProofPackContent } from '../../shared/domain.js'

/**
 * Verifi on Stellar (TESTNET ONLY — no real funds, ever, in this demo).
 *
 * Two on-chain actions, both signed by ephemeral keypairs generated in
 * memory at click-time and funded by Friendbot:
 *  1. Attestation — the proof pack's SHA-256 hash is anchored as the memo
 *     hash of a transaction that also writes `verifi:proof` (pack
 *     fingerprint) and `verifi:score` (trust score) as manageData entries
 *     on the attestor account. Anyone can recompute the hash from the pack
 *     and verify it against the chain.
 *  2. Tranche disbursement — an investor account releases testnet XLM to
 *     the SME account, amount proportional to the verified trust score,
 *     memo hash = the same attestation hash, so the payment is permanently
 *     bound to the exact proof that justified it.
 *
 * Secrets: ephemeral keys live only in JS memory for the session and are
 * never persisted, logged or committed. A production build would sign with
 * the founder/investor wallets (e.g. Freighter) instead. If you adapt the
 * CLI demo (scripts/stellar-demo.mjs) to use your own testnet account, pass
 * the secret via the STELLAR_SECRET environment variable — never commit it,
 * and never use a mainnet secret in a frontend.
 */

export const HORIZON_TESTNET = 'https://horizon-testnet.stellar.org'
export const FRIENDBOT = 'https://friendbot.stellar.org'

export function explorerTxUrl(hash: string): string {
  return `https://stellar.expert/explorer/testnet/tx/${hash}`
}
export function explorerAccountUrl(address: string): string {
  return `https://stellar.expert/explorer/testnet/account/${address}`
}

export interface AttestationResult {
  packHash: string
  fingerprint: string
  trustScore: number
  attestor: string
  txHash: string
  ledger: number
  explorerUrl: string
  at: string
}

export interface DisbursementResult {
  packHash: string
  amountXlm: string
  investor: string
  sme: string
  txHash: string
  ledger: number
  explorerUrl: string
  at: string
}

type Progress = (step: string) => void

function server(): Horizon.Server {
  return new Horizon.Server(HORIZON_TESTNET)
}

async function fundWithFriendbot(address: string): Promise<void> {
  const res = await fetch(`${FRIENDBOT}/?addr=${encodeURIComponent(address)}`)
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`Friendbot funding failed (${res.status}). ${body.slice(0, 200)}`)
  }
}

/** Build (but do not sign/submit) the attestation transaction. Pure — unit-tested. */
export function buildAttestationTx(source: TransactionSource, pack: ProofPackContent, packHash: string): Transaction {
  const payload = attestationPayload(pack)
  return new TransactionBuilder(source, {
    fee: String(Number(BASE_FEE) * 100), // 0.001 XLM/op — testnet congestion headroom
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(Operation.manageData({ name: 'verifi:proof', value: payload.fingerprint }))
    .addOperation(Operation.manageData({ name: 'verifi:score', value: String(payload.trustScore) }))
    .addMemo(Memo.hash(hexToBytes(packHash)))
    .setTimeout(120)
    .build()
}

/** Build (but do not sign/submit) the tranche disbursement. Pure — unit-tested. */
export function buildDisbursementTx(
  source: TransactionSource,
  destination: string,
  amountXlm: string,
  packHash: string,
): Transaction {
  return new TransactionBuilder(source, {
    fee: String(Number(BASE_FEE) * 100), // 0.001 XLM/op — testnet congestion headroom
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(
      Operation.payment({ destination, asset: Asset.native(), amount: amountXlm }),
    )
    .addMemo(Memo.hash(hexToBytes(packHash)))
    .setTimeout(120)
    .build()
}


/**
 * Submit and confirm, recovering from Horizon timeouts: a timed-out POST
 * may still land, so poll by tx hash before resubmitting the same signed
 * envelope (idempotent — same hash, same sequence number).
 */
async function submitAndConfirm(
  horizon: Horizon.Server,
  tx: Transaction,
  onProgress: Progress,
): Promise<{ hash: string; ledger: number }> {
  const hash = [...tx.hash()].map((b) => b.toString(16).padStart(2, '0')).join('')
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await horizon.submitTransaction(tx)
      return { hash: res.hash, ledger: res.ledger }
    } catch (e) {
      const err = e as { response?: { data?: { extras?: { result_codes?: unknown } } } }
      const codes = err.response?.data?.extras?.result_codes
      if (codes) throw new Error(`Stellar rejected the transaction: ${JSON.stringify(codes)}`)
      onProgress(`Submission timed out — checking whether tx ${hash.slice(0, 12)}… landed…`)
      for (let i = 0; i < 12; i++) {
        await new Promise((r) => setTimeout(r, 5000))
        try {
          const found = await horizon.transactions().transaction(hash).call()
          if (found.successful) return { hash, ledger: found.ledger_attr }
          throw new Error(`Transaction ${hash} landed but failed on-chain.`)
        } catch (pollErr) {
          if (pollErr instanceof Error && pollErr.message.includes('landed but failed')) throw pollErr
          // 404 = not landed yet; keep polling.
        }
      }
      if (attempt === 2) throw new Error(`Could not confirm transaction ${hash} on Stellar testnet.`)
      onProgress('Not landed yet — resubmitting the same signed transaction…')
    }
  }
  throw new Error('unreachable')
}

/**
 * Anchor the proof pack on Stellar testnet.
 * Uses a fresh ephemeral attestor account unless `secret` is supplied
 * (testnet only — see header note).
 */
export async function anchorProofPack(
  pack: ProofPackContent,
  onProgress: Progress = () => {},
  secret?: string,
): Promise<AttestationResult> {
  const packHash = await attestationHash(pack)
  const keypair = secret ? Keypair.fromSecret(secret) : Keypair.random()
  const horizon = server()

  onProgress('Hashing proof pack (SHA-256, privacy-minimal payload)…')
  let account: TransactionSource
  try {
    account = await horizon.loadAccount(keypair.publicKey())
  } catch {
    onProgress('Funding ephemeral attestor account via Friendbot…')
    await fundWithFriendbot(keypair.publicKey())
    account = await horizon.loadAccount(keypair.publicKey())
  }

  onProgress('Submitting attestation transaction to Stellar testnet…')
  const tx = buildAttestationTx(account, pack, packHash)
  tx.sign(keypair)
  const res = await submitAndConfirm(horizon, tx, onProgress)

  return {
    packHash,
    fingerprint: pack.fingerprint,
    trustScore: pack.trustScore,
    attestor: keypair.publicKey(),
    txHash: res.hash,
    ledger: res.ledger,
    explorerUrl: explorerTxUrl(res.hash),
    at: new Date().toISOString(),
  }
}

/**
 * Release a proof-based tranche: investor -> SME, amount proportional to
 * the trust score, memo-bound to the attestation hash. Both accounts are
 * ephemeral testnet accounts funded by Friendbot. Returns null amount
 * handling to the caller: throws if the score is below the tranche floor.
 */
export async function releaseTranche(
  pack: ProofPackContent,
  onProgress: Progress = () => {},
): Promise<DisbursementResult> {
  const amountXlm = trancheAmountXlm(pack.trustScore)
  if (amountXlm === '0') {
    throw new Error(
      `Trust score ${pack.trustScore}/100 is below the tranche floor — no funds released. Add evidence and re-verify.`,
    )
  }
  const packHash = await attestationHash(pack)
  const investor = Keypair.random()
  const sme = Keypair.random()
  const horizon = server()

  onProgress('Funding investor and SME testnet accounts via Friendbot…')
  await fundWithFriendbot(investor.publicKey())
  await fundWithFriendbot(sme.publicKey())
  const investorAccount = await horizon.loadAccount(investor.publicKey())

  onProgress(`Releasing ${amountXlm} testnet XLM (score ${pack.trustScore}/100) to the SME…`)
  const tx = buildDisbursementTx(investorAccount, sme.publicKey(), amountXlm, packHash)
  tx.sign(investor)
  const res = await submitAndConfirm(horizon, tx, onProgress)

  return {
    packHash,
    amountXlm,
    investor: investor.publicKey(),
    sme: sme.publicKey(),
    txHash: res.hash,
    ledger: res.ledger,
    explorerUrl: explorerTxUrl(res.hash),
    at: new Date().toISOString(),
  }
}
