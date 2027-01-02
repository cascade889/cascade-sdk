# Contract reference

This page summarizes the Cascade contract interface from the SDK's point of view. The contract repository's documentation is the
authority and has more detail: [Contract reference](https://github.com/cascade889/cascade-contract/blob/main/docs/reference.md),
[Events](https://github.com/cascade889/cascade-contract/blob/main/docs/events.md),
[Storage and TTL](https://github.com/cascade889/cascade-contract/blob/main/docs/storage-and-ttl.md) and
[Integration guide](https://github.com/cascade889/cascade-contract/blob/main/docs/integration.md).

## ABI

Decoded from the `contractspecv0` section of the Wasm built from the current source (soroban-sdk 30.0.0):

| Function | Arguments | Returns | Authorization |
|---|---|---|---|
| `__constructor` | `token: Address` | nothing | Runs once at deployment |
| `plan_id` | `payer: Address`, `job_ref: BytesN<32>` | `BytesN<32>` | None |
| `fund` | `job_ref: BytesN<32>`, `payer: Address`, `total: i128`, `allocations: Vec<Allocation>` | `Result<BytesN<32>, Error>` | `payer` must authorize these exact arguments |
| `claim` | `plan_id: BytesN<32>`, `recipient: Address` | `Result<i128, Error>` (the amount paid) | None |
| `get_plan` | `plan_id: BytesN<32>` | `Result<Plan, Error>` | None |
| `get_share` | `plan_id: BytesN<32>`, `recipient: Address` | `Result<AllocationStatus, Error>` | None |
| `extend_plan` | `plan_id: BytesN<32>` | `Result<(), Error>` | None |
| `outstanding` | none | `i128` | None |
| `token` | none | `Address` | None |
| `max_recipients` | none | `u32` (16) | None |

Types:

```
Allocation        { amount: i128, recipient: Address }
AllocationStatus  { amount: i128, claimed: bool, recipient: Address }
Plan              { allocations: Vec<AllocationStatus>, claimed: i128, payer: Address, total: i128 }
Error             u32 enum, codes 1..13 (see Errors)
```

Fields of structs are encoded as maps with alphabetically sorted symbol keys, which is why the SDK writes `amount` before
`recipient`.

## How the SDK maps to the ABI

| SDK | Contract call |
|---|---|
| `fundArgs(plan)` | arguments of `fund` |
| `claimArgs(planId, recipient)` | arguments of `claim` |
| `CascadeClient.prepareFund` / `prepareClaim` | `fund` / `claim` transactions |
| `CascadeClient.getPlan` | simulates `get_plan` |
| `derivePlanId` | local equivalent of `plan_id` |
| `get_share`, `extend_plan`, `outstanding`, `token`, `max_recipients` | not wrapped; call through your own invocation (see the integration guide) |

## Behaviour summary

- `fund` pulls `total` from `payer` with a `transfer(payer, contract, total)` of the deployment's token, requires the contract's
  balance to grow by exactly `total`, stores the plan, increments `outstanding`, emits `cascade_funded` and returns the plan id.
- `claim` marks the share claimed, decrements `outstanding`, transfers the stored amount to the stored recipient, emits
  `cascade_claimed` and returns the amount. Any account may submit it.
- `get_plan` returns the plan and extends the plan's TTL as a side effect.
- `get_share` returns one recipient's amount and claimed flag, and extends the plan's TTL the same way.
- `extend_plan` extends the TTL of the plan, the `Outstanding` entry and the contract instance.

## Errors

Codes 1 to 13; the full table with causes and fixes is on [Errors](errors.md#contract-errors):

`PlanExists` 1, `PlanNotFound` 2, `NotRecipient` 3, `AlreadyClaimed` 4, `EmptyPlan` 5, `TooManyRecipients` 6, `InvalidAmount` 7,
`NotSorted` 8, `SumMismatch` 9, `TokenMismatch` 10, `Overflow` 11, `InvalidRecipient` 12, `NotInitialized` 13.

## Limits

| Limit | Value | Source |
|---|---|---|
| Recipients per plan | 16 | `MAX_RECIPIENTS` in `src/plan.rs`; `max_recipients()` |
| Amount range | `1 .. i128::MAX` per allocation; sum must equal `total` | `plan::validate` |
| Settlement tokens | exactly one per deployment | constructor |
| Wasm size | 10,678 bytes in the recorded build | cost test output |
