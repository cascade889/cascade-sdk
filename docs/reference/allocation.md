# Allocation and addresses

Modules `src/allocation.ts` and `src/address.ts`. (The call-graph functions are on [Call graph](graph.md).)

## Constants and types

```ts
const MAX_RECIPIENTS = 16;      // mirrors the contract's MAX_RECIPIENTS
const TOTAL_BPS = 10_000n;      // weights must total this

interface Allocation { recipient: string; amount: bigint }
interface WeightedShare { recipient: string; weightBps: bigint }   // non-negative; shares must total 10,000
```

## `allocateExact(total: bigint, items: Allocation[]): Allocation[]`

Use when you already know exact amounts.

Steps and failures, in order:

1. `total` must be within `0..I128_MAX` (`INVALID_AMOUNT`: `total is outside the contract's i128 range`) and strictly positive
   (`INVALID_AMOUNT`: `total must be positive`).
2. Any negative amount throws `INVALID_AMOUNT` (`amounts must not be negative`). Each recipient is normalized (`INVALID_ADDRESS`
   if invalid) and amounts for the same recipient are **summed**.
3. Each merged amount must be within the `i128` range.
4. The result must have at least one entry (`INVALID_AMOUNT`: `Plan has no recipients`), at most 16
   (`TOO_MANY_RECIPIENTS`: `At most 16 recipients, got N`), no zero amount (`ZERO_PAYOUT`), and sum exactly to `total`
   (`SUM_MISMATCH`: `Allocations sum to X, expected Y`).
5. Returns the entries sorted by canonical address order.

Example: `allocateExact(30n, [R2:10, R1:5, r1(lower case):15])` returns `[R1: 20, R2: 10]`.

## `allocateWeights(total: bigint, shares: WeightedShare[]): Allocation[]`

Use when the payer's policy is in basis points.

1. `total` is checked as above.
2. A negative weight throws `INVALID_WEIGHTS` (`weights must not be negative`). Weights of the same recipient are merged. The
   sum over all inputs must equal 10,000, otherwise `INVALID_WEIGHTS` (`weights total X bps, expected 10000`).
3. Recipients with a merged weight of 0 are dropped from the plan.
4. For each remaining recipient: `amount = floor(total * weight / 10000)` and `rem = (total * weight) mod 10000`, computed in
   `bigint`.
5. `leftover = total - sum(amounts)`. Recipients are ranked by `rem` descending, ties by canonical address order ascending, and
   the first `leftover` of them get one extra unit. (`leftover` is always smaller than the number of recipients, so each
   recipient gets at most one.)
6. The shared finishing checks run: non-empty, at most 16, no zero amount, exact sum, canonical sort.

Worked outputs (from running the code) are in [Concepts](../concepts.md#basis-point-allocation-allocateweights). For
instance, total 100 with weights 3334 / 3333 / 3333 gives 34 / 33 / 33, and total 3 split 5000 / 5000 gives 2 / 1, with the
extra unit on the canonically first address.

Properties guaranteed by the tests and the construction:

- **Conservation:** the amounts sum exactly to `total`.
- **Determinism:** reordering `shares` or splitting a recipient's weight into several entries does not change the result.
- **Canonical order:** output is ascending by address bytes, as the contract requires.
- **Range:** totals up to `I128_MAX` work; `I128_MAX + 1` throws `INVALID_AMOUNT`.

Errors specific to this function: `INVALID_WEIGHTS`. Shared: `INVALID_AMOUNT`, `INVALID_ADDRESS`, `TOO_MANY_RECIPIENTS`,
`ZERO_PAYOUT`, `SUM_MISMATCH` (cannot occur for weights, because the leftover assignment guarantees the sum).

## Addresses and ranges

```ts
const I128_MAX = (1n << 127n) - 1n;
normalizeAddress(input: string): string
addressBytes(address: string): Buffer
compareAddresses(a: string, b: string): number
assertI128(amount: bigint, what = "amount"): void
```

| Function | Behaviour |
|---|---|
| `normalizeAddress` | Trims whitespace, upper-cases, and accepts only valid ed25519 public keys (`G...`) and contract ids (`C...`). Anything else throws `INVALID_ADDRESS`. The message for `M...` tells you to use the base `G...` account, and the one for `W...` names CAP-0084 |
| `addressBytes` | XDR bytes of the address as an `ScVal`: 44 bytes for `G`, 40 for `C`. This is the sort key and the preimage part of the plan id |
| `compareAddresses` | `Buffer.compare` over `addressBytes`; negative if `a` sorts first. Use it as the comparator for `Array.prototype.sort` |
| `assertI128` | Throws `INVALID_AMOUNT` (`<what> is outside the contract's i128 range`) if `amount < 0` or `amount > I128_MAX` |

`addressBytes` and `compareAddresses` expect already valid strkeys; they do not normalize. Pass them output of
`normalizeAddress` (the allocators and `buildPlan` already do).

## Notes and limits

- The cap of 16 is the contract's (`MAX_RECIPIENTS` in `src/plan.rs`), kept in step by hand and by the cap tests on both sides.
- `allocateExact` sorts its result in place after validation; the input array is not modified, and a new array is returned.
- The SDK does not know your token's decimals. `weightBps` is a ratio, so it works for any decimals.
