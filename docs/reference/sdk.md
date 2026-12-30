# SDK reference

```ts
validateCallGraph(graph: { root: string; edges: { caller: string; callee: string }[] }, registry): ValidatedGraph
sharesFromPolicy(graph: ValidatedGraph, policyBps: Record<string, bigint>): WeightedShare[]
allocateWeights(total: bigint, shares: WeightedShare[]): Allocation[]   // basis points, sum 10,000
allocateExact(total: bigint, items: Allocation[]): Allocation[]         // exact amounts, must sum to total
deriveJobRef(jobId: string): string                                      // 64 hex chars
derivePlanId(payer: string, jobRef: string): string
buildPlan({ jobRef, payer, total, allocations }): Plan
summarizePlan(plan: Plan, decimals = 7): string
planFingerprint(plan: Plan): string
```

`CascadeClient(config: { rpcUrl, networkPassphrase, contractId, allowHttp? })`

| Method | Purpose |
|---|---|
| `assertNetwork()` | Throws `NETWORK_MISMATCH` if the RPC node is on another network |
| `prepareFund(plan)` | Simulate and assemble the `fund` transaction; the payer is the source |
| `prepareClaim(planId, recipient, source)` | Assemble a `claim`; `source` pays the fee |
| `getPlan(planId, source)` | Confirmed state by simulation, or `null` |
| `signAndSubmit(tx, signer)` | Sign, send and poll until confirmed |

Reconciliation: `fundWithReconciliation(chain, plan, { maxAttempts })`, `claimWithReconciliation(chain, planId, recipient)`,
adapters `rpcChain` and `rpcClaimChain`, and `reconcile(plan, onChain)` which returns funded, claimed and unclaimed lists or
throws `PLAN_CONFLICT`. Receipts: `decodePlan`, `decodeEvent`, `matchesPlan`.

Amounts are `bigint` and checked against the `i128` range. Recipients are `G...` or `C...` addresses.
