# Payers and orchestrators

This guide is for the party that pays for a multi-agent job: an operator, a platform, or the orchestrator acting on the
operator's behalf. By the end you will have funded one plan that pays every service you chose, and you will know how to check
it, how to recover from a lost response, and what you cannot undo.

## Before you start

You need:

- A deployed Cascade contract and its `C...` id. The contract is bound to **one SEP-41 token** at deployment; check which
  with the contract's `token()` function (see the [contract integration guide](https://github.com/cascade889/cascade-contract/blob/main/docs/integration.md)).
  Everything you fund is denominated in that token.
- A Stellar account (`G...`) holding at least the plan total in that token, plus enough lumens for the transaction fee.
  The SDK uses the payer as the transaction source, so the payer must be a classic `G` account.
- A Stellar RPC URL for the network the contract is on, and that network's passphrase (for testnet,
  `Networks.TESTNET` from `@stellar/stellar-sdk`).
- A signer for the payer. For development a keypair is enough; for anything else use a wallet or key-management service
  behind the [`Signer`](../reference/client.md#signer) interface.
- Testnet or a local network. Cascade is unaudited and must not be used with real funds.

## Step 1: write down who may be paid (the registry)

The registry maps a service name to the address that should receive payment. It belongs to you, not to the agents:

```ts
const registry = {
  orchestrator: "G...",   // addresses you have verified out of band
  scraper: "G...",
  summarizer: "G...",
};
```

Addresses are normalized (trimmed, upper-cased) and must be valid `G` or `C` strkeys. `M...` and `W...` addresses are
rejected with `INVALID_ADDRESS`. A recipient that is a contract (`C...`) must be able to receive the token; for a classic
asset that is a trustline question for `G` recipients (see [Common mistakes](#common-mistakes)).

## Step 2: validate the call graph

The orchestrator reports which service called which. Treat it as a claim to be checked:

```ts
import { validateCallGraph } from "@cascade889/cascade-sdk";

const graph = validateCallGraph(
  {
    root: "orchestrator",
    edges: [
      { caller: "orchestrator", callee: "scraper" },
      { caller: "orchestrator", callee: "summarizer" },
    ],
  },
  registry,
);
```

This throws a `CascadeError` for any of: a duplicate edge (`DUPLICATE_EDGE`), a service missing from the registry
(`UNKNOWN_SERVICE`), a self call or cycle (`CYCLE`), or a service not reachable from the root (`UNKNOWN_NODE`). A service called
by several callers is allowed. If validation throws, do not pay: either the trace is wrong or your registry is missing a
service you intend to pay.

## Step 3: apply your policy

The policy is yours: basis points per service, totalling 10,000.

```ts
import { allocateWeights, sharesFromPolicy } from "@cascade889/cascade-sdk";

const total = 10_000_000n; // in the token's smallest unit
const allocations = allocateWeights(
  total,
  sharesFromPolicy(graph, { orchestrator: 5000n, scraper: 3000n, summarizer: 2000n }),
);
```

`sharesFromPolicy` refuses a service that is not in the validated graph (`UNKNOWN_NODE`), so the policy cannot pay a service
that did not take part in this job. `allocateWeights` floors each share and gives the leftover units to the largest remainders
(see [Concepts](../concepts.md#basis-point-allocation-allocateweights)). If you would rather state exact amounts, use
`allocateExact(total, [{ recipient, amount }])` instead.

Things to know about the numbers:

- Amounts are `bigint` in the token's smallest unit. A 7-decimal token with a total of `10_000_000n` is 1.0000000 tokens. The
  SDK does not know your token's decimals; you pass them to `summarizePlan` for display.
- The maximum is 16 recipients and the total must fit in `i128` (`I128_MAX`).
- A recipient that would receive zero is an error (`ZERO_PAYOUT`), not a silent skip. Raise the total, raise the weight, or
  drop it.

## Step 4: build the plan and read the summary

```ts
import { buildPlan, deriveJobRef, summarizePlan } from "@cascade889/cascade-sdk";

const plan = buildPlan({
  jobRef: deriveJobRef("invoice-42"), // any stable application job id
  payer: "G...",
  total,
  allocations,
});
console.log(summarizePlan(plan, 7)); // 7 = your token's decimals
```

`deriveJobRef` hashes your job id, so the id itself is not published on-chain. The plan id is
`sha256(payer || jobRef)`; reusing the same job id with the same payer collides with the earlier plan (`PlanExists`), so
use a fresh job id for each payment. Show the summary to whoever authorizes the payment: it lists the plan id, payer, total,
and every recipient with its amount in canonical order. The signature you are about to make covers exactly these values.

## Step 5: fund the plan

```ts
import { Networks } from "@stellar/stellar-sdk";
import { CascadeClient, fundWithReconciliation, rpcChain } from "@cascade889/cascade-sdk";

const client = new CascadeClient({
  rpcUrl: process.env.CASCADE_RPC_URL!,
  networkPassphrase: Networks.TESTNET,
  contractId: process.env.CASCADE_CONTRACT_ID!,
});

const result = await fundWithReconciliation(rpcChain(client, signer), plan);
console.log(result.funded, result.unclaimed.length); // true 3
```

`fundWithReconciliation` does this in a loop of at most three attempts (configurable with `maxAttempts`):

1. read the plan from the contract by simulation;
2. if it exists and equals your plan, return it as funded; if it exists with different contents, throw `PLAN_CONFLICT`;
3. otherwise prepare the `fund` transaction (which first checks that the RPC node's network passphrase matches your
   configuration), sign it with your signer, submit it and wait for confirmation;
4. if submission throws (a timeout, a lost response), go back to step 1 instead of retrying blindly.

So a lost response never funds twice. After the attempts are used it reads once more; if the plan is still absent it throws
`NOT_CONFIRMED` carrying the last error.

What the payer authorizes: the funding transaction invokes `fund(job_ref, payer, total, allocations)` and the token's
`transfer(payer, contract, total)`. Because the payer is the transaction source, the transaction signature authorizes both.
If any argument were different, the authorization would not cover it.

## Step 6: hand out the plan id

Recipients need `plan.planId` (64 hex characters) and the contract id to claim. Neither is secret. You can also claim for
them (see [Recipients and relayers](recipients.md)): the funds still go to the stored recipient.

## Step 7: monitor

Read the plan any time through the client, or compare with what you signed:

```ts
import { reconcile } from "@cascade889/cascade-sdk";

const onChain = await client.getPlan(plan.planId, payerAddress); // null if not funded
const status = reconcile(plan, onChain);
console.log(status.claimed, status.unclaimed);
```

The `claimed` and `unclaimed` lists tell you which services have collected. Unclaimed shares stay claimable and are not
returned to you. To keep their storage from being archived, anyone can call `extend_plan`; see
[Events and storage](../reference/events-and-storage.md).

## Common mistakes

| Mistake | Symptom | Fix |
|---|---|---|
| Registry address typo | Payment goes to the wrong account; nothing in the contract can undo it | Verify registry addresses out of band; there is no cancellation |
| Token mismatch | `fund` fails inside the token (insufficient balance) | Check `token()` and your balance in that token |
| Recipient lacks a trustline for a classic asset | `claim` reverts; the share stays claimable | The recipient adds the trustline, then claims |
| Weights do not total 10,000 | `INVALID_WEIGHTS` | Adjust the policy |
| Reusing a job id | `PlanExists` from the contract | Use a new job id |
| Passing the total in whole tokens | Plan is 10^7 times too small | Use the smallest unit; `summarizePlan` shows what you signed |
| `http://` RPC URL | Constructor throws `Cannot connect to insecure Soroban RPC server if allowHttp isn't set` | Use HTTPS, or `allowHttp: true` for a local node |
| Settling in a token that keeps a fee on transfer | `TokenMismatch` (error 10) | Such tokens are rejected by design; use a token that delivers the full amount |

## What you cannot do

- Cancel a plan or recover unclaimed funds. The contract has no cancel, refund, admin or upgrade function.
- Change a recipient or an amount after funding.
- Add recipients to an existing plan. Fund a second plan with a new job reference.

## Related

- [Troubleshooting](../troubleshooting.md)
- [Error reference](../reference/errors.md)
- [Threat model](../security/threat-model.md)
