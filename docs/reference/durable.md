# Durable funding and claiming

Modules `src/durable.ts` and `src/store.ts`. These functions fund a plan or settle a claim so that the process can die at any
point and be started again without sending a second transaction by mistake.

## Why this exists

`fundWithReconciliation` reads the chain before every attempt, which is enough while the process lives. If it dies just after
sending, the new process reads the chain, sees no plan yet, and signs again while the first transaction is still in flight. The
contract would reject the second funding with `PlanExists`, so no money moves twice, but the caller pays a fee for a failed
transaction and has to work out which one counted. Storing the hash before sending removes the question.

## The order of steps

```
read confirmed state ----- settled? ----> return the result
        |
        v
is a hash stored? -- yes --> look it up until it succeeds, fails or can no longer be included
        |                          |
        | no                       v
        |                    read confirmed state again
        v                          |
attempts left? <-------------------+
        |
        v
sign -> write { hash, expiresAt, attempts } to the store -> send -> start again from the top
```

| The process dies | What the next run finds |
|---|---|
| Before the store write | No hash. Nothing was sent, so it signs a new transaction |
| After the write, before sending | A hash the network has never seen. It waits for the expiry, then signs another |
| After sending, before the answer | The hash. It looks it up and returns the confirmed result |
| After confirmation, before the final store write | The settled plan on-chain. It returns at once |

A new transaction is signed only when the previous one failed or its expiry has passed. A lookup that cannot be answered proves
nothing, so in that case the function throws `NOT_CONFIRMED` rather than sign again.

## `fundDurably(chain, store, plan, opts?): Promise<Reconciliation>`

Run it again with the same plan and store after a restart. Errors:

| Code | When |
|---|---|
| `PLAN_CONFLICT` | The store or the chain holds a different plan under this plan id |
| `NOT_CONFIRMED` | Attempts are used up, the outcome cannot be looked up, or the transaction succeeded but the node serving reads does not show it yet. Running again is safe in every case |
| `STORE_ERROR` | The stored record is not readable |

## `claimDurably(chain, store, planId, recipient, opts?)`

Returns `{ recipient, amount }` once the share is paid, whoever submitted the claim. Throws `INVALID_ADDRESS` if the recipient is
not in the plan and `NOT_CONFIRMED` if the plan is not funded.

## `DurableOptions`

| Option | Default | Meaning |
|---|---|---|
| `maxAttempts` | 3 | Most transactions signed for one intent, counted across restarts |
| `pollIntervalMs` | 1000 | Pause between lookups |
| `expiryMarginSeconds` | 10 | Extra wait after a transaction's expiry, to allow for clock differences |
| `now`, `sleep` | system clock | Replaceable in tests |

## Intent stores

```ts
interface IntentStore {
  get(key: string): Promise<Intent | null>;
  put(intent: Intent): Promise<void>;   // must be durable when the promise resolves
}
```

| Store | Use |
|---|---|
| `MemoryIntentStore` | Tests, and callers that do not need to survive a restart |
| `FileIntentStore(directory)` | One JSON file per intent. Each write goes to a temporary file that is flushed to disk and renamed, so a crash leaves the old record or the new one. One process per directory: there is no locking |
| Your own | A database row per `key`. `put` must commit before it resolves, because the transaction is sent right after |

An `Intent` holds `key`, `kind`, `planId`, `recipient` (claims), `fingerprint` (funding), `status`, `attempts`, `hash` and
`expiresAt`. It holds no keys and no signed envelope, so a leaked store cannot be used to send anything.

## `rpcDurableChain(client, signer): DurableChain`

Builds the chain interface from a `CascadeClient` and a `Signer`. Supply your own `DurableChain` (`getPlan`, `signFund`,
`signClaim`, `send`, `lookup`) to test your code without a network; `test/durable.test.ts` has a complete fake ledger.

## Example

```ts
import {
  CascadeClient, FileIntentStore, claimDurably, fundDurably, rpcDurableChain,
} from "@cascade889/cascade-sdk";

const client = new CascadeClient({ rpcUrl, networkPassphrase, contractId });
const chain = rpcDurableChain(client, signer);
const store = new FileIntentStore("./cascade-intents");

await fundDurably(chain, store, plan);
for (const { recipient } of plan.allocations) await claimDurably(chain, store, plan.planId, recipient);
```
