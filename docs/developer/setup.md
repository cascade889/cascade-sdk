# Setup and environment

```sh
git clone https://github.com/cascade889/cascade-sdk && cd cascade-sdk
npm ci
npm run typecheck && npm run lint && npm test && npm run build
```

Run the example on testnet after deploying the contract (contract repo README) with the native XLM Stellar Asset Contract
as its token:

```sh
CASCADE_CONTRACT_ID=C... npm run example
```

| Variable | Purpose |
|---|---|
| `CASCADE_CONTRACT_ID` | Deployed contract (example) |
| `CASCADE_RPC_URL` | Stellar RPC URL |
| `CASCADE_HORIZON_URL` | Horizon URL for balance checks |

Contract: Rust 1.91+, `wasm32v1-none`, stellar-cli 30 or later to build Wasm.
