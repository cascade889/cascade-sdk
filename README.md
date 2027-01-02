<img src="docs/assets/banner.svg" alt="Cascade: one payment in, exact shares out" width="100%">

# Cascade SDK

[![CI](https://github.com/cascade889/cascade-sdk/actions/workflows/ci.yml/badge.svg)](https://github.com/cascade889/cascade-sdk/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

TypeScript SDK for paying every service that took part in a multi-agent job from one Stellar payment. It validates the
call graph, computes exact allocations, prepares and reconciles transactions for the
[Cascade contract](https://github.com/cascade889/cascade-contract), and decodes receipts.

## Why it matters for Stellar

x402 and MPP let one agent pay one service. A job usually passes through an orchestrator, tools and sub-agents, and each
needs its share. Cascade funds the whole split in one signed transaction in any SEP-41 token, and each recipient claims
its stored share. This SDK is the off-chain half: it turns a call graph and a payer policy into the plan that is signed.

## Install

Not on npm yet. Clone and build:

```sh
git clone https://github.com/cascade889/cascade-sdk
cd cascade-sdk && npm ci && npm run build
```

Requires Node.js 20 or later.

## Quick start

A runnable offline version (no network) is in [docs/quick-start.md](docs/quick-start.md).

```ts
import { Networks } from "@stellar/stellar-sdk";
import {
  CascadeClient, validateCallGraph, sharesFromPolicy, allocateWeights, buildPlan, deriveJobRef,
  summarizePlan, fundWithReconciliation, claimWithReconciliation, rpcChain, rpcClaimChain,
} from "@cascade889/cascade-sdk";

const graph = validateCallGraph(
  { root: "orchestrator", edges: [{ caller: "orchestrator", callee: "scraper" }] },
  registry, // { orchestrator: "G...", scraper: "G..." }: your trusted payee addresses
);
const allocations = allocateWeights(10_000_000n, sharesFromPolicy(graph, { orchestrator: 6000n, scraper: 4000n }));
const plan = buildPlan({ jobRef: deriveJobRef("invoice-42"), payer, total: 10_000_000n, allocations });
console.log(summarizePlan(plan)); // show the payer the totals before signing

const client = new CascadeClient({ rpcUrl, networkPassphrase: Networks.TESTNET, contractId });
await fundWithReconciliation(rpcChain(client, signer), plan);
await claimWithReconciliation(rpcClaimChain(client, signer), plan.planId, registry.scraper);
```

`signer` is any object with `publicKey` and `signTransaction(xdr, passphrase)`. The full runnable version is
[examples/three-agents.ts](examples/three-agents.ts):

```sh
CASCADE_CONTRACT_ID=C... npm run example
```

It creates throwaway testnet accounts, funds one plan, relays three claims and checks each recipient's balance against the
signed amount.

## API

| Area | Exports |
|---|---|
| Graph | `validateCallGraph`, `sharesFromPolicy` |
| Allocation | `allocateExact`, `allocateWeights`, `MAX_RECIPIENTS`, `TOTAL_BPS` |
| Policy files | `loadPolicy`, `assertMinimums` |
| Plan | `buildPlan`, `deriveJobRef`, `derivePlanId`, `summarizePlan`, `planFingerprint` |
| Chain | `CascadeClient` (`assertNetwork`, `previewFund`, `prepareFund`, `prepareClaim`, `getPlan`, `getReceipts`, `sign`, `send`, `signAndSubmit`), `fundArgs`, `claimArgs` |
| Reconciliation | `fundWithReconciliation`, `claimWithReconciliation`, `rpcChain`, `rpcClaimChain`, `reconcile` |
| Durable flows | `fundDurably`, `claimDurably`, `rpcDurableChain`, `FileIntentStore`, `MemoryIntentStore` |
| Receipts | `decodePlan`, `decodeEvent`, `matchesPlan` |
| Vectors | `weightVectors`, `planIdVector`, `orderVector` |

Errors are `CascadeError` with a `code` (`CYCLE`, `UNKNOWN_SERVICE`, `ZERO_PAYOUT`, `SUM_MISMATCH`, `NETWORK_MISMATCH`,
`PLAN_CONFLICT`, `NOT_CONFIRMED`, and others; all 18 are listed in [docs/reference/errors.md](docs/reference/errors.md)).

## Surviving a restart

`fundWithReconciliation` keeps its state in memory. When the process may die between sending and confirming, use the durable
flow. It stores each transaction's hash before sending it, and a second run picks up where the first stopped:

```ts
const store = new FileIntentStore("./cascade-intents"); // one directory per process
await fundDurably(rpcDurableChain(client, signer), store, plan);
```

How it works, and how to use your own database: [docs/reference/durable.md](docs/reference/durable.md).

## Documentation

The [docs/](docs/README.md) folder is the source of the documentation site: [quick start](docs/quick-start.md) (runs offline),
[concepts with worked numbers](docs/concepts.md), guides for [payers](docs/guides/payers.md),
[recipients](docs/guides/recipients.md), [integrators](docs/guides/integrators.md),
[reviewers](docs/guides/reviewers.md) and [maintainers](docs/guides/maintainers.md), a [three-agent demo](docs/guides/three-agent-demo.md), the [SDK reference](docs/reference/sdk.md),
the [threat model](docs/security/threat-model.md), [compatibility](docs/compatibility.md),
[limitations](docs/limitations.md), [FAQ](docs/faq.md) and [troubleshooting](docs/troubleshooting.md). The contract has its own
[documentation](https://github.com/cascade889/cascade-contract/tree/main/docs).

## Configuration

| Name | Purpose |
|---|---|
| `CASCADE_CONTRACT_ID` | Deployed contract, used by the example |
| `CASCADE_RPC_URL` | Stellar RPC URL (example default: SDF testnet) |
| `CASCADE_HORIZON_URL` | Horizon URL for balance checks in the example |

The library takes its RPC URL, network passphrase and contract id from `CascadeConfig`; nothing is hard-coded.

## Compatibility

Node.js 20 and 22 in CI (documentation commands also run on 24.15.0). `@stellar/stellar-sdk` 17.5.0. Contract built with soroban-sdk 30
(Protocol 30). Full matrix: [docs/compatibility.md](docs/compatibility.md).

## Testing

```sh
npm run typecheck && npm run lint && npm test && npm run build
```

The suite is 75 tests in 10 files and needs no network. It covers call-graph checks, policy files, rounding ties, zero payouts,
large `i128` amounts, ordering, a network mismatch, lost responses, restarts after a crash at each step of the durable flow, paged
receipts, and the plan-id and ordering vectors shared with the contract.

## Current limitations

- Recipients are `G...` and `C...` addresses. `M...` works only as the fee source of a claim; `W...` is rejected.
- Funding adapters for x402 or MPP are not included; the payer signs the `fund` transaction directly.
- The client does not send a separate restore transaction for an archived plan ([Wave issue](docs/wave-issues.md)).
- Version 0.1.0 of the example was run once on testnet. No mainnet use.
- Not audited. Testnet and local networks only.

## Related projects

[StellarSplit](https://github.com/Stellar-split/split-contracts) and
[soroban-split](https://github.com/Inherited-will/soroban-split) split payments on-chain. This SDK provides call-graph validation,
deterministic allocation and claim reconciliation for agent jobs.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/wave-issues.md](docs/wave-issues.md). Security reports: [SECURITY.md](SECURITY.md).

## Maintainers

| Maintainer | GitHub | Telegram |
|---|---|---|
| Cjay | [@Cjay-Cyber-2](https://github.com/Cjay-Cyber-2) | [@cjstixx12](https://t.me/cjstixx12) |
| dontriimmaz | [@dontriimmaz](https://github.com/dontriimmaz) | |

[![Contributors](https://contrib.rocks/image?repo=cascade889/cascade-sdk)](https://github.com/cascade889/cascade-sdk/graphs/contributors)

## License

Apache-2.0
