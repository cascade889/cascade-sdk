# Quick start

This page takes you from a fresh checkout to a validated, allocated, reconciled plan without touching a network, then points
at the two optional next steps (the contract test and cost suites, and the testnet example). All commands and outputs below
were run for this documentation on Windows 11 with Node.js 24.15.0 (CI uses Node 20 and 22), the MSVC Rust toolchain
(`rustc 1.99.1`) and `soroban-sdk` 30.0.0. Output that depends on the machine (timings, paths) is omitted.

## 1. Install the SDK

Requires Node.js 20 or later. The package is not on npm yet, so build from source:

```sh
git clone https://github.com/cascade889/cascade-sdk
cd cascade-sdk
npm ci
```

## 2. Check the toolchain

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

`npm test` ends with:

```
 Test Files  6 passed (6)
      Tests  40 passed (40)
```

`typecheck`, `lint` and `build` print only the npm banner and the command (`tsc --noEmit`, `eslint .`,
`tsc -p tsconfig.build.json`) and exit with code 0. The first run is slow on a cold machine: in the run recorded here,
vitest took about 90 seconds, `eslint .` about 90 seconds and `tsc --noEmit` about 55 seconds, because the machine was shared.

## 3. Build and fund a plan offline

Create a file named `quickstart.ts` in the repository root (do not commit it). It uses fixed throwaway keys, plans a
three-service job, and funds it through an in-memory stand-in for the chain whose first submission "loses" its response:

```ts
import { Keypair } from "@stellar/stellar-sdk";
import {
  allocateWeights,
  buildPlan,
  deriveJobRef,
  fundWithReconciliation,
  sharesFromPolicy,
  summarizePlan,
  validateCallGraph,
  type OnChainPlan,
  type PlanChain,
} from "./src/index.js";

// Throwaway keys derived from fixed bytes. Never use these on a network.
const key = (n: number) => Keypair.fromRawEd25519Seed(Buffer.alloc(32, n)).publicKey();
const registry = { orchestrator: key(1), scraper: key(2), summarizer: key(3) };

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

const total = 10_000_000n; // 1.0000000 of a 7-decimal token
const allocations = allocateWeights(
  total,
  sharesFromPolicy(graph, { orchestrator: 5000n, scraper: 3000n, summarizer: 2000n }),
);
const plan = buildPlan({ jobRef: deriveJobRef("invoice-42"), payer: key(9), total, allocations });
console.log(summarizePlan(plan));

// An in-memory stand-in for the chain: the first submission "loses" its response.
let onChain: OnChainPlan | null = null;
let submissions = 0;
const chain: PlanChain = {
  getPlan: async () => onChain,
  submitFund: async (p) => {
    submissions++;
    onChain = { payer: p.payer, total: p.total, claimed: 0n, allocations: p.allocations.map((a) => ({ ...a, claimed: false })) };
    if (submissions === 1) throw new Error("RPC response lost");
  },
};
const result = await fundWithReconciliation(chain, plan);
console.log(`funded=${result.funded} submissions=${submissions} unclaimed=${result.unclaimed.length}`);
```

Run it with the repository's own `tsx`:

```sh
npx tsx quickstart.ts
```

Output:

```
Plan 34f63ebb01e705ea54a7b040494b1d09896d03de0d38ece1f214ef3e9812a750
Payer GD6ROJBYLKQMOW3E7N4M2YBPUHMZD7PL65VRHRMO24BOVSBV5H3BQRSL
Total 1.0000000 to 3 recipient(s)
  GCATS5YOVB6ROX2WUNKGNQ2MP3GMXDMKSG2O4N5CLX3A6W4PZGZZI55U  0.3000000
  GCFIRY65OQE7DFP5KLNS2PF2LVZMUZYJX4OZIEQ36N2IQANUB5XVYOJR  0.5000000
  GDWUSKGGFDI4FRXK5EBTRECZSVQSSWJHHJOGH6JWG3AUMFFMQ435DIAG  0.2000000
funded=true submissions=1 unclaimed=3
```

What happened:

1. `validateCallGraph` accepted the graph against the registry and resolved each service to its address.
2. `sharesFromPolicy` turned the policy into weighted shares; `allocateWeights` produced exact amounts
   (5,000,000 / 3,000,000 / 2,000,000) in canonical order, which is why the first line is not the orchestrator.
3. `buildPlan` derived the plan id from the payer and job reference. `summarizePlan` is what a payer should read before
   signing.
4. `fundWithReconciliation` submitted once. The stand-in applied the funding and then threw, like a lost RPC response. The
   next loop iteration read the confirmed plan, found it equal to the signed plan, and returned without a second submission:
   `submissions=1`.

## 4. Run the contract tests (optional)

The contract lives in [cascade-contract](https://github.com/cascade889/cascade-contract). It needs Rust 1.91 or later.

```sh
git clone https://github.com/cascade889/cascade-contract
cd cascade-contract
cargo test --locked
```

Results from the run recorded for this documentation:

```
tests/archival.rs        running 1 test    ... test result: ok. 1 passed
tests/claims.rs          running 6 tests   ... test result: ok. 6 passed
tests/funding.rs         running 10 tests  ... test result: ok. 10 passed
tests/token_behaviour.rs running 2 tests   ... test result: ok. 2 passed
tests/wasm_cost.rs       running 1 test    ... 1 ignored (needs the compiled Wasm)
```

19 tests pass and the cost test is skipped until the Wasm exists. With a built Wasm (`stellar contract build`, which needs
stellar-cli 30 or later) the cost suite runs:

```sh
cargo test --locked --release --test wasm_cost -- --ignored --nocapture
```

Output (the same figures as the repository's cost page):

```
wasm size: 10678 bytes
fund (16 recipients): instructions=1209230 mem_bytes=1305138 write_entries=5 write_bytes=3032 memory_read_entries=9 events_bytes=508 fee_stroops=41029671
claim (16 recipients): instructions=958930 mem_bytes=1291538 write_entries=4 write_bytes=2960 memory_read_entries=7 events_bytes=464 fee_stroops=1145866
get_plan (16 recipients): instructions=483692 mem_bytes=1232084 write_entries=0 write_bytes=0 memory_read_entries=3 events_bytes=0 fee_stroops=339
extend_plan (16 recipients): instructions=456967 mem_bytes=1227909 write_entries=0 write_bytes=0 memory_read_entries=4 events_bytes=0 fee_stroops=320
```

The instruction counts come from the compiled Wasm, so they do not depend on the test profile. A different stellar-cli or Rust
version can produce a slightly different Wasm and different numbers.

## 5. Run the testnet example (optional, needs a network)

`npm run example` runs `examples/three-agents.ts`. It needs a deployed Cascade contract whose token is the native lumen
Stellar Asset Contract on testnet. Without `CASCADE_CONTRACT_ID` it stops immediately:

```
Error: Set CASCADE_CONTRACT_ID to a testnet Cascade contract (see README)
```

With a contract id set:

```sh
CASCADE_CONTRACT_ID=C... npm run example
```

The script generates four throwaway keypairs in memory, funds them with Friendbot, builds the plan, funds it once, relays the
three claims from the payer's account, and compares each recipient's Horizon balance change with the signed amount. It prints
`All three recipients received exactly their signed share.` or throws if a balance differs. No key is written to disk. The
example was not re-run while writing this documentation; see [Deploying a contract](https://github.com/cascade889/cascade-contract/blob/main/docs/deployment.md)
for how to obtain a contract id.

## Next steps

| If you want to | Read |
|---|---|
| Understand the numbers | [Concepts](concepts.md) |
| Pay from your own application | [Payers and orchestrators](guides/payers.md) |
| Wire up signing and RPC | [Integrators and developers](guides/integrators.md) |
| Look up a function | [SDK reference](reference/sdk.md) |
