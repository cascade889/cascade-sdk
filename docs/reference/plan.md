# Plans

Module `src/plan.ts`. A `Plan` is the off-chain object the payer signs: identifiers, payer, total and canonically ordered
allocations.

```ts
interface Plan {
  jobRef: string;          // 64 lowercase hex chars; sent to fund()
  planId: string;          // sha256(payer ScVal XDR || jobRef), 64 hex chars
  payer: string;           // normalized G... or C... address
  total: bigint;
  allocations: Allocation[];   // merged, validated, canonically sorted
}
```

## `deriveJobRef(jobId: string): string`

Returns `sha256("cascade:v1:" + jobId)` as 64 lowercase hex characters. The job id is your application's identifier (an invoice
number, a UUID). Only the hash is ever sent on-chain. The same `jobId` always gives the same reference, and different ids give
different references; the prefix `cascade:v1:` namespaces the hash.

```ts
deriveJobRef("invoice-42")
// "ccf3cfd5b910cf68eb379edbe12e76052db5de464659dc78266196557ebbe4ca"
```

The contract accepts any 32 bytes as `job_ref`; you may supply your own value to `buildPlan` instead, as long as it is 64
lowercase hex characters. Do not derive it from low-entropy, guessable ids if the id itself must stay private: a hash of a
guessable string can be recomputed by anyone.

## `derivePlanId(payer: string, jobRef: string): string`

Returns `sha256(addressBytes(normalizeAddress(payer)) || bytes(jobRef))` in hex: the id under which the contract stores the plan,
identical to the contract's `plan_id(payer, job_ref)`. `jobRef` must be 64 lowercase hex characters, otherwise `INVALID_PLAN`
(`jobRef must be 64 lowercase hex characters`; upper-case hex is rejected too). The payer's case and whitespace do not matter.

The shared vector (`planIdVector`): payer `GBB2OLTRIQAXMLPWNNUME3P334TIFKXMT4SHJ3FEME7EESQPXL6TZAU6` and job reference
`026ab639c21df8aa80e5789370a9db1b8b524b776fd8a0c2ba71efb377ecc7d9` give
`8516ca937f7e37a1b972d1112befbb25ee0246560df2d5819314ad53fb044b6a`.

## `buildPlan(input): Plan`

```ts
buildPlan({ jobRef: string; payer: string; total: bigint; allocations: Allocation[] }): Plan
```

1. Checks `jobRef` (`INVALID_PLAN`) and that `total` is within the `i128` range (`INVALID_AMOUNT`).
2. Normalizes the payer (`INVALID_ADDRESS`).
3. Derives `planId`.
4. Re-runs `allocateExact(total, allocations)`, so hand-built allocations are merged, checked, summed and sorted exactly like
   allocator output. This is where `SUM_MISMATCH`, `ZERO_PAYOUT`, `TOO_MANY_RECIPIENTS` and a non-positive total surface.

`buildPlan` does not contact a network and does not check that the payer holds the funds.

## `summarizePlan(plan: Plan, decimals = 7): string`

Returns the text a payer should read before signing:

```
Plan d56dbb7740ce9ccacd59ecccf23afe02d8f4b86c070783eb00be73d217b1e85c
Payer GBB2OLTRIQAXMLPWNNUME3P334TIFKXMT4SHJ3FEME7EESQPXL6TZAU6
Total 1.0000000 to 3 recipient(s)
  GCATS5YOVB6ROX2WUNKGNQ2MP3GMXDMKSG2O4N5CLX3A6W4PZGZZI55U  0.3000000
  GCFIRY65OQE7DFP5KLNS2PF2LVZMUZYJX4OZIEQ36N2IQANUB5XVYOJR  0.5000000
  GDWUSKGGFDI4FRXK5EBTRECZSVQSSWJHHJOGH6JWG3AUMFFMQ435DIAG  0.2000000
```

`decimals` is the token's decimal places (7 for the native lumen and most classic assets). With `decimals = 2` the same total is
`100000.00`; with `0` amounts print as plain integers. The summary shows no asset code or contract id: show those alongside it.

## `planFingerprint(plan: Plan): string`

SHA-256 (hex) of the JSON of `[jobRef, payer, total (string), [[recipient, amount (string)], ...]]`. Use it as a stable key in
your own records and to detect whether two plan objects are identical. It is not stored on-chain and is not the plan id. Any
change to a recipient, an amount, the total, the payer or the job reference changes it.

## Plan versus on-chain plan

`Plan` is what you intend; `OnChainPlan` (from `decodePlan`) is what the contract returned and also contains claim state. Compare
them with `matchesPlan` or `reconcile` ([Receipts](receipts-and-vectors.md), [Reconciliation](reconciliation.md)).
