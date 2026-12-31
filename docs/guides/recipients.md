# Recipients and relayers

This guide is for a service that was named in a plan and wants to collect its share, and for anyone who submits claims on a
recipient's behalf (a relayer, a platform, the payer itself).

## What you are guaranteed

When a plan is funded, the contract stores, for each recipient, the amount and a `claimed` flag. `claim(plan_id, recipient)`:

- pays exactly the stored amount to exactly the stored recipient, from the funds the contract holds for the plan;
- can be called by anyone, because the caller cannot change the destination or the amount;
- pays at most once: a second call fails with `AlreadyClaimed` (error 4);
- reverts completely if the token transfer fails, leaving the claim available;
- emits a `cascade_claimed` event with the plan id, recipient, amount and event version.

There is no deadline and no cancellation in this release: the share stays yours whether you claim it today or later, subject
only to keeping the plan's storage alive (see [Storage](#keeping-the-plan-alive)).

## What you need

- The contract id (`C...`) and the plan id (64 hex characters) from the payer.
- Your address exactly as the payer registered it. The contract matches by address equality.
- A Stellar account to pay the transaction fee. That is you or a relayer; it does not have to be the recipient.
- If the plan's token is a classic asset (including the Stellar Asset Contract for one) and you are a `G` account, a trustline
  to that asset, otherwise the token transfer fails.

## Step 1: check that you are in the plan

```ts
import { Networks } from "@stellar/stellar-sdk";
import { CascadeClient } from "@cascade889/cascade-sdk";

const client = new CascadeClient({ rpcUrl, networkPassphrase: Networks.TESTNET, contractId });
const plan = await client.getPlan(planId, myAddress); // null when nobody funded this id
const mine = plan?.allocations.find((a) => a.recipient === myAddress);
console.log(mine); // { recipient, amount, claimed }
```

`getPlan` reads confirmed state by simulation and needs a `source` account that exists on the network (it is only used to
build the simulated transaction; nothing is signed). It returns `null` when the plan does not exist, which is the contract's
`PlanNotFound` error. If `mine` is undefined you are not a recipient: a `claim` would fail with `NotRecipient` (error 3).

Compare `plan.payer`, `plan.total` and your `amount` with what you agreed. `plan.allocations` is in canonical address order.

## Step 2: claim

```ts
import { claimWithReconciliation, rpcClaimChain } from "@cascade889/cascade-sdk";

const paid = await claimWithReconciliation(rpcClaimChain(client, feePayerSigner), planId, myAddress);
console.log(paid); // { recipient, amount }
```

`feePayerSigner` signs the transaction envelope and pays the fee. It can be your own signer or a relayer's. The loop is:

1. read the plan; if it is missing, throw `NOT_CONFIRMED`; if the recipient is not in it, throw `INVALID_ADDRESS`;
2. if your share is already flagged claimed, return it (so a repeated call, or a call after a lost response, does not
   submit again);
3. otherwise prepare, sign and submit `claim`, and loop;
4. after `maxAttempts` (default 3) submissions without the flag turning true, throw `NOT_CONFIRMED`.

Because the destination is fixed by the plan, it is safe to let someone else submit your claim, and safe if two parties try at
once: one succeeds and the other sees `AlreadyClaimed` or finds the flag already set.

## Step 3: verify

The tokens arrive in your account as an ordinary token transfer. Check with your normal balance query for the token, or read
the plan again: your allocation now has `claimed: true`, and `plan.claimed` has grown by your amount. The contract's event
stream also contains `cascade_claimed` for your claim; decode it with `decodeEvent` (see
[Receipts and vectors](../reference/receipts-and-vectors.md)).

## Relayers

A relayer is any account that submits claims for others. It pays the network fee and receives nothing from the contract.
`prepareClaim(planId, recipient, source)` takes the fee-paying account as `source`. The contract call itself needs no
authorization, so the relayer needs no permission from the recipient. Fee cost at the 16-recipient cap on the test
environment's fee schedule is about 1.15 million stroops for a claim (see [Compatibility](../compatibility.md#measured-cost));
the figure on a live network will differ, and simulation gives the real value.

## Keeping the plan alive

Plans and the contract's own entries live in Soroban storage with a time to live. Every `fund`, `claim` and `get_plan` call
extends the plan entry to about 90 days when fewer than about 30 days remain. If nobody touches a plan for longer than that,
the entry can be archived. Anyone can call `extend_plan(plan_id)` to extend it, and an archived entry must be restored with the
standard restore operation before it can be used. The SDK does not issue restore transactions itself; if a simulation reports
that a restore is needed, restore the footprint first and then claim. The details, including one entry that `extend_plan`
does not extend, are in [Events and storage](../reference/events-and-storage.md).

## Common mistakes and troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `NOT_CONFIRMED: Plan ... is not funded` | Wrong plan id, wrong contract id, or the payer has not funded yet | Check both ids and the network; ask the payer for the funding transaction |
| `INVALID_ADDRESS: ... is not a recipient of plan ...` | The address you passed is not in the plan, or differs in kind (G vs C) from the registered one | Use the address in `plan.allocations` |
| Contract error 4 `AlreadyClaimed` | The share was paid (by you or a relayer) | Check your token balance and the plan; nothing to do |
| Contract error 3 `NotRecipient` | Address not in the plan | As above |
| Transaction fails inside the token | No trustline, or the token's own rules reject the transfer | Fix the cause (for example add the trustline) and claim again; the claim is still available |
| `NOT_CONFIRMED: Transaction ... ended as NOT_FOUND` | The transaction was not seen within the 60-second polling window | Run the claim again; it checks state first so it will not double-submit, and a late-landing transaction simply makes the share claimed |
| `NETWORK_MISMATCH` | The RPC node is on a different network than your configuration | Fix `rpcUrl` or `networkPassphrase` |

More cases: [Troubleshooting](../troubleshooting.md).
