# Changelog

The same content as `CHANGELOG.md` in the repository root.

## Unreleased

### Added

- `fundDurably` and `claimDurably` with `IntentStore`, `MemoryIntentStore` and `FileIntentStore`: the transaction hash is stored
  before the transaction is sent, so a restarted process resumes instead of sending again.
- `loadPolicy` and `assertMinimums`: payout policies as JSON files with basis points and optional minimum amounts.
- `CascadeClient.previewFund`, `getReceipts`, `sign` and `send`.
- An `M...` address is accepted as the fee source of a claim and resolves to its base account.
- Error codes `SIMULATION_FAILED`, `INVALID_POLICY`, `BELOW_MINIMUM` and `STORE_ERROR`.
- Documentation: three-agent demo with balances, policy files, durable funding.

### Changed

- `signAndSubmit` offers a transaction again when the RPC node answers `TRY_AGAIN_LATER`, and reports the result XDR when a
  submission is rejected.
- Rejected `M...` and `W...` recipients get a message that says what to use instead.

## 0.1.0 (2026-12-30)

- Call-graph validation against a payer-owned service registry (cycles, duplicate edges, unknown and unreachable services).
- Exact and basis-point allocation: merged recipients, largest-remainder rounding, canonical ordering, `bigint` amounts.
- Plan ids and job references matching the contract (`planIdVector`, `orderVector` shared with the contract tests).
- `CascadeClient`: network check, fund, claim and `get_plan` transactions through Stellar RPC, injected `Signer`.
- `fundWithReconciliation` and `claimWithReconciliation`: check confirmed state before every submission.
- Receipt and event decoding, and reconciliation of a signed plan against on-chain state.
- Example `examples/three-agents.ts`, run on testnet with throwaway accounts.
- Documentation: introduction, concepts with worked numbers, quick start, guides per reader type, full reference, threat model,
  compatibility, limitations, FAQ, troubleshooting and a developer guide.
