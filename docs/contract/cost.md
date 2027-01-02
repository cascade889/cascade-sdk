# Cost at the recipient cap

> This page covers the [cascade-contract](https://github.com/cascade889/cascade-contract) repository. File paths and commands on it refer to that repository.

`MAX_RECIPIENTS` is 16. `tests/wasm_cost.rs` measures the **compiled Wasm** at that size: it registers the Wasm in a test
environment that enforces mainnet per-transaction limits, funds a 16-recipient plan, claims the last recipient in canonical order
(the longest search for the recipient) and reads and extends the plan.

Measured with soroban-sdk 30.0.0, a Stellar Asset Contract token, and a Wasm of 10,678 bytes (built and optimized by stellar-cli 30.0.1):

| Call | Instructions | Memory bytes | Write entries | Write bytes | In-memory read entries | Event bytes | Fee estimate (stroops) |
|---|---|---|---|---|---|---|---|
| `fund` (16 recipients) | 1,209,230 | 1,305,138 | 5 | 3,032 | 9 | 508 | 41,029,671 |
| `claim` (16 recipients) | 958,930 | 1,291,538 | 4 | 2,960 | 7 | 464 | 1,145,866 |
| `get_plan` | 483,692 | 1,232,084 | 0 | 0 | 3 | 0 | 339 |
| `extend_plan` | 456,967 | 1,227,909 | 0 | 0 | 4 | 0 | 320 |

These are the numbers printed by the test (`--nocapture`) in the run recorded for this documentation. Another compiler or CLI version gives slightly different figures.
`get_share` loads the same single plan entry as `get_plan` and is not measured separately. The test fails if any call needs 50,000,000 instructions or more, which leaves room for tokens that
cost more than the Stellar Asset Contract.

## Reading the table

- **Instructions** are CPU instructions metered by the host. `fund` costs more than `claim` because it validates 16 entries,
  makes three token calls (a balance read, the transfer, a second balance read) and stores 16 shares.
- **Write entries** and **write bytes**: the ledger entries the call writes, including the plan, `Outstanding` and the token's
  balance entries. The test prints totals, not a per-entry breakdown. Write bytes are about 3 KB per call, dominated by the plan
  entry (16 allocations of an address, an amount and a flag), and grow with the number of recipients, which is one reason for
  the cap.
- **Event bytes**: the size of the events the invocation reported (508 for `fund`, 464 for `claim`); the estimator may also
  count the token's own `transfer` event.
- **Fee estimate** is `env.cost_estimate().fee().total` from the host's estimator, using the test environment's fee
  configuration. It is an estimate: the host documents that simulation through RPC should be used for a real submission. The
  `fund` figure (41,029,671 stroops, 4.1029671 lumens) includes rent for the newly written persistent entries for the TTL set at
  funding (about 90 days); the `claim` figure is 1,145,866 stroops (0.1145866 lumens). `get_plan` and `extend_plan` figures are for
  entries that were freshly written, so there was little or no rent to pay.

## What the test does not measure

| Not measured | Why it matters |
|---|---|
| A token other than the Stellar Asset Contract | Custom SEP-41 tokens can cost more per transfer. The 50,000,000 guard leaves headroom; a measurement is a tracked issue (see [Wave issues](https://github.com/cascade889/cascade-contract/blob/main/docs/wave-issues.md)) |
| Fewer than 16 recipients | Costs scale with the plan; the cap is the worst case the contract accepts |
| Restoration of archived entries | Restoration adds fees and footprint entries |
| A live network's fee schedule | Use RPC simulation for a real figure |
| Contention between concurrent transactions | Not a cost, but each `fund` and `claim` writes `Outstanding` |

## Why 16

The cap keeps the single plan entry, the per-call validation loop and the claim search small: at 16 recipients, `fund` uses about
1.21 million instructions and `claim` about 0.96 million, roughly 2.4% and 1.9% of the 50 million guard, and writes about 3 KB. The test
would fail on exceeding a mainnet per-transaction resource limit, which gives the cap a measured basis rather than a guess.
The SDK mirrors the constant (`MAX_RECIPIENTS = 16`); if you change it, change both and re-run this test.

## Reproduce

```sh
stellar contract build
cargo test --locked --release --test wasm_cost -- --ignored --nocapture
```

`stellar contract build` needs stellar-cli 30 or later for soroban-sdk 30. The test reads the Wasm from
`$CARGO_TARGET_DIR/wasm32v1-none/release/cascade_contract.wasm` (default: `target/` of the crate). CI runs both steps on every
pull request.

Sample output:

```
wasm size: 10678 bytes
fund (16 recipients): instructions=1209230 mem_bytes=1305138 write_entries=5 write_bytes=3032 memory_read_entries=9 events_bytes=508 fee_stroops=41029671
claim (16 recipients): instructions=958930 mem_bytes=1291538 write_entries=4 write_bytes=2960 memory_read_entries=7 events_bytes=464 fee_stroops=1145866
get_plan (16 recipients): instructions=483692 mem_bytes=1232084 write_entries=0 write_bytes=0 memory_read_entries=3 events_bytes=0 fee_stroops=339
extend_plan (16 recipients): instructions=456967 mem_bytes=1227909 write_entries=0 write_bytes=0 memory_read_entries=4 events_bytes=0 fee_stroops=320
```

Because contracts registered natively in tests skip VM and Wasm costs, this test is the one to trust for resource figures; the
ordinary host tests are not.
