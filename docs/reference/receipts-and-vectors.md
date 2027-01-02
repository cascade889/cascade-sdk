# Receipts and vectors

Modules `src/receipts.ts` and `src/vectors.ts`. Receipts are the SDK's typed view of what the contract returns and emits.

## Types

```ts
interface OnChainAllocation { recipient: string; amount: bigint; claimed: boolean }

interface OnChainPlan {
  payer: string;
  total: bigint;
  claimed: bigint;
  allocations: OnChainAllocation[];   // in the order stored on-chain (canonical)
}

type CascadeEvent =
  | { kind: "funded";  planId: string; version: number; payer: string; total: bigint; recipients: number }
  | { kind: "claimed"; planId: string; recipient: string; version: number; amount: bigint };
```

`planId` is lowercase hex (64 characters). Addresses are strkeys. `version` is the event schema version (`1` in this release).

## `decodePlan(val: xdr.ScVal): OnChainPlan`

Decodes the return value of the contract's `get_plan`. The on-chain value is a map with the keys `allocations`, `claimed`, `payer`,
`total`; each allocation is a map with `amount`, `claimed`, `recipient`. The function uses `scValToNative` and converts amounts
to `bigint`. It does no validation: a value of another shape produces undefined fields or throws a `TypeError`. `CascadeClient.getPlan`
calls it for you.

## `decodeEvent(topics: xdr.ScVal[], data: xdr.ScVal): CascadeEvent | null`

Pass the event's topic list and data value, as returned by RPC `getEvents` (`event.topic`, `event.value`).

| First topic | Expected topics | Expected data map | Result |
|---|---|---|---|
| Symbol `cascade_funded` | `[name, plan_id]` | `version`, `payer`, `total`, `recipients` | `{ kind: "funded", ... }` |
| Symbol `cascade_claimed` | `[name, plan_id, recipient]` | `version`, `amount` | `{ kind: "claimed", ... }` |
| anything else, or no topics | | | `null` |

Notes:

- It identifies events by the first topic only. It does **not** check which contract emitted the event, so filter by contract id in
  the RPC request (or compare `event.contractId`) first.
- It does not check `version`. `CascadeClient.getReceipts` does: it skips events whose version is not `SUPPORTED_EVENT_VERSION` (1).
  If you call `decodeEvent` yourself, compare `version` before trusting other fields.
- If the first topic matches but the remaining topics or data are missing, the underlying conversion throws; wrap decoding of
  untrusted streams in `try`/`catch`.
- Events emitted by the settlement token in the same transaction (for example `transfer`) return `null`.

Observed result for a funded event built from fixtures:

```json
{"kind":"funded","planId":"68ff68762e8b8488ee039c19732bb888f865f155efb83c9ec2c9779c1e6cef41","version":1,
 "payer":"GBB2OLTRIQAXMLPWNNUME3P334TIFKXMT4SHJ3FEME7EESQPXL6TZAU6","total":"100","recipients":3}
```

(`total` is a `bigint`; it is printed as a string here because JSON cannot carry `bigint`.) The wire layout is documented on
[Events and storage](events-and-storage.md).

## `CascadeReceipt`

```ts
type CascadeReceipt = CascadeEvent & { id: string; ledger: number; closedAt: string; txHash: string };
```

What `CascadeClient.getReceipts` returns: a decoded event plus where it happened. `id` is the RPC event id, `closedAt` the ledger
close time as the RPC reports it.

## `matchesPlan` and `reconcile`

See [Reconciliation](reconciliation.md). `matchesPlan(onChain, plan)` compares payer, total and each allocation's recipient and
amount by index; `reconcile` wraps it and splits allocations by claim state.

## Shared test vectors

`src/vectors.ts` exports vectors so that other implementations, and the contract's tests, can check themselves against the SDK.

### `weightVectors: WeightVector[]`

```ts
interface WeightVector {
  name: string;
  total: string;                                         // bigint as a string
  shares: { index: number; weightBps: number }[];        // input order; a repeated index is a repeated recipient
  expected: Record<number, string>;                      // expected amount per recipient index
}
```

| Name | Total | Shares (index: bps) | Expected (index: amount) |
|---|---|---|---|
| even three-way split with leftover | 100 | 0: 3334, 1: 3333, 2: 3333 | 0: 34, 1: 33, 2: 33 |
| repeated recipient is merged before rounding | 10 | 0: 2500, 1: 5000, 0: 2500 | 0: 5, 1: 5 |
| exact basis points | 1000000 | 0: 7000, 1: 2000, 2: 1000 | 0: 700000, 1: 200000, 2: 100000 |

The SDK test maps each index to `addr(index)` and checks that the amounts sum to the total. Because leftover units depend on
canonical order, which depends on the concrete addresses, the test compares the sorted list of amounts with the sorted list of
expected amounts rather than matching by index.

### `planIdVector`

```ts
{ payer: "GBB2OLTRIQAXMLPWNNUME3P334TIFKXMT4SHJ3FEME7EESQPXL6TZAU6",
  jobRef: "026ab639c21df8aa80e5789370a9db1b8b524b776fd8a0c2ba71efb377ecc7d9",
  planId: "8516ca937f7e37a1b972d1112befbb25ee0246560df2d5819314ad53fb044b6a" }
```

The payer is the key pair from the seed `Buffer.alloc(32, 10)`; a test key that has never been used on any network. The
contract's test `plan_id_matches_sdk_vector` contains the same three values.

### `orderVector: readonly string[]`

Four `G` addresses in canonical (ascending) order:

```
GBXHUHG5FGYLPD6RHL2MKWMP572O6KUXCZXDZJXS4T57ZTMAKBN7DWXN
GCATS5YOVB6ROX2WUNKGNQ2MP3GMXDMKSG2O4N5CLX3A6W4PZGZZI55U
GDFJHLAXAUMHA4OWPOB4P7YO72AQR2HMIUYFOXLXE2DZGM633K7HZDQP
GDWUSKGGFDI4FRXK5EBTRECZSVQSSWJHHJOGH6JWG3AUMFFMQ435DIAG
```

The SDK test sorts them (reversed first) with `compareAddresses` and expects this list. The contract's
`host_order_matches_sdk_order_vector` asserts the host's `Address` ordering agrees.

### Using the vectors

- Re-implementing the SDK in another language: reproduce all three, and fail your build if they differ.
- Changing allocation, plan id or ordering rules: update the vectors in both repositories in the same change. See
  [Adding a feature](../developer/adding-a-feature.md#changes-that-cross-the-repositories).
