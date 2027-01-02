# Integrators and developers

This guide is for developers who embed Cascade in an application: a platform that pays agents, a wallet or dashboard that shows
plans, a relayer service, or an indexer. It covers installation, configuration, signing, the shape of a complete integration,
testing without a network, reading chain data, and what the SDK leaves to you.

## Install

The package `@cascade889/cascade-sdk` (version 0.1.0) is not published to npm yet. Build from source:

```sh
git clone https://github.com/cascade889/cascade-sdk
cd cascade-sdk
npm ci
npm run build   # writes dist/ (index.js and .d.ts files)
```

The package is ESM only (`"type": "module"`, `exports` has one entry `.`), requires Node.js 20 or later and has one runtime
dependency, `@stellar/stellar-sdk` 17.5.0 (pinned exactly). Until it is published, depend on it by path or git URL and import
from `@cascade889/cascade-sdk`; inside this repository, scripts import from `./src/index.js`.

## Configuration

The library reads no environment variables. You pass a `CascadeConfig`:

| Field | Meaning |
|---|---|
| `rpcUrl` | Stellar RPC endpoint. You choose it; nothing is hard-coded |
| `networkPassphrase` | For example `Networks.TESTNET` (`Test SDF Network ; September 2015`). Must equal what the RPC node reports |
| `contractId` | The `C...` id of the deployed Cascade contract |
| `allowHttp` | `true` only for a local node served over plain HTTP. Default `false`: an `http://` URL makes the constructor throw |

`CASCADE_CONTRACT_ID`, `CASCADE_RPC_URL` and `CASCADE_HORIZON_URL` exist only for `examples/three-agents.ts`; see
[Configuration](../reference/configuration.md).

Every `prepareFund` and `prepareClaim` first calls `assertNetwork()`, which compares the node's passphrase with yours and throws
`NETWORK_MISMATCH` on a difference. This protects you from signing a testnet transaction against a mainnet endpoint (or the
reverse). `getPlan` does not call it; call `assertNetwork()` yourself at start-up if you only read.

## The signer

The SDK never touches secret keys. It asks your `Signer` to sign a transaction envelope:

```ts
import type { Signer } from "@cascade889/cascade-sdk";
import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";

// Development and tests only: the secret is in memory.
const signerFor = (kp: Keypair): Signer => ({
  publicKey: kp.publicKey(),
  async signTransaction(xdrB64, passphrase) {
    const tx = TransactionBuilder.fromXDR(xdrB64, passphrase);
    tx.sign(kp);
    return tx.toXDR();
  },
});
```

For production, implement the same two members over a wallet (a browser wallet kit), a hardware module, or a signing
service. `signTransaction` receives base64 XDR and must return the signed base64 XDR. The `publicKey` is used as the
transaction source for funding, and as the fee payer and simulation source for claims and reads.

## Anatomy of an integration

```
registry (yours) ─┐
call graph (agent)─┼─> validateCallGraph ─> sharesFromPolicy ─> allocateWeights ─> buildPlan ─> summarizePlan ─> [payer signs]
policy (yours) ───┘                                                                              │
                                                                                                 v
                                             fundWithReconciliation(rpcChain(client, signer), plan)
                                                                                                 v
                                             recipients: claimWithReconciliation(rpcClaimChain(client, signer), planId, recipient)
                                                                                                 v
                                             reconcile(plan, await client.getPlan(planId, source))    +   decodeEvent for the event stream
```

Build the plan in one place that has access to the trusted registry and policy, persist `plan.planId`, `plan.jobRef` and
`planFingerprint(plan)` in your own database, and let the funding step be the only code that holds a signer.

Persist before you submit. `fundDurably` and `claimDurably` do this for you: each signed transaction's hash and expiry go into
an `IntentStore` before the transaction is sent, so a process that dies at any point can be started again with the same plan and
store and will find the transaction it already sent.

```ts
import { FileIntentStore, fundDurably, rpcDurableChain } from "@cascade889/cascade-sdk";

const store = new FileIntentStore("./cascade-intents"); // one directory per process
await fundDurably(rpcDurableChain(client, signer), store, plan);
```

To keep intents in your own database, implement the two methods of `IntentStore`. See
[Durable funding and claiming](../reference/durable.md). The simpler `fundWithReconciliation` keeps its state in memory and
suits scripts and tests.

## Custom chains: `PlanChain` and `ClaimChain`

The reconciliation functions do not depend on `CascadeClient`. They take two small interfaces:

```ts
interface PlanChain  { getPlan(planId): Promise<OnChainPlan | null>; submitFund(plan): Promise<void>; }
interface ClaimChain { getPlan(planId): Promise<OnChainPlan | null>; submitClaim(planId, recipient): Promise<void>; }
```

`rpcChain(client, signer)` and `rpcClaimChain(client, signer)` adapt a `CascadeClient`. Write your own adapter when you need
a queue, a different signing flow (for example a payer that signs offline, with a relayer submitting) or extra logging.
`submitFund` may throw after the ledger has applied the transaction; that is the case the loop is designed for.

## Testing without a network

The repository's own tests use an in-memory chain. Do the same: implement `PlanChain` over a variable and make
`submitFund` apply the state and then throw to simulate a lost response (the [Quick start](../quick-start.md) shows this in 15
lines). `buildPlan`, the allocators, `fundArgs` and `claimArgs` need no network at all. `fundArgs(plan)` returns the four
`xdr.ScVal` arguments of `fund`, which you can feed to your own transaction builder.

Use the shared vectors (`weightVectors`, `planIdVector`, `orderVector`) in your own test suite when you re-implement any
part of this in another language; see [Receipts and vectors](../reference/receipts-and-vectors.md).

## Reading chain data

**Plan state.** `client.getPlan(planId, source)` simulates `get_plan` and decodes the result with `decodePlan`. `source` must be
an existing account. Contract error 2 (`PlanNotFound`) becomes `null`; any other simulation error throws `NOT_CONFIRMED`.

**Receipts of one plan.** `client.getReceipts(planId, { startLedger })` fetches the plan's `cascade_funded` and
`cascade_claimed` events, pages through the results and returns them in ledger order with ledger, time and transaction hash:

```ts
for (const r of await client.getReceipts(plan.planId, { startLedger })) {
  console.log(r.ledger, r.kind, r.txHash);
}
```

`startLedger` must lie inside the node's event retention window.

**Events of every plan.** An indexer fetches contract events itself and passes each event's topics and value to `decodeEvent`:

```ts
const res = await client.server.getEvents({
  startLedger,                     // a ledger within the RPC retention window
  filters: [{ type: "contract", contractIds: [contractId] }],
});
for (const e of res.events) {
  const ev = decodeEvent(e.topic, e.value); // null for events that are not Cascade's
  if (ev) console.log(ev.kind, ev.planId);
}
```

This snippet follows the `rpc.Server.getEvents` signature in `@stellar/stellar-sdk` 17.5.0 and was not run against a live
node for this documentation. Filter by your contract id as above: `decodeEvent` identifies events by their first topic only
and does not check which contract emitted them. Token events (`transfer`) from the settlement token appear in the same
transaction and decode to `null`.

**Balances.** The contract does not keep per-account balances. Use your normal token queries for payer and recipients, and
`outstanding()` for the contract-wide unclaimed total.

## Checklist for production readiness of an integration

- [ ] The registry is loaded from a source only the payer controls.
- [ ] The summary (`summarizePlan`) is shown to, and confirmed by, the party whose key signs.
- [ ] Job ids are unique per payment; the job id is stored next to the plan id.
- [ ] The signer is a wallet or key service, not a secret in an environment variable.
- [ ] `networkPassphrase` and `rpcUrl` come from the same configuration entry and are checked at start-up.
- [ ] Retries go through `fundDurably` and `claimDurably` with a store that survives a restart, not through a bare resubmission.
- [ ] You decided who restores or extends storage for plans that remain unclaimed (see
      [Events and storage](../reference/events-and-storage.md)).
- [ ] You know the [limitations](../limitations.md), in particular: no cancellation, 16 recipients, one token.

## What the SDK leaves to you

Fee strategy (it builds transactions with `BASE_FEE` as the inclusion fee and adds the simulated resource fee), fee bumping,
account funding, trustline setup for recipients, continuous event polling, and restoring archived entries.
See [Client reference](../reference/client.md) for what each method does and does not do.
