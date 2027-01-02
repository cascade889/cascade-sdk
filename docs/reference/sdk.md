# SDK reference: overview

The package `@cascade889/cascade-sdk` re-exports eleven modules from `src/index.ts`. This page lists every export; the linked
pages give signatures, behaviour, errors and examples.

Conventions used throughout:

- **Addresses** are Stellar strkeys: `G...` (account) or `C...` (contract). Input is trimmed and upper-cased by
  `normalizeAddress`; outputs are always the normalized form.
- **Amounts** are `bigint` in the token's smallest unit and must lie in `0..I128_MAX` (`2^127 - 1`).
- **Identifiers** (`jobRef`, `planId`) are 64 lowercase hex characters (32 bytes).
- **Errors** thrown by the SDK's own validation are `CascadeError` with a `code`; see [SDK errors](errors.md). Errors from the
  network layer (`@stellar/stellar-sdk`) propagate unchanged unless noted.
- The package is ESM only and requires Node.js 20 or later.

## Export index

| Export | Kind | Module | Reference |
|---|---|---|---|
| `CascadeErrorCode` | type | `errors.ts` | [Errors](errors.md) |
| `CascadeError` | class | `errors.ts` | [Errors](errors.md) |
| `I128_MAX` | const | `address.ts` | [Allocation and addresses](allocation.md#addresses-and-ranges) |
| `normalizeAddress` | function | `address.ts` | [Allocation and addresses](allocation.md#addresses-and-ranges) |
| `addressBytes` | function | `address.ts` | [Allocation and addresses](allocation.md#addresses-and-ranges) |
| `compareAddresses` | function | `address.ts` | [Allocation and addresses](allocation.md#addresses-and-ranges) |
| `assertI128` | function | `address.ts` | [Allocation and addresses](allocation.md#addresses-and-ranges) |
| `CallEdge`, `CallGraph`, `ServiceRegistry`, `ValidatedGraph` | types | `graph.ts` | [Call graph](graph.md) |
| `validateCallGraph` | function | `graph.ts` | [Call graph](graph.md) |
| `sharesFromPolicy` | function | `graph.ts` | [Call graph](graph.md) |
| `MAX_RECIPIENTS`, `TOTAL_BPS` | consts | `allocation.ts` | [Allocation and addresses](allocation.md) |
| `Allocation`, `WeightedShare` | types | `allocation.ts` | [Allocation and addresses](allocation.md) |
| `allocateExact`, `allocateWeights` | functions | `allocation.ts` | [Allocation and addresses](allocation.md) |
| `PolicyDocument`, `LoadedPolicy` | types | `policy.ts` | [Policy files](policy.md) |
| `loadPolicy`, `assertMinimums` | functions | `policy.ts` | [Policy files](policy.md) |
| `Plan` | type | `plan.ts` | [Plans](plan.md) |
| `deriveJobRef`, `derivePlanId`, `buildPlan`, `summarizePlan`, `planFingerprint` | functions | `plan.ts` | [Plans](plan.md) |
| `OnChainAllocation`, `OnChainPlan`, `CascadeEvent`, `CascadeReceipt`, `Reconciliation` | types | `receipts.ts` | [Receipts and vectors](receipts-and-vectors.md) |
| `decodePlan`, `decodeEvent`, `matchesPlan`, `reconcile` | functions | `receipts.ts` | [Receipts and vectors](receipts-and-vectors.md), [Reconciliation](reconciliation.md) |
| `SUPPORTED_EVENT_VERSION` | const | `receipts.ts` | [Receipts and vectors](receipts-and-vectors.md) |
| `Signer`, `CascadeConfig`, `SignedTransaction`, `FundPreview` | types | `transactions.ts` | [Client](client.md) |
| `allocationToScVal`, `fundArgs`, `claimArgs` | functions | `transactions.ts` | [Client](client.md#argument-encoders) |
| `CascadeClient` | class | `transactions.ts` | [Client](client.md) |
| `PlanChain`, `ClaimChain` | types | `transactions.ts` | [Reconciliation](reconciliation.md) |
| `rpcChain`, `rpcClaimChain` | functions | `transactions.ts` | [Reconciliation](reconciliation.md) |
| `fundWithReconciliation`, `claimWithReconciliation` | functions | `transactions.ts` | [Reconciliation](reconciliation.md) |
| `Intent`, `IntentStore` | types | `store.ts` | [Durable funding](durable.md#intent-stores) |
| `MemoryIntentStore`, `FileIntentStore` | classes | `store.ts` | [Durable funding](durable.md#intent-stores) |
| `DurableChain`, `DurableOptions`, `TransactionOutcome` | types | `durable.ts` | [Durable funding](durable.md) |
| `rpcDurableChain`, `fundDurably`, `claimDurably` | functions | `durable.ts` | [Durable funding](durable.md) |
| `WeightVector`, `weightVectors`, `planIdVector`, `orderVector` | type, consts | `vectors.ts` | [Receipts and vectors](receipts-and-vectors.md#shared-test-vectors) |

## Typical call order

```ts
validateCallGraph(graph, registry)           // -> ValidatedGraph
loadPolicy(json, { services })                // -> { weights, minAmounts }
sharesFromPolicy(validated, weights)         // -> WeightedShare[]
allocateWeights(total, shares)               // -> Allocation[]   (or allocateExact)
buildPlan({ jobRef, payer, total, allocations })   // -> Plan
summarizePlan(plan, decimals)                // -> string for the signer
client.previewFund(plan)                     // -> { minResourceFee, totalFee, instructions }
fundDurably(rpcDurableChain(client, signer), store, plan)        // -> Reconciliation   (or fundWithReconciliation)
claimDurably(rpcDurableChain(client, signer), store, plan.planId, recipient)   // -> { recipient, amount }
client.getReceipts(plan.planId, { startLedger })                 // -> CascadeReceipt[]
```

## Related references

- [Contract reference](contract.md): the on-chain ABI the client encodes against.
- [Events and storage](events-and-storage.md): what `decodeEvent` and `decodePlan` read.
- [Configuration](configuration.md): `CascadeConfig` and environment variables.
