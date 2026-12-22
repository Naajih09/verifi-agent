# Verifi — proof, not promises

**Verifi is an AI agent that verifies SME claims against evidence, remembers the
business over time, and produces privacy-preserving investor proof packs.**

Built by Naajih Siraj (Kaduna, Nigeria — founder of NaajihBiz, CS student at
Ahmadu Bello University) for the Jan 2027 hackathon season. See
[`docs/hackathon-plan.md`](docs/hackathon-plan.md) for how one core product maps
to each hackathon.

## The problem

SMEs pitching investors make claims — "₦4.2M monthly revenue", "120 active
customers" — that investors can't verify, so good businesses get passed over
and trust breaks down. The usual fix (share your bank statements and full
books) exposes exactly the private data founders shouldn't have to hand out.

## What Verifi does

1. **Claims** — the founder states structured claims (revenue, customers,
   compliance, team…), each optionally with a figure.
2. **Evidence** — documents are attached per claim (bank statement, invoices,
   registration, platform export…), each marked *shared* or *private*.
3. **Verification agent** — scores every claim 0–100 with plain-language
   reasons and gaps, weighing evidence strength, recency, relevance, numeric
   consistency, and corroboration across independent evidence types. Evidence
   that contradicts a claim is flagged, not hidden.
4. **Memory** — every claim, document and score change is remembered across
   sessions. Re-running verification diffs against the previous run, so
   investors can audit *why* a verdict changed.
5. **Investor proof pack** — a shareable pack with verdicts, scores and only
   the proof the founder chose to disclose. Private evidence still counts
   toward the score ("+1 private item verified by agent, not disclosed").
   Sensitive fields (bank account, exact profit, supplier list) stay hidden
   unless revealed. Each pack carries a deterministic fingerprint so any
   alteration is detectable.
6. **Nudges** — the agent tells the founder the next best action to raise
   their trust score ("growth claim has no evidence — add Q3 vs Q4 figures").
7. **Stellar attestation + tranche** — the proof pack's SHA-256 hash is
   anchored on Stellar testnet, and an investor tranche is released in
   proportion to the verified trust score (see below).

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # agent-engine + Stellar attestation unit tests
npm run build    # production build
npm run stellar:demo   # anchor demo pack + release tranche on Stellar testnet (CLI)
```

No API keys needed: the demo agent engine (`src/lib/agent.ts`) is local and
deterministic, with seeded fictional demo data, so judges can try everything
instantly. State persists in `localStorage` (that's the demo memory store).

## Architecture

```
src/lib/types.ts   Domain model: claims, evidence, verdicts, memory, proof pack
src/lib/agent.ts   Agent engine: assessClaim, trustScore, buildProofPack,
                   diffMemory, nextActions, fingerprint
src/lib/seed.ts    Fictional demo SME ("Kano Fresh Foods Ltd")
src/lib/attestation.ts  Canonical attestation payload, SHA-256, tranche math
src/lib/stellar.ts Stellar testnet: anchor proof pack, release tranche
src/components/StellarPanel.tsx  Stellar tab UI (SDK lazy-loaded on click)
scripts/stellar-demo.ts  CLI version of the Stellar demo
src/App.tsx        UI: Overview / Claims & evidence / Agent memory / Proof pack / Stellar
public/agent-manifest.json   Draft agent-network manifest (see plan)
```

### Production seams (where the real integrations plug in)

| Demo today | Production |
|---|---|
| Deterministic scoring over structured fields | LLM judge reading evidence documents (OCR + reasoning), same verdict schema |
| `localStorage` memory | Context/memory store with shared memory, decision traces, versioned artifacts (Meko datapack per SME) |
| FNV fingerprint + SHA-256 attestation anchored on Stellar testnet | Same anchor on mainnet / Soroban registry contract; ZK/FHE threshold proofs ("revenue ≥ X" without revealing X) |
| Single-page app | Browser-run multi-agent network (front agent + claim-extractor, evidence-checker, memory-keeper, proof-pack) discoverable by other agentic sites |

## Stellar integration (Stellar Hacks: Full Orbit)

**Proof, anchored. Funds, released by proof.** The **Stellar ⚓** tab does two
real Stellar testnet transactions — no mock, no backend:

1. **Attestation** — the proof pack is reduced to a privacy-minimal payload
   (business name, trust score, per-claim verdicts/scores, pack fingerprint —
   *no* evidence titles, *no* sensitive fields), canonicalised and hashed
   with SHA-256. The hash is anchored as the **memo hash** of a testnet
   transaction that also writes `verifi:proof` (fingerprint) and
   `verifi:score` (trust score) as `manageData` entries. Anyone holding the
   pack can recompute the hash and verify it against the chain; the chain
   itself reveals nothing private. If evidence changes after anchoring, the
   UI flags the anchored pack as stale.
2. **Proof-based tranche** — an investor commits up to 100 XLM (testnet);
   the agent releases a share proportional to the verified trust score
   (below 20/100, nothing moves). The payment's memo hash is the same
   attestation hash, permanently binding the money to the exact proof that
   justified it. Add evidence for the unsupported growth claim and watch the
   releasable tranche grow.

Demo accounts are **ephemeral testnet keypairs generated in the browser** and
funded by Friendbot; secrets live only in memory and are never stored, logged
or committed. Production would sign with founder/investor wallets (e.g.
Freighter) and settle in USDC — the same payment operation with an issued
asset and a trustline. To anchor from your own *testnet* account in the CLI
demo, set `STELLAR_SECRET` in your environment (never commit it; never put a
mainnet secret in a frontend).

### Verified testnet transactions (2026-12-22, demo pack, trust score 27/100)

| Action | Tx | Ledger |
|---|---|---|
| Attestation (memo hash `03d9ca8b…48f65`, `verifi:proof=vrf_27649b82a80ee710`, `verifi:score=27`) | [`b5f760f5…fa1cb`](https://stellar.expert/explorer/testnet/tx/b5f760f548e8471e37b5b8c56a12b1e88897b99a52dc311190e31ed10cefa1cb) | 6384826 |
| Tranche release (27 testnet XLM investor → SME, same memo hash) | [`69d7fe12…e3e9`](https://stellar.expert/explorer/testnet/tx/69d7fe1218794846bede9236bb1cd4978ad8157f22ad1e0971e13a023e62e3e9) | 6384829 |

Reproduce anytime: `npm run stellar:demo` (fresh ephemeral accounts, fresh
txs) or click through the Stellar tab in the app.

## How it maps to each hackathon

| Hackathon | Deadline | Verifi angle |
|---|---|---|
| Stellar Hacks: Full Orbit | 2026-12-29 | Proof-pack attestation + USDC disbursement to verified SMEs on Stellar testnet |
| Open Agentic Web (Cognizant) | 2027-01-11 | Verifi as a spec-conformant in-browser agent network other sites can call |
| BNB Chain Privacy | 2027-01-15 | Confidential SME financials (Zama FHE) / selective-disclosure proof packs (Hinkal) |
| ContextCon: Remember Everything | 2027-01-17 | Meko-powered memory: auditability traces, shared agent memory per SME |

Full adaptation plan, checklists and open questions: `docs/hackathon-plan.md`.

## Honesty notes

- Demo business and figures are fictional.
- The scoring engine is a transparent heuristic, not yet an LLM judge — it is
  deliberately explainable, and every verdict shows its reasons.
- Stellar transactions are testnet-only with ephemeral, Friendbot-funded
  accounts — no real funds move. Nothing here submits a hackathon entry or
  shares real data anywhere.
