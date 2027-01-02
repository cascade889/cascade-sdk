# Reconciliation

Module `src/transactions.ts` (loops and adapters) and `src/receipts.ts` (`reconcile`, `matchesPlan`). Reconciliation is the SDK's
answer to uncertain submissions: a network can accept a transaction and lose the response, so the only safe retry rule is to
read confirmed state first.

## Interfaces

```ts
interface PlanChain {
  getPlan(planId: string): Promise<OnChainPlan | null>;
  submitFund(plan: Plan): Promise<void>;   // may throw after the ledger applied the transaction
}

interface ClaimChain {
  getPlan(planId: string): Promise<OnChainPlan | null>;
  submitClaim(planId: string, recipient: string): Promise<void>;
}
```

The loops depend only on these interfaces. Implement them over a database, a queue or a fake in tests.

## Adapters

| Function | Returns | Behaviour |
|---|---|---|
| `rpcChain(client, signer)` | `PlanChain` | `getPlan` calls `client.getPlan(id, signer.publicKey)`; `submitFund` runs `client.prepareFund(plan)` then `client.signAndSubmit(tx, signer)` |
| `rpcClaimChain(client, signer)` | `ClaimChain` | `getPlan` as above; `submitClaim` runs `client.prepareClaim(planId, recipient, signer.publicKey)` then `signAndSubmit` |

For `rpcChain`, `signer.publicKey` must be the payer (the plan's payer is the transaction source). For `rpcClaimChain` the signer
is whoever pays the fee.

## `fundWithReconciliation(chain, plan, opts?)`

```ts
fundWithReconciliation(chain: PlanChain, plan: Plan, opts?: { maxAttempts?: number }): Promise<Reconciliation>
```

`maxAttempts` defaults to 3. For each attempt:

1. `reconcile(plan, await chain.getPlan(plan.planId))`. This throws `PLAN_CONFLICT` if the id exists with different contents.
2. If the result is `funded`, return it. No submission is made.
3. Otherwise `await chain.submitFund(plan)`. If it throws, the error is remembered and the loop continues. It does not retry
   immediately: the next iteration begins with a read.

After the last attempt it reads once more. If the plan is now confirmed it returns it; otherwise it throws `NOT_CONFIRMED`
(`Plan not confirmed after N attempts: <last error>`).

Trace for a chain that applies the funding and then throws twice (`lost = 2`), recorded by running the code:

```
getPlan -> null
submitFund
getPlan -> funded
applied: 1
```

The second `submitFund` never happens: the read after the first failure found the funded plan. Result:

```json
{ "planId": "68ff...ef41", "fingerprint": "94c7...2599", "funded": true, "claimed": [],
  "unclaimed": [ { "recipient": "G...", "amount": "50" }, ... ] }
```

## `claimWithReconciliation(chain, planId, recipient, opts?)`

```ts
claimWithReconciliation(chain: ClaimChain, planId: string, recipient: string, opts?: { maxAttempts?: number }):
  Promise<{ recipient: string; amount: bigint }>
```

For attempts `0..maxAttempts` (inclusive, so up to `maxAttempts` submissions and a final read):

1. Read the plan. `null`: throw `NOT_CONFIRMED` (`Plan <id> is not funded`).
2. Find the recipient's allocation. Missing: throw `INVALID_ADDRESS` (`<recipient> is not a recipient of plan <id>`). The recipient
   must be passed in normalized form (as it appears in the plan); the function compares strings exactly.
3. If the allocation is flagged `claimed`, return `{ recipient, amount }`: success, even when someone else paid it.
4. If this was the final read, stop; otherwise `submitClaim` (errors are remembered) and loop.

If it ends without the flag turning true, it throws `NOT_CONFIRMED` (`Claim not confirmed after N attempts: <last error>`).

Trace for a claim whose response is lost on the one submission:

```
getPlan claimed=false
submitClaim
getPlan claimed=true   -> { recipient: 'G...', amount: 50n }
```

## `reconcile(plan: Plan, onChain: OnChainPlan | null): Reconciliation`

```ts
interface Reconciliation {
  planId: string;
  fingerprint: string;                              // planFingerprint(plan)
  funded: boolean;
  claimed:   { recipient: string; amount: bigint }[];
  unclaimed: { recipient: string; amount: bigint }[];
}
```

- `onChain === null`: `{ funded: false, claimed: [], unclaimed: [] }`.
- On-chain plan equal to the signed plan (`matchesPlan`): `funded: true`, with allocations split by their `claimed` flag, in
  the on-chain (canonical) order.
- Anything else: throws `PLAN_CONFLICT` (`Plan <id> exists on-chain with different contents`).

## `matchesPlan(onChain: OnChainPlan, plan: Plan): boolean`

True only if payer and total are equal, the allocation counts are equal, and every allocation has the same recipient and amount at
the same index. Claim flags and the `claimed` total are ignored: a partly claimed plan still matches.

## Guarantees and limits

- **Exactly-once funding under lost responses**, provided `getPlan` returns confirmed state and the plan id is unique. The
  contract enforces uniqueness itself (`PlanExists`), so even a bug here cannot create a second funded plan.
- **Idempotent claims.** A claim on an already claimed share is not submitted, and if two parties race, the contract pays once.
- **In-process only.** These two loops keep nothing on disk. After a crash, a transaction that was sent but not yet confirmed is
  unknown to them. Use [`fundDurably` and `claimDurably`](durable.md) when the process may die between sending and confirming.
- **Trust in the read path.** `getPlan` through `rpcChain` is a simulation against the RPC node. A node that returns false state
  can mislead the loop.
- **Failures that are not transient.** If every attempt fails for a permanent reason (insufficient balance, wrong token), the loop
  spends its attempts and throws `NOT_CONFIRMED` with the last error text; read that text rather than raising `maxAttempts`.
- **Timing.** Each submission waits up to 60 seconds for confirmation, so three attempts can take over three minutes.
