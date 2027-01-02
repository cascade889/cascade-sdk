# Wave issues

Open tasks, each sized for one contributor in a one-week Wave sprint.
Points: Trivial 100, Medium 150, High 200.

Every task starts from the same setup and must keep CI green:

```sh
npm ci
npm run typecheck && npm run lint && npm test && npm run build
```

`scripts/create-issues.sh` turns each `## ` section of this page into a GitHub
issue, so keep the layout: a commit-style title, the `Complexity` and `Type`
lines, then `### Summary`, `### Acceptance Criteria` and `### Tech Stack`.

---

## test(allocation): property tests for allocation

- Complexity: Medium
- Type: test

### Summary

Add randomized tests for `allocateWeights`: the sum always equals the total, ordering is canonical, input order and
duplicate splitting do not change the result, and no amount differs from the floor of its exact share by more than one.

Affected files: `test/allocation.test.ts` (or `test/allocation.property.test.ts`), `package.json` (dev dependency).

### Acceptance Criteria

- [ ] At least four properties with a fixed seed so failures reproduce
- [ ] Amounts up to the `i128` maximum are included
- [ ] `npm test` stays under 60 seconds

### Tech Stack

TypeScript, vitest, a property-testing library or a seeded generator

---

## feat(client): configurable inclusion fee

- Complexity: Medium
- Type: feature

### Summary

Transactions bid `BASE_FEE` (100 stroops) as the inclusion fee, which can be too little when the network is busy. Add an optional
`inclusionFee` to `CascadeConfig`, and let it be either a number of stroops or a function that receives the result of
`server.getFeeStats()`. `previewFund` must report the fee that `prepareFund` will bid.

Affected files: `src/transactions.ts`, `test/client.test.ts`, `docs/reference/client.md`.

### Acceptance Criteria

- [ ] The default stays `BASE_FEE`
- [ ] A fixed fee and a fee function are each covered by a test with a faked RPC
- [ ] `previewFund().totalFee` matches the fee in the prepared transaction

### Tech Stack

TypeScript, Stellar RPC `getFeeStats`

---

## feat(client): restore archived entries before a claim

- Complexity: High
- Type: feature

### Summary

When a plan has been archived, simulation can answer with a `restorePreamble`. The client ignores it today. Detect it in
`prepareClaim` and add `prepareRestore(planId, source)` that builds the `restoreFootprint` transaction, so a caller can restore and
then claim.

Affected files: `src/transactions.ts`, `src/errors.ts`, `test/client.test.ts`, `docs/reference/events-and-storage.md`.

### Acceptance Criteria

- [ ] A simulation that carries a restore preamble leads to a clear error code, not to a transaction that fails
- [ ] `prepareRestore` builds a transaction with the footprint and fee from the preamble, covered by a test with a faked RPC
- [ ] The limitation is removed from the docs

### Tech Stack

TypeScript, Stellar RPC `simulateTransaction`, `Operation.restoreFootprint`

---

## feat(client): contract accounts as payers

- Complexity: High
- Type: feature

### Summary

`prepareFund` uses the payer as the transaction source, so a smart wallet (`C...`) cannot pay, although the contract accepts one.
Let a separate fee account be the source and have the payer sign the authorization entry instead.

Affected files: `src/transactions.ts`, `test/client.test.ts`, `docs/compatibility.md`.

### Acceptance Criteria

- [ ] `prepareFund` accepts a fee source that is not the payer
- [ ] The payer's authorization entry covers `fund` and the nested token transfer
- [ ] A test checks the signed entry for a `C...` payer
- [ ] The address table in the docs is updated

### Tech Stack

TypeScript, `authorizeEntry` from `@stellar/stellar-sdk`

---

## feat(example): fund a plan from an x402 payment

- Complexity: High
- Type: feature

### Summary

x402 settles one payer to one payee. Add an example server that receives one x402 payment for a job on testnet and then funds a
Cascade plan from it, so the job's sub-agents can claim their shares. Keep it in `examples/`; the library must not gain a dependency.

Affected files: `examples/`, `docs/guides/`.

### Acceptance Criteria

- [ ] The example runs on testnet with throwaway accounts
- [ ] The guide states who holds the money between the payment and the funding transaction
- [ ] A failed funding can be retried with `fundDurably` and never pays twice

### Tech Stack

TypeScript, Node.js, x402, Stellar testnet

---

## feat(example): sign a plan in a browser wallet

- Complexity: Medium
- Type: feature

### Summary

The `Signer` interface fits browser wallets but no example shows it. Add a small page that builds a plan, shows `summarizePlan` and
`previewFund`, and signs with a Stellar wallet. Note that `src/store.ts` and `src/plan.ts` import Node.js modules, so list what a
browser build needs.

Affected files: `examples/browser/`, `docs/guides/integrators.md`.

### Acceptance Criteria

- [ ] The page funds a plan on testnet through a wallet's own confirmation window
- [ ] No secret key is ever typed into the page
- [ ] Every Node.js import that a browser build must replace is listed in the guide

### Tech Stack

TypeScript, a Stellar wallet API, Vite or similar

---

## feat(example): index claims across plans

- Complexity: Medium
- Type: feature

### Summary

`getReceipts` reads one plan. Add an example that follows all events of one contract, stores them in a local file and prints
outstanding amounts per payer. It must resume from its last cursor after a restart.

Affected files: `examples/indexer.ts`, `docs/guides/integrators.md`.

### Acceptance Criteria

- [ ] Restarting the example neither skips nor repeats an event
- [ ] Unknown event versions are reported and skipped
- [ ] The totals agree with the contract's `outstanding()` for a contract that is indexed from its first ledger

### Tech Stack

TypeScript, Stellar RPC `getEvents`

---

## test(e2e): run the example against a local network

- Complexity: Medium
- Type: test

### Summary

The unit tests use a faked RPC. Add an opt-in test that starts a local Stellar network in a container, deploys the contract and runs
the three-agent flow.

Depends on: the contract repository's issue "deploy to a local network"

Affected files: `test/e2e/`, `package.json`, `.github/workflows/ci.yml`, `docs/developer/testing.md`.

### Acceptance Criteria

- [ ] `npm test` does not run it; a separate script does
- [ ] It checks the three balances and the receipts from `getReceipts`
- [ ] It runs in CI as its own job

### Tech Stack

TypeScript, vitest, `stellar container`, Docker

---

## docs(guide): choosing job ids and storing plans

- Complexity: Trivial
- Type: docs

### Summary

`deriveJobRef` hashes the job id you give it. If the id is easy to guess, anyone can test guesses against the public plan id. Write a
guide on choosing ids, what to store next to a plan, and what to do when two systems create a plan for the same job.

Affected files: `docs/guides/`, `docs/SUMMARY.md`.

### Acceptance Criteria

- [ ] The guide shows a good and a bad job id with the reason
- [ ] It explains `PLAN_CONFLICT` with an example
- [ ] It is linked from `docs/SUMMARY.md` and the integrators guide

### Tech Stack

Markdown
