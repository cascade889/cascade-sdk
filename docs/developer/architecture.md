# Architecture and repository layout

## Division of labour

| Concern | Lives in | Why there |
|---|---|---|
| Call-chain parsing, registry checks, allocation policy, rounding | SDK (off-chain) | Policy changes without redeploying; cheap to compute and test |
| Immutable storage of the approved plan, custody, exactly-once payout, events | Contract (on-chain) | These are the guarantees recipients rely on |
| Plan id derivation, canonical ordering | Both, kept in step by shared vectors | The contract must verify what the SDK computes |

The contract never parses a call trace and never computes shares. It re-validates the final list (count, ordering, positivity,
exact sum) so it does not have to trust the SDK.

## SDK layout

```
cascade-sdk/
  src/
    errors.ts        CascadeError and the CascadeErrorCode union
    address.ts       I128_MAX, normalizeAddress, addressBytes, compareAddresses, assertI128
    allocation.ts    Allocation, WeightedShare, allocateExact, allocateWeights, MAX_RECIPIENTS, TOTAL_BPS
    graph.ts         CallGraph, validateCallGraph, sharesFromPolicy
    plan.ts          Plan, deriveJobRef, derivePlanId, buildPlan, summarizePlan, planFingerprint
    receipts.ts      decodePlan, decodeEvent, matchesPlan, reconcile
    transactions.ts  CascadeClient, argument encoders, PlanChain/ClaimChain, reconciliation loops
    policy.ts        loadPolicy, assertMinimums
    store.ts         Intent, IntentStore, MemoryIntentStore, FileIntentStore
    durable.ts       fundDurably, claimDurably, rpcDurableChain
    vectors.ts       weightVectors, planIdVector, orderVector
    index.ts         re-exports everything above
  test/              vitest suites (see Testing)
  examples/three-agents.ts   testnet end-to-end example
  scripts/create-issues.sh   issue creation from docs/wave-issues.md
  docs/              this documentation (GitBook root, see .gitbook.yaml)
```

Dependency direction: `errors <- address <- allocation <- plan <- receipts <- transactions`, and `graph` depends on `address`
and the `WeightedShare` type. `policy` depends on `allocation` and `graph`, `store` only on `errors`, and `durable` on `store`,
`plan`, `receipts` and the types of `transactions`. There are no circular imports. `index.ts` is the only public entry point (`package.json`
`exports`); anything not re-exported there is private.

### Data flow in the SDK

1. `validateCallGraph` returns `ValidatedGraph { services, addresses }`.
2. `sharesFromPolicy` returns `WeightedShare[]`.
3. `allocateWeights` or `allocateExact` returns `Allocation[]` merged, checked and sorted canonically.
4. `buildPlan` re-runs `allocateExact` on the allocations (so hand-built plans are merged, sorted and checked too) and derives
   the plan id.
5. `fundArgs(plan)` encodes `fund`'s four arguments. `CascadeClient.prepareFund` simulates and assembles the transaction;
   `signAndSubmit` signs through the injected `Signer`, sends and polls.
6. `getPlan` simulates `get_plan` and `decodePlan` converts the result; `reconcile` compares it with the signed plan.

### Encoding notes

- `Allocation` is encoded as a Soroban map with keys sorted alphabetically (`amount`, then `recipient`), which is how the
  contract's `#[contracttype]` structs are represented.
- `job_ref` and `plan_id` are `BytesN<32>`: `nativeToScVal(Buffer, { type: "bytes" })`.
- Amounts are `i128` via `nativeToScVal(v, { type: "i128" })`.
- Addresses go through `new Address(a).toScVal()`.

## Contract layout

```
cascade-contract/
  src/lib.rs       #[contract] Cascade: __constructor, plan_id, fund, claim, get_plan, extend_plan, outstanding, token, max_recipients
  src/plan.rs      MAX_RECIPIENTS, Error, Allocation, AllocationStatus, Plan, validate()
  src/storage.rs   Key enum (Token, Outstanding, Plan(BytesN<32>)), TTL constants, getters/setters
  src/events.rs    EVENT_VERSION, Funded, Claimed
  tests/common/mod.rs   fixture: Stellar Asset Contract token + Cascade registered with it, helpers
  tests/funding.rs, claims.rs, token_behaviour.rs, wasm_cost.rs
  docs/            contract documentation (GitBook root, see .gitbook.yaml)
  scripts/create-issues.sh
```

The crate builds as `cdylib` (the contract) and `rlib` (so the tests can import types such as `Allocation`, `Error`, `Funded`).
The release profile optimizes for size (`opt-level = "z"`), keeps `overflow-checks = true`, uses `panic = "abort"`, LTO and a
single codegen unit; `release-with-logs` inherits it with debug assertions on.

### Contract control flow

`fund`: require payer auth, compute the plan id, reject if present, validate allocations, read the token balance, transfer
`total` from payer to the contract, read the balance again and require the delta to equal `total`, store the plan, add to
`Outstanding`, extend the instance TTL, emit `cascade_funded`, return the id.

`claim`: load the plan (`PlanNotFound`), find the recipient (`NotRecipient`), reject if flagged (`AlreadyClaimed`), flag the
share, add to `claimed`, store the plan, subtract from `Outstanding`, extend the instance TTL, transfer to the recipient, emit
`cascade_claimed`, return the amount. State is written before the external transfer; a failing transfer reverts the whole
call.

## Cross-repository contract

| Shared item | SDK side | Contract side | Check |
|---|---|---|---|
| Plan id `sha256(payer ScVal XDR \|\| job_ref)` | `derivePlanId` | `plan_id` | `planIdVector` / `plan_id_matches_sdk_vector` |
| Canonical order | `compareAddresses` (ScAddress XDR bytes) | Host `Address` ordering used by `plan::validate` | `orderVector` / `host_order_matches_sdk_order_vector` |
| Recipient cap 16 | `MAX_RECIPIENTS` | `MAX_RECIPIENTS` | `cap_accepted_and_one_more_rejected` and the SDK cap test |
| Struct encoding | `allocationToScVal`, `decodePlan` | `Allocation`, `Plan` | `test/receipts.test.ts` fixtures |
| Events | `decodeEvent` | `Funded`, `Claimed` | Receipt fixtures and the contract's event assertions |
| Error code 2 = `PlanNotFound` | `getPlan` matches `Error(Contract, #2)` | `Error::PlanNotFound = 2` | No cross-check; keep in step by hand |

## Design decisions worth knowing

- **Store the whole plan in one entry.** One persistent entry per plan holds payer, total, claimed and all allocations. A claim
  rewrites the whole entry (about 3 KB at 16 recipients). The cap of 16 keeps this inside limits (see the
  [cost page](https://github.com/cascade889/cascade-contract/blob/main/docs/cost.md)).
- **No deletion.** Plans are never removed, so the id stays occupied after the last claim and `PlanExists` keeps holding.
- **Anyone may claim.** Claims need no authorization because the destination and amount are fixed.
- **One token per deployment.** Set in the constructor, stored in instance storage, never changed.
- **Reconciliation over retries.** The SDK reads state before submitting, because simulation and polling are the only
  authoritative answers on a network that can lose responses.
