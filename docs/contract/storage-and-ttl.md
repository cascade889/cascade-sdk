# Storage and TTL

> This page covers the [cascade-contract](https://github.com/cascade889/cascade-contract) repository. File paths and commands on it refer to that repository.

## Keys

Defined by the `#[contracttype]` enum `Key` in `src/storage.rs`:

| Key | Storage type | Value | Written by |
|---|---|---|---|
| `Token` | Instance | `Address` of the SEP-41 token | `__constructor`, once |
| `Outstanding` | Persistent | `i128` sum of funded-but-unclaimed amounts | `fund`, `claim` |
| `Plan(BytesN<32>)` | Persistent, one entry per plan | `Plan { allocations, claimed, payer, total }` | `fund`, `claim` |

A `#[contracttype]` enum value is a vector whose first element is the variant name as a symbol, so the ledger keys are
`Vec[Symbol("Token")]`, `Vec[Symbol("Outstanding")]` and `Vec[Symbol("Plan"), Bytes(plan_id)]`. In the test snapshots (`test_snapshots/*.json`, written
by every run and not committed) the persistent entries appear with the symbols `Outstanding` and `Plan`, and the instance entry
with `Token`, each with `live_until` 1,555,200 right after funding at ledger 0.

Why this layout:

- The token never changes, so it sits in the instance entry, which is loaded on every call anyway.
- One persistent entry per plan means a plan can expire and be restored independently of others.
- The whole plan is one value, so a claim reads and writes one plan entry (about 2,960 bytes written at 16 recipients).
- `Outstanding` is one shared entry. Every `fund` and `claim` writes it, so concurrent calls on one deployment touch the same
  ledger entry and can conflict.

Plans are never removed. After the last claim the entry remains (with `claimed == total`), which keeps `PlanExists` true for that
id forever.

## TTL constants

| Constant | Value | At 5-second ledgers |
|---|---|---|
| `TTL_THRESHOLD` | 518,400 ledgers | 2,592,000 s = 30 days |
| `TTL_EXTEND_TO` | 1,555,200 ledgers | 7,776,000 s = 90 days |

`extend_ttl(threshold, extend_to)` does nothing while an entry's remaining TTL is at least `threshold`; once it falls below, the
entry is extended to `extend_to` ledgers from now. TTL is counted in ledgers, so the wall-clock figures assume 5-second ledgers
and change if the network's ledger time changes.

## Who extends what

| Call | Plan entry | `Outstanding` | Instance |
|---|---|---|---|
| `__constructor` | n/a | n/a | yes |
| `fund` | yes (new) | yes | yes |
| `claim` | yes | yes | yes |
| `get_plan`, `get_share` | yes | no | no |
| `extend_plan` | yes | yes | yes |
| `outstanding`, `token`, `plan_id`, `max_recipients` | no | no | no |

The source documents `bump_instance` as keeping the contract instance and its code alive.

## Worked example: `extend_plan_restores_the_full_ttl`

The test funds a plan, then reads the TTL of the contract's two persistent entries (the plan and `Outstanding`):

| Moment | Ledgers advanced | Plan TTL | `Outstanding` TTL |
|---|---|---|---|
| After `fund` | 0 | 1,555,200 | 1,555,200 |
| After advancing the ledger | 1,100,000 | 455,200 | 455,200 |
| After `extend_plan` | 1,100,000 | 1,555,200 | 1,555,200 |

455,200 is below the threshold (518,400), so `extend_plan` extends both entries to the full 1,555,200. Version 0.1.0 left
`Outstanding` at 455,200 here. An entry with, say, 600,000 ledgers left would be left alone. Extension begins to take effect once more than
1,036,800 ledgers (about 60 days) have passed since the last one.

## Archival and restoration

A persistent entry whose TTL runs out is **archived**, not deleted. It cannot be used by a transaction until it is **restored**,
and restoring costs a fee. For this contract:

| Entry expired | Effect | Recovery |
|---|---|---|
| A plan | `claim` and `get_plan` for it cannot run until it is restored. The funds are still held; the share is still the recipient's. The id is not freed | Restore the plan entry, then claim |
| `Outstanding` | Every `fund` and `claim` reads and writes it, so they cannot run until it is restored | Restore it |
| The instance | The contract is unusable (no token, no code) until restored | Restore the instance and its Wasm |

How to restore: simulate the call. Stellar RPC reports archived entries in the footprint; since Protocol 23 (CAP-0066)
restoration can happen automatically inside the invoke transaction (the restoration fee is still paid), and otherwise the
simulation returns a restore preamble to submit first. Use the `stellar` CLI's restore support or your own tooling. Follow the
simulation output of your RPC version.

**What the repository verifies.** The tests check that `extend_plan` restores the full TTL, that TTLs are set when plans are
written, and the numbers above. `shares_survive_archival_and_restoration` moves the ledger past the longest TTL, so every entry is
archived, and then checks that the outstanding total and the plan are intact, that a paid share still returns `AlreadyClaimed`, and
that the unpaid share is paid once. The test host emulates the automatic restoration of Protocol 23 and later; the same sequence has
not been run on a live network, where waiting out the TTL takes about 90 days. The Cascade SDK does not issue separate restore
operations.

## Operating rules

1. For a plan that may stay unclaimed longer than about 60 days, call `extend_plan(plan_id)` periodically. Anyone can; it costs
   the caller a fee.
2. `extend_plan` also extends `Outstanding` and the instance, which every plan of the deployment shares. One call for any live
   plan therefore keeps the shared entries alive, but each plan entry still needs its own call.
3. Monitor TTLs through RPC `getLedgerEntries` (it returns `liveUntilLedgerSeq` per entry) using the key encodings above.
4. Budget for restoration fees when planning long-lived deployments.
