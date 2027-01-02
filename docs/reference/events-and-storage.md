# Events and storage

This page describes what the contract writes to the ledger and emits, and how the SDK reads it. The contract repository carries
the authoritative pages with the same facts: [Events](https://github.com/cascade889/cascade-contract/blob/main/docs/events.md)
and [Storage and TTL](https://github.com/cascade889/cascade-contract/blob/main/docs/storage-and-ttl.md).

## Events

Every event carries a `version` field (currently `1`). The data is a map with alphabetically sorted keys.

| Event | Topics | Data |
|---|---|---|
| `cascade_funded` | `Symbol("cascade_funded")`, `plan_id` (`BytesN<32>`) | `payer: Address`, `recipients: u32`, `total: i128`, `version: u32` |
| `cascade_claimed` | `Symbol("cascade_claimed")`, `plan_id`, `recipient: Address` | `amount: i128`, `version: u32` |

- `cascade_funded` is emitted once per successful `fund`. `recipients` is the number of allocations.
- `cascade_claimed` is emitted once per successful `claim`, for the recipient paid.
- The settlement token also emits its own events (for example a `transfer`) in the same transaction. They come from the token
  contract id, not Cascade's.
- Events do not list the allocations of a plan. Read them with `get_plan`. (An event that lists them is a contract Wave issue.)

The SDK's `decodeEvent(topics, data)` returns a typed `CascadeEvent` for these two and `null` for anything else; see
[Receipts and vectors](receipts-and-vectors.md).

## Storage layout

The contract uses three keys, defined by the `#[contracttype]` enum `Key` in `src/storage.rs`:

| Key | Storage type | Value | Written by |
|---|---|---|---|
| `Token` | Instance | The settlement token `Address` | The constructor, once |
| `Outstanding` | Persistent | `i128`: sum of funded-but-unclaimed amounts | `fund`, `claim` |
| `Plan(plan_id)` | Persistent, one entry per plan | `Plan { allocations, claimed, payer, total }` | `fund`, `claim` |

A `#[contracttype]` enum value is a Soroban vector whose first element is the variant name as a symbol: the keys are
`Vec[Symbol("Token")]`, `Vec[Symbol("Outstanding")]` and `Vec[Symbol("Plan"), Bytes(32)]`.

The plan is stored whole: a claim rewrites the whole entry. At 16 recipients, `claim` writes about 2,960 bytes in total
([cost](https://github.com/cascade889/cascade-contract/blob/main/docs/cost.md)).

## TTL policy

Constants in `src/storage.rs`:

| Constant | Value | Duration at 5-second ledgers |
|---|---|---|
| `TTL_THRESHOLD` | 518,400 ledgers | 30 days |
| `TTL_EXTEND_TO` | 1,555,200 ledgers | 90 days |

`extend_ttl(threshold, extend_to)` extends an entry to `TTL_EXTEND_TO` **only if its remaining TTL is below** `TTL_THRESHOLD`.
Calls made soon after a previous extension therefore do nothing. TTLs are counted in ledgers, so the wall-clock durations change
if the ledger close time changes.

| Call | Extends |
|---|---|
| `__constructor` | Instance |
| `fund` | The new plan entry, `Outstanding`, the instance |
| `claim` | The plan entry, `Outstanding`, the instance |
| `get_plan` | The plan entry (a side effect of reading it) |
| `extend_plan` | The plan entry, `Outstanding`, the instance |
| `get_share` | The plan entry (a side effect of reading it) |

The test `extend_plan_restores_the_full_ttl` shows this. After funding, both persistent entries (the plan and `Outstanding`)
have a TTL of 1,555,200. After 1,100,000 ledgers both read 455,200; after `extend_plan` both read 1,555,200 again. (An extension happens only once fewer than 518,400 ledgers remain, that is, after more than
1,036,800 ledgers without a touch.)

## Archival and restoration

A persistent entry whose TTL runs out is archived: it cannot be used until it is restored, and restoring costs a fee. For Cascade
this means:

- A plan nobody touches for about 90 days can be archived. An archived entry is not deleted, so the id is not freed for reuse.
- A claim that touches an archived plan (or an archived `Outstanding`) needs the restoration to be part of the transaction's
  footprint. The simulation tells you; follow the RPC's guidance (a restore preamble, or automatic restoration since
  Protocol 23, depending on the node).
- The SDK's `CascadeClient` does **not** handle a restore preamble: if the node asks for a separate restore transaction, send
  it with another tool (for example the stellar CLI) and then claim. Support in the client is a [Wave issue](../wave-issues.md).
- The contract test suite archives a partly claimed plan, restores it and claims the remaining share. Shares paid before
  archival stay paid.

Practical advice: have the payer, the orchestrator or any interested party call `extend_plan` for plans that are still unclaimed
well before the 90-day mark. It extends `Outstanding` as well. In the cost test, where the entries were freshly written, `extend_plan` is estimated at 320 stroops for 16 recipients (it had
nothing to extend); extending an entry that is close to expiry also pays rent for the extension.

## Contention

Every `fund` and `claim` writes the single `Outstanding` entry. Soroban applies transactions in parallel only when their
footprints do not conflict, so concurrent `fund` or `claim` transactions on one deployment can conflict with each other. They
remain correct; a conflicting transaction waits or is retried by the network or the client.

## Reading state off-chain

| Need | Use |
|---|---|
| One plan | `CascadeClient.getPlan` (simulation of `get_plan`) |
| One recipient's share | The contract's `get_share(plan_id, recipient)` |
| A plan's fundings and claims | `CascadeClient.getReceipts(planId, { startLedger })` |
| Events of every plan | RPC `getEvents` with the contract id, decoded with `decodeEvent` |
| Raw entry and TTL | RPC `getLedgerEntries` with the key encodings above |
| Total unclaimed | `outstanding()` |
