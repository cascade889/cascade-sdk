# Three-agent demo, step by step

`examples/three-agents.ts` pays an orchestrator, a scraper and a summarizer from one funding transaction on testnet and checks that
each received its signed share. This page follows it from a clean checkout and lists the balances to expect after every step.

## What you need

- Node.js 20 or later for the SDK, and Rust 1.91 or later with stellar-cli 30.0.1 to deploy the contract.
- Access to the Stellar testnet. Test lumens come from Friendbot and have no value.

## 1. Deploy a contract

The demo pays in native lumens, so the contract must be deployed with the native asset's contract as its token. The contract
repository has a script that does this:

```sh
git clone https://github.com/cascade889/cascade-contract
cd cascade-contract
rustup target add wasm32v1-none
bash scripts/deploy-testnet.sh
```

It prints the contract id (`C...`) at the end. [Deployment](../contract/deployment.md) explains its settings.

## 2. Run the demo

```sh
git clone https://github.com/cascade889/cascade-sdk
cd cascade-sdk
npm ci
CASCADE_CONTRACT_ID=C... npm run example
```

The script creates four accounts in memory (the payer and three services) and funds each from Friendbot. No key is written to disk.

## 3. What it signs

The total is 1 lumen, which is 10,000,000 stroops. The policy gives the orchestrator 50%, the scraper 30% and the summarizer 20%.

| Service | Basis points | Share in stroops | Share in lumens |
|---|---|---|---|
| orchestrator | 5,000 | 5,000,000 | 0.5 |
| scraper | 3,000 | 3,000,000 | 0.3 |
| summarizer | 2,000 | 2,000,000 | 0.2 |
| Total | 10,000 | 10,000,000 | 1.0 |

There is nothing to round: every share is a whole number of stroops.

## 4. Balances after each step

Changes from the starting balance, in stroops. `F` is the network fee of the funding transaction and `C1`, `C2`, `C3` the fees of the
three claims. Fees depend on the network, and the payer pays all of them because it also relays the claims.

| After | Payer | Contract | Orchestrator | Scraper | Summarizer | `outstanding()` change |
|---|---|---|---|---|---|---|
| Start | 0 | 0 | 0 | 0 | 0 | 0 |
| `fund` | -10,000,000 - F | +10,000,000 | 0 | 0 | 0 | +10,000,000 |
| Orchestrator's claim | -10,000,000 - F - C1 | +5,000,000 | +5,000,000 | 0 | 0 | +5,000,000 |
| Scraper's claim | -10,000,000 - F - C1 - C2 | +2,000,000 | +5,000,000 | +3,000,000 | 0 | +2,000,000 |
| Summarizer's claim | -10,000,000 - F - C1 - C2 - C3 | 0 | +5,000,000 | +3,000,000 | +2,000,000 | 0 |

The script claims in canonical address order, and the addresses are new on every run, so your three claims may come in another order.
The last row is the same whatever the order.

The script prints the most `F` can be before it signs, from `client.previewFund(plan)`.

## 5. How the script checks the result

It reads each recipient's lumen balance from Horizon before funding and after the last claim, and prints one line per recipient with
the expected and the received amount. If one differs it throws. At the end it prints:

```
All three recipients received exactly their signed share.
```

## What can go wrong

| Message | Cause | Fix |
|---|---|---|
| `Set CASCADE_CONTRACT_ID to a testnet Cascade contract` | The variable is missing | Pass the id printed by the deployment script |
| `Friendbot failed for G...` | Friendbot is busy or limiting requests | Wait a minute and run again |
| `simulation incorrect: ...` from the token | The contract was deployed with a token other than native lumens | Deploy one with the native asset's contract |
| `NETWORK_MISMATCH` | `CASCADE_RPC_URL` points at another network | Use a testnet RPC URL |

## Try next

- Change the policy file (`test/fixtures/three-agents.policy.json`) and check that the three shares still add up to the total.
- Read about the [policy file](../reference/policy.md) format, and raise a `minAmount` above the payout to see `BELOW_MINIMUM`.
- For a service that must survive restarts, use [`fundDurably`](../reference/durable.md) in place of `fundWithReconciliation`.
