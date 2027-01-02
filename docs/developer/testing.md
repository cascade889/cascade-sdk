# Testing

## SDK suites

Run everything with `npm test` (vitest, no network). The 75 tests in 10 files:

| File | What it covers |
|---|---|
| `test/allocation.test.ts` | Shared weight vectors, canonical sort, tie-breaking and input-order independence, zero payout, invalid and negative weights, `i128` bounds, the 16-recipient cap, `allocateExact` merging and rejection cases |
| `test/graph.test.ts` | DAG with a shared callee, cycles, self calls, duplicate edges, unregistered and unreachable services, invalid registry addresses, case and whitespace normalization, `sharesFromPolicy` |
| `test/plan.test.ts` | Job reference and plan id stability and payer scoping, the plan id vector, the order vector, fingerprint, summary formatting, argument encoding, bad job references |
| `test/receipts.test.ts` | Decoding `cascade_funded` and `cascade_claimed` events from fixtures, ignoring unrelated events, decoding `get_plan` |
| `test/reconcile.test.ts` | Funding on a fake ledger with zero, one and two lost responses, `PLAN_CONFLICT`, `NOT_CONFIRMED`, `reconcile`, claim with a lost response, unfunded plan and non-recipient |
| `test/network.test.ts` | `NETWORK_MISMATCH` when the node reports a different passphrase |
| `test/client.test.ts` | On a faked RPC: cost preview, paged receipts, skipped event versions, signing, resending after `TRY_AGAIN_LATER`, `M...` sources |
| `test/policy.test.ts` | `loadPolicy` error paths, the three-agent fixture, `assertMinimums` |
| `test/store.test.ts` | `MemoryIntentStore` and `FileIntentStore`: atomic replacement, unreadable records, invalid keys |
| `test/durable.test.ts` | `fundDurably` and `claimDurably` restarted after a crash at each step, lost responses, expired transactions, attempt limits |

Helpers: `test/helpers.ts` exports `kp(i)` and `addr(i)`, deterministic ed25519 keys from the seed `Buffer.alloc(32, i + 1)`.
Never use them on a network.

Useful commands:

```sh
npx vitest run test/reconcile.test.ts      # one file
npx vitest run -t "lost RPC response"      # by name
npx vitest                                 # watch mode
```

### Writing an SDK test

- Build recipients with `addr(i)`. Do not hard-code random addresses.
- Assert error **codes**, not message text, where the code exists: `rejects.toMatchObject({ code: "PLAN_CONFLICT" })`. For
  synchronous throws the existing tests match message fragments (`toThrow(/Cycle/)`); either style is accepted, but prefer
  the code in new tests.
- For chain behaviour, write a fake `PlanChain` or `ClaimChain` (see `test/reconcile.test.ts`). Make `submitFund` apply the
  state and then throw to model a lost response. Count applications to prove "exactly once".
- Allocation tests should check conservation: the output sums exactly to the total.

### Shared vectors

`src/vectors.ts` exports three vectors used by both repositories: `weightVectors` (allocation), `planIdVector`
(payer + job reference -> plan id) and `orderVector` (four addresses in canonical order). If you change allocation, id
derivation or ordering, update the vectors in the SDK and the matching constants in the contract's `tests/funding.rs`
(`plan_id_matches_sdk_vector`, `host_order_matches_sdk_order_vector`). The weight vectors are SDK-only; the contract does not
compute shares.

## Contract suites

`cargo test --locked` runs 19 tests; a further one is `#[ignore]`d.

| File | Tests |
|---|---|
| `tests/funding.rs` (10) | Funding moves the total, stores the plan, emits the event; payer authorization tree; a different recipient list is not covered by an authorization; duplicate job rejected even after the last claim; another payer cannot occupy a job reference; invalid allocations move nothing; insufficient balance leaves no plan; cap accepted and cap + 1 rejected; plan id vector; host order vector |
| `tests/archival.rs` (1) | A partly claimed plan is archived, restored, and the remaining share is claimed once |
| `tests/claims.rs` (6) | A relayed claim needs no authorization and pays the stored recipient; partial claims keep balances consistent; `outstanding` across plans; double claim, stranger and unknown plan; `extend_plan` restores the full TTL of the plan and `Outstanding`; `get_share` reads one recipient |
| `tests/token_behaviour.rs` (2) | A failing transfer leaves the claim available; a fee-on-transfer token is rejected at funding (uses a hand-written test token contract) |
| `tests/wasm_cost.rs` (1, ignored) | Resource use of the compiled Wasm at 16 recipients against mainnet per-transaction limits |

The fixture in `tests/common/mod.rs` registers a Stellar Asset Contract as the token, registers `Cascade` with the token as
constructor argument, and calls `env.mock_all_auths()`. Tests that care about authorization use `mock_auths` with an exact
`MockAuth` tree, or inspect `env.auths()`.

### Running the cost test

```sh
stellar contract build
cargo test --locked --release --test wasm_cost -- --ignored --nocapture
```

`Env::default()` enforces mainnet per-transaction limits, so exceeding one fails the test. The test also asserts every call stays
under 50,000,000 instructions. Output is the table on the [cost page](https://github.com/cascade889/cascade-contract/blob/main/docs/cost.md).
The test needs the compiled Wasm because contracts registered natively in tests skip VM and Wasm costs.

### Writing a contract test

- Use `setup()`, `job(&env, n)`, `sorted(&env, vec![(addr, amount)])` and `addresses(&env, n)` from `tests/common/mod.rs`.
  `sorted` orders by the host's address ordering, which is what `fund` requires.
- Use `try_fund`/`try_claim` to assert on error codes: `.unwrap_err().unwrap()` yields the `Error` variant.
- Compare events with the exported `Funded` and `Claimed` types and `to_xdr`.
- Test snapshots (`test_snapshots/*.json`) are written by every run and are not committed.

## Network tests

None run in CI. The testnet example (`npm run example`) is the opt-in end-to-end run. It uses Friendbot-funded throwaway
accounts generated at runtime and writes no key to disk.

## What is not tested yet

The cost of a SEP-41 token other than the Stellar Asset Contract, property-based allocation tests, and a local-network test.
Each has an issue on the Wave issue pages.
