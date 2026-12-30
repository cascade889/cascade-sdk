# Cascade

Cascade splits one Stellar payment into verifiable payouts for every service that contributed to a multi-agent job.

A job often passes through an orchestrator agent, tools and sub-agents. The payer approves a fixed list of recipients and
shares, funds it once, and each recipient claims its own share later. The contract holds the funds and pays each stored
share exactly once.

Two repositories make up the project:

| Repository | Role |
|---|---|
| [cascade-contract](https://github.com/cascade889/cascade-contract) | Soroban contract: funded plans, claims, events |
| [cascade-sdk](https://github.com/cascade889/cascade-sdk) | TypeScript SDK: call-graph validation, exact allocation, transactions, reconciliation. This site is built from its `docs/` folder |

## What is verified

- Contract: formatting, clippy, host tests and a Wasm cost test at 16 recipients pass.
- SDK: typecheck, lint, 40 tests and build pass.
- One testnet run: a contract deployed from the built Wasm funded a three-recipient plan in one transaction, and three relayed claims paid exactly the signed amounts.

Cascade is not audited. Use testnet and local networks only.
