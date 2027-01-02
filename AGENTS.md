# cascade-sdk agent instructions

This package holds the off-chain half of Cascade: call-graph validation, share rounding, plan building, transaction preparation,
reconciliation and receipt decoding. The on-chain half is [cascade-contract](https://github.com/cascade889/cascade-contract).

- Read [docs/developer/architecture.md](docs/developer/architecture.md) before changing a module boundary.
- Amounts are `bigint`. Never use floating-point numbers for token amounts.
- If you change allocation order or plan ids, update the vectors here and the matching constants in the contract's tests.
- Run `npm run typecheck && npm run lint && npm test && npm run build` before you commit.
- Use local networks or testnet. Keep credentials and private keys outside the repository.
