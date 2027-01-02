# Errors

Cascade has two error spaces: errors thrown by the SDK (`CascadeError`, with a string `code`) and errors returned by the
contract (numeric codes 1 to 13). They are related: the SDK pre-checks most of what the contract checks, so contract errors
usually appear only when you bypass the SDK or when state changed between your read and your submission.

## SDK errors

```ts
class CascadeError extends Error {
  readonly code: CascadeErrorCode;
  // name === "CascadeError"
}
```

Branch on `error.code`, not on the message. Messages include the offending value and are meant for humans.

| Code | Thrown by | Cause | Fix |
|---|---|---|---|
| `CYCLE` | `validateCallGraph` | A cycle or self call in the graph (including an unreachable cycle) | Correct the trace; services cannot call themselves transitively |
| `DUPLICATE_EDGE` | `validateCallGraph` | The same `(caller, callee)` pair listed twice | Deduplicate edges at the source |
| `UNKNOWN_SERVICE` | `validateCallGraph` | A service in the graph is not in the registry | Add it to your registry if you intend to pay it, or reject the trace |
| `UNKNOWN_NODE` | `validateCallGraph`, `sharesFromPolicy` | A service is not reachable from the root; or the policy pays a service outside the validated graph | Fix the graph or the policy |
| `INVALID_ADDRESS` | `normalizeAddress` and everything that calls it; `prepareFund`; `claimWithReconciliation` | Not a valid `G`/`C` strkey (including `M...` and `W...`); the Cascade contract listed as a recipient; the claimant is not in the plan | Use valid addresses; remove the contract from recipients |
| `INVALID_PLAN` | `derivePlanId`, `buildPlan` | `jobRef` is not 64 lowercase hex characters | Use `deriveJobRef` or lowercase hex of 32 bytes |
| `INVALID_AMOUNT` | `assertI128`, `allocateExact`, `allocateWeights`, `buildPlan` | Total not positive or outside `i128`; negative amount; no recipients | Use positive `bigint` amounts within `I128_MAX`; include at least one recipient |
| `INVALID_WEIGHTS` | `allocateWeights` | Negative weight, or weights not totalling 10,000 bps | Adjust the policy |
| `TOO_MANY_RECIPIENTS` | `allocateExact`, `allocateWeights` | More than 16 recipients after merging | Group services or split into several plans |
| `ZERO_PAYOUT` | `allocateExact`, `allocateWeights` | A recipient would receive 0 units | Raise the total, raise its weight, or drop it |
| `SUM_MISMATCH` | `allocateExact`, `buildPlan` | Allocations do not sum to the total | Correct the amounts |
| `NETWORK_MISMATCH` | `CascadeClient.assertNetwork` | The RPC node's passphrase differs from the configured one | Point `rpcUrl` and `networkPassphrase` at the same network |
| `PLAN_CONFLICT` | `reconcile`, and so every funding flow; `fundDurably` when the store holds another plan under the same key | A plan with this id exists with different contents | Do not retry. Investigate: another payer cannot cause this, so the payer funded a different plan under the same job reference. Use a new job reference |
| `SIMULATION_FAILED` | `previewFund` | The RPC node could not simulate the funding transaction | Read the message: it carries the host error, for example `Error(Contract, #1)` for a plan that is already funded |
| `INVALID_POLICY` | `loadPolicy` | The policy document is malformed, its basis points do not total 10,000, or it names a service twice or one you do not know | Fix every field listed in the message; each problem has its path, such as `$.services[1].bps` |
| `BELOW_MINIMUM` | `assertMinimums` | A service would receive less than the policy's `minAmount` | Raise the total or change the policy |
| `STORE_ERROR` | `FileIntentStore` | An intent record cannot be read, or its key has characters that are not allowed | Inspect the file named in the message before you run again. The SDK stops here because guessing could send a second transaction |
| `NOT_CONFIRMED` | `getPlan`, `sign`, `send`, `signAndSubmit`, the reconciliation loops, `fundDurably`, `claimDurably` | A read or submission could not be confirmed: simulation failed, submission rejected, transaction `FAILED` or `NOT_FOUND`, plan not funded, attempts exhausted | Read the message and the plan state before retrying; see [Troubleshooting](../troubleshooting.md) |

`CascadeError` is only raised by the SDK's own checks. Errors from the network layer (for example a failed `fetch`, RPC errors
and the `simulation incorrect:` error from `prepareTransaction`) are ordinary `Error` instances.

## Contract errors

The contract returns `Result<_, Error>`; on failure the host reports `Error(Contract, #<code>)`. The numbers are part of the public
interface and never change.

| Code | Name | Raised by | Cause | Fix |
|---|---|---|---|---|
| 1 | `PlanExists` | `fund` | This `(payer, job_ref)` was already funded (even if fully claimed) | Use a new job reference. If you are retrying a lost response, read the plan first |
| 2 | `PlanNotFound` | `claim`, `get_plan`, `extend_plan` | No plan with this id | Check the plan id, the contract id and the network; confirm funding |
| 3 | `NotRecipient` | `claim` | The address has no share in the plan | Use the address registered in the plan |
| 4 | `AlreadyClaimed` | `claim` | The share was already paid | Nothing to do; check the balance |
| 5 | `EmptyPlan` | `fund` | No allocations | Include at least one |
| 6 | `TooManyRecipients` | `fund` | More than 16 allocations | Reduce to at most 16 |
| 7 | `InvalidAmount` | `fund` | An allocation amount is zero or negative | Use positive amounts |
| 8 | `NotSorted` | `fund` | Allocations are not strictly ascending in canonical address order, or an address repeats | Use the SDK's output, which is sorted and merged |
| 9 | `SumMismatch` | `fund` | The amounts do not sum to `total` | Correct the total or the amounts |
| 10 | `TokenMismatch` | `fund` | The contract's balance did not grow by `total` (a fee-on-transfer token) | Use a token that delivers the full amount |
| 11 | `Overflow` | `fund`, `claim` | Integer overflow while summing | Use realistic amounts; the sum of amounts must fit `i128` |
| 12 | `InvalidRecipient` | `fund` | The Cascade contract itself is a recipient | Remove it |
| 13 | `NotInitialized` | any function that reads the token (`fund`, `claim`, `token`) | No token stored: the contract was deployed without running its constructor | Redeploy. A normal deployment cannot reach this state |

Order of checks in `fund`: payer authorization, then `PlanExists`, then in `validate` the count (`EmptyPlan`,
`TooManyRecipients`), then per entry in order `InvalidRecipient`, `InvalidAmount`, `NotSorted`, `Overflow`, then `SumMismatch`,
then the token transfer and `TokenMismatch`. When several problems exist, the first in this order is reported.

### Failures that are not contract errors

If the token itself fails (insufficient balance, missing trustline, not authorized, frozen), the token contract's own error or
panic aborts the call. The diagnostic can show `Error(Contract, #N)` with a number that belongs to the **token**, not to Cascade:
codes are scoped to the contract that raised them. Check which contract id the diagnostic names. A failed `claim` leaves the claim
available.

Missing or invalid authorization appears as an authorization error from the host (`Error(Auth, ...)`), not as one of the codes
above.

## Mapping between SDK pre-checks and contract errors

| SDK check | Equivalent contract error |
|---|---|
| `allocateExact` empty list | `EmptyPlan` (5) |
| `TOO_MANY_RECIPIENTS` | `TooManyRecipients` (6) |
| `ZERO_PAYOUT`, negative amount | `InvalidAmount` (7) |
| Canonical sort and merge | `NotSorted` (8) |
| `SUM_MISMATCH` | `SumMismatch` (9) |
| `prepareFund` contract-as-recipient check | `InvalidRecipient` (12) |
| `reconcile` finding the plan already on-chain | `PlanExists` (1) |
