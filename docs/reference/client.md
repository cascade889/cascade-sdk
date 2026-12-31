# Client and transactions

Module `src/transactions.ts`: configuration, the signer interface, argument encoders and `CascadeClient`. The reconciliation
loops in the same module have their own page: [Reconciliation](reconciliation.md).

## `Signer`

```ts
interface Signer {
  publicKey: string;
  signTransaction(xdrB64: string, networkPassphrase: string): Promise<string>;
}
```

`signTransaction` receives a transaction envelope as base64 XDR plus the network passphrase from your configuration and returns
the signed envelope as base64 XDR. Implement it over a keypair (tests, examples), a wallet, or a signing service. The SDK never
reads or stores secret keys. `publicKey` is the account whose signature is produced: the payer for funding, the fee payer for
claims, and the source account for reads.

## `CascadeConfig`

```ts
interface CascadeConfig {
  rpcUrl: string;
  networkPassphrase: string;
  contractId: string;     // deployed Cascade contract, C...
  allowHttp?: boolean;    // default false
}
```

| Field | Notes |
|---|---|
| `rpcUrl` | Passed to `new rpc.Server(rpcUrl, { allowHttp })` |
| `networkPassphrase` | Compared with the node's `getNetwork()` and used to build and sign transactions |
| `contractId` | Used to build the invocation (`new Contract(contractId).call(...)`); `prepareFund` also refuses it as a recipient |
| `allowHttp` | With the default `false` an `http://` URL makes the constructor throw: `Cannot connect to insecure Soroban RPC server if allowHttp isn't set` |

## `class CascadeClient`

```ts
new CascadeClient(config: CascadeConfig)
client.config: CascadeConfig
client.server: rpc.Server        // the underlying @stellar/stellar-sdk RPC client
```

The `server` property is public so that you can call other RPC methods (events, ledger entries, fee stats) with the same
connection.

### `assertNetwork(): Promise<void>`

Calls `server.getNetwork()` and throws `NETWORK_MISMATCH` (`RPC reports "<theirs>" but config expects "<yours>"`) if the node's
passphrase differs from `config.networkPassphrase`. It trusts the node's own report. Called automatically by `prepareFund` and
`prepareClaim`; not by `getPlan`.

### `prepareFund(plan: Plan)`

Returns the assembled, not yet signed transaction for `fund(job_ref, payer, total, allocations)`.

1. If a recipient equals `config.contractId`, throws `INVALID_ADDRESS` (`The Cascade contract cannot be a recipient`).
2. `assertNetwork()`.
3. Loads the payer's account from RPC (`getAccount`, so the payer must be an existing `G...` account) and builds a transaction
   with that account as the source, a single `invokeContract` operation, fee `BASE_FEE` (100 stroops) and a 60-second timeout.
4. `server.prepareTransaction`: simulates and assembles the footprint, resource fee and authorization.

The payer is the transaction source, so the transaction signature covers the contract call and the nested token transfer. If the
simulation fails, `prepareTransaction` throws a plain `Error` whose message starts `simulation incorrect:` and contains the
host error, for example `Error(Contract, #1)` when the plan id is already funded (see [Contract reference](contract.md)); it is not a
`CascadeError`.

### `prepareClaim(planId: string, recipient: string, source: string)`

Same flow for `claim(plan_id, recipient)`. `source` is the account that pays the fee and signs: the recipient, a relayer or the
payer. It does not have to be the recipient. The method does not check that `recipient` is part of the plan; the contract does.

### `getPlan(planId: string, source: string): Promise<OnChainPlan | null>`

Simulates `get_plan` from `source` (an existing account; nothing is signed or submitted).

- Simulation error containing `Error(Contract, #2)` (`PlanNotFound`): returns `null`.
- Any other simulation error: throws `NOT_CONFIRMED` (`get_plan simulation failed: ...`).
- No result: returns `null`.
- Otherwise returns `decodePlan(result)`.

Because it reads by simulation, the result reflects the RPC node's current ledger, not a signed receipt.

### `signAndSubmit(tx, signer, timeoutMs = 60_000)`

```ts
signAndSubmit(tx: { toXDR(): string }, signer: Signer, timeoutMs?: number): Promise<rpc.Api.GetSuccessfulTransactionResponse>
```

1. `signer.signTransaction(tx.toXDR(), passphrase)`, then parses the result.
2. `server.sendTransaction`. If the status is `ERROR`, throws `NOT_CONFIRMED` (`Submission rejected`).
3. Polls `pollTransaction(hash)` once per second for `ceil(timeoutMs / 1000)` attempts.
4. If the final status is not `SUCCESS`, throws `NOT_CONFIRMED` (`Transaction <hash> ended as <status>`), for example `FAILED`
   or `NOT_FOUND`.

`NOT_FOUND` means the transaction was not seen in the window; it can still land later. Do not resubmit blindly; read the
plan, as the reconciliation loops do. Other `sendTransaction` statuses (`PENDING`, `DUPLICATE`, `TRY_AGAIN_LATER`) are not
treated specially: the method polls the hash and reports what it finds.

The transaction fee is `BASE_FEE` plus the simulated resource fee. There is no fee bumping or retry with a higher fee.

## Argument encoders

| Function | Returns |
|---|---|
| `fundArgs(plan)` | `[job_ref: bytes(32), payer: address, total: i128, allocations: vec<map{amount, recipient}>]` |
| `claimArgs(planId, recipient)` | `[plan_id: bytes(32), recipient: address]` |
| `allocationToScVal({ recipient, amount })` | `map { amount: i128, recipient: address }` with keys sorted (`amount` first) |

Use them when you build your own transaction instead of `CascadeClient`:

```ts
import { Contract } from "@stellar/stellar-sdk";
const op = new Contract(contractId).call("fund", ...fundArgs(plan));
```

The encodings match the contract's spec (see [Contract reference](contract.md#abi)).

## What the client does not do

- It does not restore archived ledger entries (it ignores a `restorePreamble` in simulation output).
- It does not retry, bump fees or manage sequence numbers beyond fetching the account before each build.
- It does not fetch events (use `client.server.getEvents` and `decodeEvent`).
- It does not support a contract account as the payer: the payer is the transaction source and is loaded with `getAccount`.
