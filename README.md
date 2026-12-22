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

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # agent-engine unit tests
npm run build    # production build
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
src/App.tsx        UI: Overview / Claims & evidence / Agent memory / Proof pack
public/agent-manifest.json   Draft agent-network manifest (see plan)
```

### Production seams (where the real integrations plug in)

| Demo today | Production |
|---|---|
| Deterministic scoring over structured fields | LLM judge reading evidence documents (OCR + reasoning), same verdict schema |
| `localStorage` memory | Context/memory store with shared memory, decision traces, versioned artifacts (Meko datapack per SME) |
| FNV fingerprint | SHA-256 pack hash anchored on-chain; ZK/FHE threshold proofs ("revenue ≥ X" without revealing X) |
| Single-page app | Browser-run multi-agent network (front agent + claim-extractor, evidence-checker, memory-keeper, proof-pack) discoverable by other agentic sites |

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
- Nothing here submits, pays, or shares real data anywhere.
