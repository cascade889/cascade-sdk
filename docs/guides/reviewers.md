# Reviewers and security reviewers

This guide is for someone who has to decide whether Cascade is safe to use for a purpose, or who is auditing it. It lists what
the code guarantees and where each guarantee is enforced and tested, gives a reading order, and lists the questions that remain
open. Read the [threat model](../security/threat-model.md) alongside it. Cascade has not been audited; this page is a map for
reviewers, not an audit result.

## What to review, in order

Total size is small: the contract is four source files (a few hundred lines including comments), the SDK nine files under `src/`.

| Order | File | Why |
|---|---|---|
| 1 | contract `src/lib.rs` | Every entry point, the authorization rule of each, state changes and token calls |
| 2 | contract `src/plan.rs` | The validation rules and the numeric error codes |
| 3 | contract `src/storage.rs` | Storage keys and TTL policy |
| 4 | contract `src/events.rs` | The versioned event layout |
| 5 | contract `tests/*.rs` | Each guarantee below has a test |
| 6 | SDK `src/allocation.ts`, `src/address.ts` | Rounding, merging, ordering, range checks |
| 7 | SDK `src/graph.ts` | Graph validation and policy-to-share conversion |
| 8 | SDK `src/plan.ts`, `src/transactions.ts`, `src/receipts.ts` | Id derivation, transaction building, reconciliation, decoding |

## Contract guarantees and where they are enforced

| # | Guarantee | Enforced in | Tested in |
|---|---|---|---|
| G1 | `fund` needs the payer's authorization of exactly its arguments (job reference, payer, total, allocations), including the token transfer sub-invocation | `payer.require_auth()` at the top of `fund` | `payer_authorization_covers_the_complete_plan`, `authorization_for_one_recipient_list_cannot_fund_another` |
| G2 | No other account can occupy a payer's plan id | `plan_id = sha256(payer XDR \|\| job_ref)` | `another_payer_cannot_occupy_a_job_reference` |
| G3 | A plan id can be funded once, forever | `has_plan` check; plans are never removed | `duplicate_job_rejected_without_a_second_transfer_even_after_final_claim` |
| G4 | Allocations are 1 to 16 entries, positive, strictly ascending (hence unique), not the contract itself, and sum exactly to `total`; nothing moves on failure | `plan::validate`, run before any transfer | `invalid_allocations_move_nothing`, `cap_accepted_and_one_more_rejected` |
| G5 | The contract received the full total, or `fund` fails | Balance before and after `transfer` compared; mismatch is `TokenMismatch` | `fee_on_transfer_token_is_rejected_at_funding` |
| G6 | `claim` pays only the stored recipient, only the stored amount, only once | The recipient is looked up in the stored plan; the flag is set before the transfer | `double_claim_stranger_and_unknown_plan_are_rejected`, `relayed_claim_needs_no_authorization_and_pays_the_stored_recipient` |
| G7 | A failed payout leaves the claim available | The whole call reverts, including the state change | `failed_payout_leaves_the_claim_available` |
| G8 | `outstanding()` equals the sum of unclaimed amounts and the contract's balance covers it | `add_outstanding` on every `fund` and `claim` | `partial_claims_keep_balances_and_plan_state_consistent`, `outstanding_tracks_several_plans` |
| G9 | Arithmetic cannot wrap | `checked_add` / `checked_sub` and `overflow-checks = true` in the release profile | `invalid_allocations_move_nothing` (overflow case) |
| G10 | The plan id and ordering rules match the SDK | Shared vectors | `plan_id_matches_sdk_vector`, `host_order_matches_sdk_order_vector` |
| G11 | There is no admin, upgrade, pause, cancel or refund | No such functions exist in `src/lib.rs`; the contract never calls `update_current_contract_wasm` | Inspect the interface (`contractspecv0` lists nine functions) |

Guarantee G1 deserves a note: the test `payer_authorization_covers_the_complete_plan` asserts the exact authorization tree:
`fund(job_ref, payer, total, allocations)` with one sub-invocation, `token.transfer(payer, contract, total)`. A signature over a
different recipient list produces a different tree and fails (`authorization_for_one_recipient_list_cannot_fund_another`).
Network and contract binding comes from Soroban's authorization preimage, not from Cascade code.

## SDK guarantees

| # | Guarantee | Where | Tested in |
|---|---|---|---|
| S1 | The same plan always yields the same allocation, regardless of input order | `allocateWeights`, `allocateExact` | `ties go to the canonical-first address and input order does not matter` |
| S2 | Amounts sum exactly to the total, within `i128`, no zero payouts | `finish`, `assertI128` | `handles totals up to i128 max exactly`, `rejects a final zero payout with guidance` |
| S3 | A call graph cannot grant a share; only registered, reachable services validate | `validateCallGraph`, `sharesFromPolicy` | `test/graph.test.ts` |
| S4 | Registry lookups cannot be confused by names like `toString` | `Object.hasOwn` | Verified for this documentation: `root: "toString"` raises `UNKNOWN_SERVICE` (no test) |
| S5 | A lost response never causes a second funding or claim | State is read before every submission | `test/reconcile.test.ts` |
| S6 | A plan on-chain that differs from the signed plan is reported, not accepted | `reconcile` throws `PLAN_CONFLICT` | `throws PLAN_CONFLICT if a different plan holds the id` |
| S7 | A network mismatch is caught before preparing a transaction | `assertNetwork` in `prepareFund` and `prepareClaim` | `test/network.test.ts` |

## Reproducing the evidence

```sh
# SDK (Node.js 20 or later)
npm ci && npm run typecheck && npm run lint && npm test && npm run build

# Contract (Rust 1.91 or later)
cargo test --locked
stellar contract build                                              # needs stellar-cli 30 or later
cargo test --locked --release --test wasm_cost -- --ignored --nocapture
```

Expected: 40 SDK tests and 17 contract tests pass, and the cost test prints the table in
[Compatibility](../compatibility.md#measured-cost). The contract's Wasm can also be inspected without its source: it embeds its
interface (functions, structs, error enum, both events and the storage key enum) in the `contractspecv0` custom section.

## Questions a reviewer should ask (and the current answers)

| Question | Answer in this release |
|---|---|
| Can the deployer or anyone else change a stored plan? | No function does. Only `claim` changes the claimed flags and counters |
| Can funds be recovered if a recipient key is lost? | No. There is no cancel, refund or sweep. Tokens sent directly to the contract address, outside `fund`, are also unrecoverable |
| Can a recipient be censored by the token? | Yes, if the token's issuer can freeze, claw back or de-authorize. Cascade trusts the token chosen at deployment |
| What if the token reenters or misreports balances? | The token is a deployment parameter and is trusted. Soroban does not allow a contract already on the call stack to be called again. Fee-on-transfer behaviour at funding is detected; other misreporting is not |
| Is every entry kept alive? | Plans and the instance are extended on every touch; `extend_plan` extends the plan and the instance, **not** the `Outstanding` entry. See [Events and storage](../reference/events-and-storage.md) |
| What is publicly visible? | Payer, recipients, amounts and the plan id of every plan, and the job reference (a hash if you used `deriveJobRef`) |
| Is the allocation order a vulnerability? | The contract rejects unsorted input. Equal input produces equal plans |
| Are mixed `G` and `C` recipients ordered consistently with the host? | By the same byte rule (see [Concepts](../concepts.md#canonical-address-order)); only an all-`G` vector is shared between the SDK and the contract tests |
| Do tests run the real token? | Yes, the Stellar Asset Contract in most tests, and a hand-written token for failing and fee-charging transfers. No custom SEP-41 token is cost-tested yet (a Wave issue) |

## Known gaps relevant to a review

- No third-party audit, no formal verification, no fuzzing, no property tests (a Wave issue covers allocation property tests).
- Storage archival and restoration are not exercised by a test (a Wave issue covers it).
- Behaviour against tokens with transfer hooks, freezing or clawback is documented, not tested.
- The one-off testnet run described in the repository README is not part of CI.

Full list: [Limitations](../limitations.md).

## Reporting an issue

Use GitHub's private "Report a vulnerability" flow on the repository's Security tab. Do not open a public issue. See
[Security](../project/security.md).
