# Changelog

The same content as `CHANGELOG.md` in the repository root.

## 0.1.0 (unreleased)

- Call-graph validation against a payer-owned service registry (cycles, duplicate edges, unknown and unreachable services).
- Exact and basis-point allocation: merged recipients, largest-remainder rounding, canonical ordering, `bigint` amounts.
- Plan ids and job references matching the contract (`planIdVector`, `orderVector` shared with the contract tests).
- `CascadeClient`: network check, fund, claim and `get_plan` transactions through Stellar RPC, injected `Signer`.
- `fundWithReconciliation` and `claimWithReconciliation`: check confirmed state before every submission.
- Receipt and event decoding, and reconciliation of a signed plan against on-chain state.
- Example `examples/three-agents.ts`, run on testnet with throwaway accounts.
- Documentation: introduction, concepts with worked numbers, quick start, guides per reader type, full reference, threat model,
  compatibility, limitations, FAQ, troubleshooting and a developer guide.
