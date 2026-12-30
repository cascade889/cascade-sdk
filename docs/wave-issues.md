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

## feat(reconcile): durable reconciliation store

- Complexity: High
- Type: feature

### Summary

`fundWithReconciliation` and `claimWithReconciliation` check on-chain state before each attempt, but the intent (plan,
attempts, last transaction hash) lives only in memory. Add a small `IntentStore` interface with a file-backed
implementation so a process that dies after sending can resume and find the confirmed result instead of sending again.
Hash lookups use `server.getTransaction`.

Affected files: `src/transactions.ts`, `src/store.ts` (new), `src/index.ts`, `test/reconcile.test.ts`.

### Acceptance Criteria

- [ ] An interface and a file-backed store that records intent before sending and the hash after
- [ ] A test restarts the flow after a simulated crash and ends with one funded plan
- [ ] A test with a lost response for each of `fund` and `claim` shows one result per recipient
- [ ] README documents the store

### Tech Stack

TypeScript, vitest, `@stellar/stellar-sdk` rpc

---

## feat(events): decode funding and claim events from RPC

- Complexity: Medium
- Type: feature

### Summary

`decodeEvent` decodes one event. Add `CascadeClient.getReceipts(planId, { startLedger })` that calls `getEvents` with the
contract and plan id topic filters, decodes the results and returns funded and claimed receipts with ledger and hash,
paging through results.

Affected files: `src/transactions.ts`, `src/receipts.ts`, `test/receipts.test.ts`.

### Acceptance Criteria

- [ ] Receipts for a plan are returned in ledger order
- [ ] Paging is covered by a test with a faked RPC
- [ ] Unknown event versions are skipped without throwing, with a test

### Tech Stack

TypeScript, Stellar RPC `getEvents`

---

## feat(address): accept muxed addresses for payers and relayers

- Complexity: Medium
- Type: feature

### Summary

Fee-paying relayers may use `M...` accounts. Accept `M...` as a transaction source in `prepareClaim` (the contract still
takes a `G...` or `C...` recipient) and document how recipients are validated. Protocol 30 `W...` addresses must fail with
a clear message.

Affected files: `src/address.ts`, `src/transactions.ts`, `test/network.test.ts`.

### Acceptance Criteria

- [ ] `prepareClaim` works with an `M...` source in a test
- [ ] `W...` recipients return `INVALID_ADDRESS` with a message naming CAP-0084
- [ ] README limitations updated

### Tech Stack

TypeScript, `StrKey` from `@stellar/stellar-sdk`

---

## feat(allocation): policy files

- Complexity: Medium
- Type: feature

### Summary

Add `loadPolicy(json)` that validates a policy document (service names, basis points, optional minimum amount per service),
returns the record `sharesFromPolicy` takes, and reports every problem with the path of the field.

Affected files: `src/policy.ts` (new), `src/index.ts`, `test/policy.test.ts`.

### Acceptance Criteria

- [ ] Weights that do not total 10,000 bps are reported with the sum
- [ ] Duplicate and unknown service names are reported
- [ ] A fixture policy for the three-agent example lives under `test/fixtures/`

### Tech Stack

TypeScript, vitest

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

TypeScript, vitest, fast-check

---

## docs(example): walkthrough with expected balances

- Complexity: Trivial
- Type: docs

### Summary

Add `docs/guides/three-agent-demo.md` that walks through `examples/three-agents.ts` step by step, with the expected balances
before funding, after funding and after each claim for a 1 XLM plan, and how to deploy the contract it needs.

Affected files: `docs/guides/three-agent-demo.md`, `docs/SUMMARY.md`.

### Acceptance Criteria

- [ ] A table of balances after each step
- [ ] The commands from a clean checkout
- [ ] Linked from `docs/SUMMARY.md`

### Tech Stack

Markdown, GitBook

---

## feat(client): fee and resource preview before signing

- Complexity: Trivial
- Type: feature

### Summary

`summarizePlan` shows totals. Add `CascadeClient.previewFund(plan)` returning the simulated resource fee and the instruction
count so the signer sees the cost before approving.

Affected files: `src/transactions.ts`, `test/`.

### Acceptance Criteria

- [ ] Returns `minResourceFee` and instructions from simulation
- [ ] A simulation error maps to a `CascadeError`
- [ ] Covered by a test with a faked RPC

### Tech Stack

TypeScript, Stellar RPC `simulateTransaction`
