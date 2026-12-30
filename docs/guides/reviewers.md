# Reviewers and integrators

- The contract has no admin, no upgrade entry point and no cancellation.
- `fund` requires the payer's authorization for the exact arguments, so the signed payload binds the job reference, payer,
  total and ordered allocations.
- Balance conservation: `outstanding()` equals the sum of funded, unclaimed amounts, and the token balance of the contract
  covers it. Tests check this across plans.
- Tokens that charge a fee on transfer are rejected at `fund` because the received amount must equal the total.
- Events are versioned; see the contract's `docs/events.md`. Shared vectors keep SDK and contract plan ids and ordering in step.
- Cost at 16 recipients: see the contract's `docs/cost.md`.
