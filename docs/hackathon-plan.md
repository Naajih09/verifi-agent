# Verifi hackathon plan

One core product, four skins. Research done 2026-12-22 from official pages
(Devpost rules, HackerEarth + ContextCon landing page, BNB Chain blog + Zama
track page, DoraHacks detail page). Re-verify anything marked ⚠️ before
submitting — rules pages change and two of them were partially blocked.

## Core idea (chosen)

**Verifi** — AI agent that verifies SME claims against evidence, remembers
business context over time, and produces privacy-preserving investor proof
packs. Chosen because it (a) extends NaajihBiz's real domain (SME↔investor
trust), (b) is natively an *agent* (Agentic Web), natively *memory/audit*
(ContextCon), natively *privacy* (BNB), and can settle on Stellar — one build,
four load-bearing integrations. Each entry must still be differentiated:
Agentic Web requires unique/significantly-updated submissions, Stellar scores
only in-period work, ContextCon/BNB reuse terms are ⚠️ unstated.

Priority by fit × prize × effort: **ContextCon ≈ BNB-Zama > Agentic Web >
Stellar** (Stellar only as a thin slice, deadline is brutal).

---

## 1. Stellar Hacks: Full Orbit — due 2026-12-29 20:00 UTC (21:00 WAT)

- $10,000 XLM, top 10. Judging /100: Working product 30, Innovation 25,
  Market fit 25, Code quality 20. No required theme; must run on Stellar
  testnet/mainnet with contract IDs/tx hashes. Public open-source repo +
  README; demo video optional (do one anyway).
- Registration: Naajih joined the Stellar Hacks Telegram group 2026-12-22;
  DoraHacks registration being completed separately. Rules page was blocked
  (405) — verify eligibility/team rules before submitting.
- **Adaptation (BUILT 2026-12-22):** proof-pack SHA-256 attestation anchored
  on Stellar testnet (memo hash + `manageData` fingerprint/score) and a
  proof-based tranche disbursement (testnet XLM, amount ∝ trust score,
  memo-bound to the attestation hash). In-app Stellar tab + CLI
  (`npm run stellar:demo`); ephemeral Friendbot-funded accounts, no secrets
  stored. Verified txs: attestation
  `b5f760f548e8471e37b5b8c56a12b1e88897b99a52dc311190e31ed10cefa1cb`
  (ledger 6384826), tranche 27 XLM
  `69d7fe1218794846bede9236bb1cd4978ad8157f22ad1e0971e13a023e62e3e9`
  (ledger 6384829). USDC variant = same payment op + issued asset/trustline
  (documented, not built — XLM keeps the demo one-click).
- Checklist: [x] Naajih Telegram join [x] attestation tx [x] disbursement tx
  [x] README with hashes [ ] push to GitHub [ ] short demo video
  [ ] submit on DoraHacks by 2026-12-29 21:00 WAT

## 2. Open Agentic Web Challenge (Cognizant/Devpost) — due 2027-01-11 08:00 PT (17:00 WAT)

- $5k/$3k/$2k + Otari credits. Stage 1 pass/fail spec conformance; Stage 2
  equally weighted: Technological Implementation, Design, Potential Impact,
  Quality of Idea. Nigeria eligible, solo OK.
- Required: public site with conforming agent-network `.json`
  (`agent-manifest.json` + resolved network, CORS), in-browser `runtime`,
  interaction UI; optional BYOK/Otari config. Deliverables: site URL,
  description, **<2-min public YouTube video** (human explaining, not AI
  narration), ≥1 screenshot.
- **Adaptation:** publish Verifi as a browser-run agent network (front +
  claim-extractor, evidence-checker, memory-keeper, proof-pack — draft in
  `public/agent-manifest.json`, must be conformed to MVP Profile 0.3 /
  Neuro SAN HOCON). Differentiator: cross-site composition — a demo SME
  storefront agent calls Verifi to get a trust badge; Verifi calls it back
  for order data. Sensitive evidence stays out of the public network
  (published agent instructions are public by design).
- Checklist: [ ] read MVP spec, conform manifest+runtime [ ] deploy public
  site (Vercel) [ ] peer demo site for cross-site call [ ] <2-min video
  [ ] screenshot + Devpost submission

## 3. BNB Chain Privacy Hackathon (HackQuest) — due 2027-01-15 23:59 UTC

- $65k base across 9 partner tracks; pick ONE. Best fits: **Zama
  Confidential Onchain Finance ($10k, FHE on BSC testnet)** or Hinkal
  selective disclosure ($2.5k). Deliverables: codebase, app website, **X post**
  introducing product, video pitch (Zama: 3-min video + docs + deployed
  testnet app). ⚠️ Eligibility/team/IP/multi-track rules not on public pages
  — verify in HackQuest track brief. X account needed (⚠️ @naajihbiz X
  sign-up previously failed — Naajih input needed).
- **Adaptation (Zama):** SME financial figures encrypted with Zama FHE types
  in Solidity on BSC testnet; contract evaluates "revenue ≥ threshold /
  trust score ≥ 70" on ciphertext; investor sees pass/fail + only
  founder-authorized decryption. Writeup must state: what's encrypted, who
  can decrypt, how rules verify without disclosure.
- Checklist: [ ] verify track brief + eligibility [ ] Solidity FHE contract
  on BSC testnet [ ] frontend wallet flow [ ] docs [ ] 3-min video
  [ ] X post/thread [ ] HackQuest submission

## 4. ContextCon: Remember Everything (Yugabyte/Meko) — due 2027-01-17 23:59 PT

- $10k total (Grand $4k, RU $2.5k, 2nd RU $1.5k, Best shared memory $1k,
  People's choice $1k). Teams 1–4, students welcome. **Meko mandatory** as
  context layer (free account, MCP/REST, datapack per project).
- Judging: Use of Meko 30%, Impact 25%, Technical execution 20%, Innovation
  15%, Presentation 10%.
- Deliverables (two official lists differ — submit the union): <5-min demo
  video, public GitHub repo + setup instructions, working demo link,
  presentation, docs with metrics.
- **Adaptation:** enter **Theme 7 Best Auditability** (or Theme 3 fraud
  framing). One Meko datapack per SME; verifier/financial/risk agents share
  memory; decision trace per verdict ("why did the agent say verified?" in
  2 minutes); versioned proof-pack artifacts; show a second agent reusing
  the first agent's learning + token/relevance metrics. Synthetic data only.
- Checklist: [ ] Meko account + datapack [ ] wire memory/trace/artifacts
  [ ] metrics [ ] demo link [ ] deck [ ] <5-min video [ ] HackerEarth submit

---

## Also pending (not registered — need Naajih's answers)

- Twilio Voice AI ($30k, 2027-01-25): used Twilio before? Verifi angle:
  voice agent that calls SME owners to collect claims/evidence by phone —
  strong Nigeria fit (WhatsApp/voice-first businesses).
- Cloud9 x JetBrains ($25k, 2027-01-12): IDE usage survey. Weakest fit;
  only if answers are quick.

## Inputs needed from Naajih (nudge list)

1. Stellar: joined the Stellar Hacks Telegram group? Telegram handle?
   (deadline 2026-12-29 — most urgent)
2. Twilio: have you used Twilio before? Cloud9: which JetBrains IDEs (or none)?
3. X account for BNB submission post — retry @naajihbiz sign-up or use a
   personal handle? What's the handle?
4. Approve repo name/visibility: `Naajih09/verifi-agent` public (being created
   separately) — and confirm I may push this MVP there when ready.
5. Demo video: OK to record with your voice/face for Agentic Web (<2 min,
   human narration required)? Or screen + your voiceover?
6. Meko + Zama/HackQuest accounts: OK for Muse to create free accounts with
   your email where needed, or do you want to create them?
7. Team: solo for all, or invite anyone (ContextCon allows up to 4)?
8. Real SME pilot: any NaajihBiz founding-cohort business willing to be a
   (consented, anonymized) demo case? Fictional data works if not.

## Timeline

- Dec 22–29: Stellar slice (if Telegram answer lands) + core polish
- Dec 30–Jan 11: Agentic Web conformance + deploy + video
- Jan 5–15: BNB-Zama contract + frontend + X post + video (overlap: start
  contract early, it's the riskiest engineering)
- Jan 10–17: ContextCon Meko wiring + deck + video
