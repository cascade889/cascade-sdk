# Integration guide

> This page covers the [cascade-contract](https://github.com/cascade889/cascade-contract) repository. File paths and commands on it refer to that repository.

How to call the contract from any client. The examples use the `stellar` CLI (stellar-cli 30 or later, matching soroban-sdk 30)
and mention the TypeScript SDK where it saves work. Argument names and types below come from the contract spec embedded in the
Wasm (`contractspecv0`) and were not run against a live network for this documentation; run them on testnet first.

Testnet and local networks only. The contract is unaudited.

## The ABI

| Function | Arguments (CLI flag names) | Returns |
|---|---|---|
| `plan_id` | `--payer <address>`, `--job_ref <bytes32 hex>` | `bytes32` |
| `fund` | `--job_ref <bytes32>`, `--payer <address>`, `--total <i128>`, `--allocations <vec<{amount, recipient}>>` | `bytes32` (plan id) |
| `claim` | `--plan_id <bytes32>`, `--recipient <address>` | `i128` (amount paid) |
| `get_plan` | `--plan_id <bytes32>` | `Plan` map |
| `get_share` | `--plan_id <bytes32> --recipient <address>` | `AllocationStatus` map |
| `extend_plan` | `--plan_id <bytes32>` | nothing |
| `outstanding`, `token`, `max_recipients` | none | `i128`, `address`, `u32` |

The CLI takes flag names from the contract's argument names, which use underscores (`--job_ref`, `--plan_id`).

## Setup

```sh
export STELLAR_NETWORK=testnet                         # or pass --network testnet to every command
stellar keys generate payer --network testnet --fund   # creates an identity in the CLI's keystore, outside this repository
export PAYER=$(stellar keys address payer)
export CASCADE_ID=C...                                  # your deployment, see Deployment
```

The key stays in the CLI's configuration, never in a repository. Never put real funds or mainnet keys here.

## 1. Choose a job reference

Any 32 bytes. One option that keeps your job id private is the SDK's `deriveJobRef("invoice-42")`, which is
`sha256("cascade:v1:invoice-42")`:

```sh
export JOB_REF=ccf3cfd5b910cf68eb379edbe12e76052db5de464659dc78266196557ebbe4ca
```

Use a different job reference for each payment: a `(payer, job_ref)` pair can be funded only once.

## 2. Compute and check the plan id

```sh
stellar contract invoke --id $CASCADE_ID --source-account payer -- plan_id --payer $PAYER --job_ref $JOB_REF
```

The result must equal the SDK's `derivePlanId(PAYER, JOB_REF)`, which is a good end-to-end check that your client builds the
same bytes as the contract. For the SDK's test payer `GBB2OLTRIQAXMLPWNNUME3P334TIFKXMT4SHJ3FEME7EESQPXL6TZAU6` and this job
reference, the plan id is `d56dbb7740ce9ccacd59ecccf23afe02d8f4b86c070783eb00be73d217b1e85c` (see the SDK's
[concepts page](../concepts.md)); for the shared vector payer and job
reference it is `8516ca937f7e37a1b972d1112befbb25ee0246560df2d5819314ad53fb044b6a`.

## 3. Build the allocations

Requirements: at most 16 entries, amounts greater than 0, strictly ascending canonical address order, sum equal to `total`, the
contract not among them. Canonical order is the order of the addresses' XDR bytes (see [Concepts](https://github.com/cascade889/cascade-contract/blob/main/docs/concepts.md#canonical-address-order)).

**Do not sort strkeys as strings.** Base32 puts the digits 2 to 7 after the letters in its alphabet but before them in ASCII, so
a string sort can differ from the byte order. Use the SDK (`allocateExact` / `allocateWeights` return canonical order) or your
language's address comparison on bytes.

Example allocation argument for total 10,000,000 across three recipients already in canonical order (`GA`, `GB`, `GC`
stand for your three addresses in canonical order):

```json
[
  {"recipient": "GA...", "amount": "3000000"},
  {"recipient": "GB...", "amount": "5000000"},
  {"recipient": "GC...", "amount": "2000000"}
]
```

Amounts are `i128`; pass them as strings in JSON to avoid precision loss in clients that parse numbers as floats.

## 4. Fund

```sh
stellar contract invoke --id $CASCADE_ID --source-account payer --network testnet -- \
  fund \
  --job_ref $JOB_REF \
  --payer $PAYER \
  --total 10000000 \
  --allocations '[{"recipient":"GA...","amount":"3000000"},{"recipient":"GB...","amount":"5000000"},{"recipient":"GC...","amount":"2000000"}]'
```

On success the CLI prints the plan id. What the payer signs: `fund(job_ref, payer, total, allocations)` with the token's
`transfer(payer, contract, total)` nested inside. The payer must be the account named by `--payer` and must hold at least `total`
of the contract's token (find it with `token`). On failure, the CLI prints the simulation error; match `Error(Contract, #N)` to
[Errors](https://github.com/cascade889/cascade-contract/blob/main/docs/errors.md).

Use `--send=no` to simulate without submitting (check `stellar contract invoke --help` in your version).

## 5. Read the plan

```sh
stellar contract invoke --id $CASCADE_ID --source-account payer -- get_plan --plan_id $PLAN_ID
```

Output is the `Plan` map: `allocations` (each with `amount`, `claimed`, `recipient`), `claimed`, `payer`, `total`. Read-only calls are
simulated and not submitted. `outstanding`:

```sh
stellar contract invoke --id $CASCADE_ID --source-account payer -- outstanding
```

## 6. Claim

Any funded account can submit it; the money goes to `--recipient`:

```sh
stellar contract invoke --id $CASCADE_ID --source-account relayer --network testnet -- \
  claim --plan_id $PLAN_ID --recipient GA...
```

Prints the amount paid. Repeating it fails with `Error(Contract, #4)` (`AlreadyClaimed`). A recipient not in the plan fails with
`#3`. If the token transfer fails (for example, a missing trustline) the call reverts and the share stays claimable.

## 7. Keep a plan alive

```sh
stellar contract invoke --id $CASCADE_ID --source-account anyone --network testnet -- extend_plan --plan_id $PLAN_ID
```

See [Storage and TTL](storage-and-ttl.md) for when this is needed and for what it does not cover.

## From JavaScript or TypeScript

The Cascade SDK builds the plan, encodes the arguments (`fundArgs`, `claimArgs`) and runs the reconciling submit loops. To use
only the encoders with your own transaction code:

```ts
import { Contract } from "@stellar/stellar-sdk";
import { fundArgs } from "@cascade889/cascade-sdk";
const operation = new Contract(contractId).call("fund", ...fundArgs(plan));
```

See the SDK's [integration guide](../guides/integrators.md).

## From another language

Any client that can build a Soroban `invokeHostFunction` works. Encode:

| Argument | ScVal |
|---|---|
| `job_ref`, `plan_id` | `Bytes` of exactly 32 bytes |
| `payer`, `recipient` | `Address` |
| `total`, `amount` | `I128` |
| `allocations` | `Vec` of `Map{ Symbol("amount") -> I128, Symbol("recipient") -> Address }` with the map keys in that sorted order |

Simulate first, let simulation compute the footprint and authorization, sign, send, and poll. Check your encoder with the
`plan_id` call (step 2) before funding anything.

## From another contract

Calling `claim`, `get_plan`, `get_share` and `extend_plan` from another contract needs no authorization. Calling `fund` from a contract means
that contract is the payer and must authorize both the `fund` call and the nested token transfer. This path is not covered by
this repository's tests.

## Verification checklist for an integration

- [ ] `plan_id` from your client equals the contract's `plan_id` for the same inputs.
- [ ] Allocations are canonical-ordered, merged, positive and sum to `total`.
- [ ] You show the payer the recipients and amounts before it signs.
- [ ] After funding, `get_plan` equals what you intended (the SDK's `reconcile` does this).
- [ ] You tolerate lost responses: read state before resubmitting.
- [ ] You decode events by contract id and first topic ([Events](https://github.com/cascade889/cascade-contract/blob/main/docs/events.md)).
- [ ] You plan for TTL extension and restoration ([Storage and TTL](storage-and-ttl.md)).
