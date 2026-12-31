# Concepts and worked numbers

This page defines the ideas Cascade is built on and works through each one with numbers. Every figure below was produced
by running the SDK code in this repository (`src/allocation.ts`, `src/plan.ts`, `src/graph.ts`) or the contract tests, not
estimated by hand. Where an address appears it is a deterministic test key (see [Test keys](#test-keys-used-in-the-examples)).

## Plan

A plan is what the payer approves and what the contract stores:

| Field | Type | Meaning |
|---|---|---|
| `payer` | address | The account that authorizes and funds the plan |
| `total` | `i128` | Token units (the token's smallest unit) moved from the payer into the contract |
| `allocations` | list of `(recipient, amount)` | Who gets what; at most 16 entries |
| `claimed` | `i128` | Sum of shares already paid (starts at 0) |

A plan is created once by `fund` and never edited. Only the `claimed` counter and each allocation's `claimed` flag change,
and only when `claim` pays a share.

Rules every plan satisfies on-chain (enforced by `src/plan.rs`, and pre-checked by the SDK):

- at least 1 and at most 16 allocations;
- every amount strictly positive;
- recipients in **strictly ascending canonical order**, which also rules out duplicates;
- amounts sum **exactly** to `total`;
- the Cascade contract itself is not a recipient.

## Job reference and plan id

The payer chooses a 32-byte `job_ref`. The SDK offers `deriveJobRef(jobId)`, which is `sha256("cascade:v1:" + jobId)`; the
contract accepts any 32 bytes. The contract stores the plan under:

```
plan_id = sha256( XDR(ScVal::Address(payer)) || job_ref )
```

Because the payer is part of the id, nobody else can occupy a payer's id by funding first. Because the plan is never deleted,
funding the same `(payer, job_ref)` twice fails with `PlanExists`, even after every share has been claimed.

Worked example, using the vector shared by the SDK (`planIdVector`) and the contract test `plan_id_matches_sdk_vector`:

| Input | Value |
|---|---|
| payer | `GBB2OLTRIQAXMLPWNNUME3P334TIFKXMT4SHJ3FEME7EESQPXL6TZAU6` |
| `job_ref` | `026ab639c21df8aa80e5789370a9db1b8b524b776fd8a0c2ba71efb377ecc7d9` |
| `plan_id` | `8516ca937f7e37a1b972d1112befbb25ee0246560df2d5819314ad53fb044b6a` |

The XDR of a `G` address is 44 bytes (`00000012 00000000` then the 32-byte key preceded by its key type) and of a `C` address
is 40 bytes (`00000012 00000001` then 32 bytes). `deriveJobRef("invoice-42")` is
`ccf3cfd5b910cf68eb379edbe12e76052db5de464659dc78266196557ebbe4ca`.

## Registry, call graph and policy

Three inputs describe a job, and they have different levels of trust:

| Input | Who controls it | Trust |
|---|---|---|
| **Registry** `{ service -> address }` | The payer | Trusted. It decides who may ever be paid |
| **Call graph** `{ root, edges }` | The orchestrator, from its own trace | Untrusted. It can only say which registered services took part |
| **Policy** `{ service -> basis points }` | The payer | Trusted. It decides how much each service earns |

`validateCallGraph(graph, registry)` accepts the graph only if it is a directed acyclic graph over services in the registry,
with no duplicate edges and every service reachable from the root. `sharesFromPolicy(validated, policy)` then refuses any
policy entry that names a service outside the validated graph. A trace therefore narrows who *can* be paid; it never makes
anyone payable.

A service with several callers is fine (a DAG):

```
orchestrator -> search -> db
orchestrator -> llm    -> db
```

`validateCallGraph` returns services in depth-first discovery order, root first: `orchestrator, search, db, llm`.

## Canonical address order

Recipients are ordered by the XDR bytes of their address: first the address kind (`G` accounts before `C` contracts, because
the `ScAddress` discriminant is 0 for accounts and 1 for contracts), then the 32 key bytes. This is the same ordering the
Soroban host uses when it compares two `Address` values, and the contract requires allocations in strictly ascending order.

For the six test recipients `R0` to `R5` (below), the canonical order is:

```
R4 < R1 < R5 < R0 < R3 < R2
```

A sorted mix of two `G` and two `C` addresses (`G...CATS`, `G...CFIR`, `C...AAQC`, `C...D777`) comes out as
`GCATS < GCFIR < CAAQC < CD777`: both `G` keys first. The contract test `host_order_matches_sdk_order_vector` checks the
host order against `orderVector` for four `G` addresses; ordering across `G` and `C` addresses is by the same byte rule but
has no shared vector.

## Allocation

### Exact allocation: `allocateExact`

Amounts are given in token units. Repeated recipients (compared after normalization) are summed, the result must be non-empty,
within 16 entries, contain no zero amounts, and sum to `total`. Example with total 30 where `R1` appears twice (once in lower
case):

| Input | Amount |
|---|---|
| R2 | 10 |
| R1 | 5 |
| R1 (lower case) | 15 |

Output, canonical order: `R1` 20, `R2` 10. Sum 30.

### Basis-point allocation: `allocateWeights`

Weights are non-negative integers in basis points (1 bp = 0.01%) and must total exactly 10,000 after merging repeated
recipients. For each recipient the SDK computes `floor(total * weight / 10,000)` and keeps the remainder
`(total * weight) mod 10,000`. The units still unassigned (`total` minus the sum of floors) are handed out one each to the
recipients with the **largest remainders**; equal remainders are ordered by canonical address order. Output is in canonical
order.

**Example A: total 100, weights R0 3334, R1 3333, R2 3333**

| Recipient | Weight | `total * weight` | Floor | Remainder |
|---|---|---|---|---|
| R0 | 3334 | 333,400 | 33 | 3,400 |
| R1 | 3333 | 333,300 | 33 | 3,300 |
| R2 | 3333 | 333,300 | 33 | 3,300 |

Floors sum to 99, so 1 unit is left. R0 has the largest remainder and receives it. Result in canonical order: R1 33, R0 34,
R2 33 (sum 100).

**Example B: the same total with the extra basis point on R2 (3333, 3333, 3334).** Now R2 has the largest remainder and gets
the unit: R1 33, R0 33, R2 34.

**Example C: a tie. Total 3, R0 5000 and R1 5000.** Floors are 1 and 1; remainders are both 5,000; 1 unit is left. The tie is
broken by canonical order, and R1 sorts before R0, so R1 gets it: R1 2, R0 1.

**Example D: several leftover units. Total 7 over four recipients at 2500 each.** Each floor is 1 (remainder 7,500 for all),
leaving 3 units. All remainders tie, so the first three in canonical order get one each: R1 2, R0 2, R3 2, R2 1.

**Example E: unequal remainders. Total 1,000,003, weights R0 3333, R1 3333, R2 3334.**

| Recipient | Floor | Remainder |
|---|---|---|
| R0 | 333,300 | 9,999 |
| R1 | 333,300 | 9,999 |
| R2 | 333,401 | 2 |

Floors sum to 1,000,001; 2 units are left; R0 and R1 have the largest remainders. Result: R1 333,301, R0 333,301,
R2 333,401. The 3334 weight receives no extra unit because its remainder is tiny.

**Example F: no rounding at all. Total 10,000,000, weights 5000, 3000, 2000** give 5,000,000 / 3,000,000 / 2,000,000 (the
three-agent demo).

**Example G: repeated recipient merged before rounding. Total 10, R0 2500, R1 5000, R0 2500.** R0's weights merge to 5000, so
R0 5 and R1 5. Rounding the two R0 entries separately would have produced different leftovers, which is why merging happens
first.

**Example H: leftover goes to the largest remainder. Total 1,001, weights R0 4000, R1 3500, R2 2500.** Floors are 400, 350,
250 (remainders 4,000, 3,500, 2,500); 1 unit is left and goes to R0: R1 350, R0 401, R2 250.

Because merging, flooring, remainder ranking and the tie-break depend only on the multiset of `(address, weight)` pairs,
**reordering the input never changes the output**. The test `ties go to the canonical-first address and input order does not
matter` checks this.

### Zero payouts

A recipient with a positive weight whose floor-plus-remainder share is 0 is rejected with `ZERO_PAYOUT`. Example: total 10,
R0 9999 bps and R1 1 bps. R1's floor is 0 and its remainder is the smallest, so R0 takes the leftover unit and R1 ends with 0.
The error message names the recipient and the remedies: raise the total, raise the weight, or drop the recipient.
(Recipients whose weight is 0 are simply left out of the plan.)

## Test keys used in the examples

The unit tests (`test/helpers.ts`) derive `addr(i)` from the ed25519 seed `Buffer.alloc(32, i + 1)`. These keys have never been
used on any network and must not be.

| Name | Address |
|---|---|
| R0 | `GCFIRY65OQE7DFP5KLNS2PF2LVZMUZYJX4OZIEQ36N2IQANUB5XVYOJR` |
| R1 | `GCATS5YOVB6ROX2WUNKGNQ2MP3GMXDMKSG2O4N5CLX3A6W4PZGZZI55U` |
| R2 | `GDWUSKGGFDI4FRXK5EBTRECZSVQSSWJHHJOGH6JWG3AUMFFMQ435DIAG` |
| R3 | `GDFJHLAXAUMHA4OWPOB4P7YO72AQR2HMIUYFOXLXE2DZGM633K7HZDQP` |
| R4 | `GBXHUHG5FGYLPD6RHL2MKWMP572O6KUXCZXDZJXS4T57ZTMAKBN7DWXN` |
| R5 | `GCFIOX77D2ZYIUKXPLGVV7XEAVCWK2G5PSE6BEEGHICVPPD26SPRPPVB` |

## A complete plan

Registry `orchestrator = R0`, `search = R1`, `llm = R2`, `db = R3`; the graph above; policy `orchestrator 5000, search 3000,
llm 2000` (the `db` service took part but the payer chose not to pay it). Total 10,000,000 units, payer
`GBB2OLTRIQAXMLPWNNUME3P334TIFKXMT4SHJ3FEME7EESQPXL6TZAU6`, job reference `deriveJobRef("invoice-42")`:

```
Plan d56dbb7740ce9ccacd59ecccf23afe02d8f4b86c070783eb00be73d217b1e85c
Payer GBB2OLTRIQAXMLPWNNUME3P334TIFKXMT4SHJ3FEME7EESQPXL6TZAU6
Total 1.0000000 to 3 recipient(s)
  GCATS5YOVB6ROX2WUNKGNQ2MP3GMXDMKSG2O4N5CLX3A6W4PZGZZI55U  0.3000000
  GCFIRY65OQE7DFP5KLNS2PF2LVZMUZYJX4OZIEQ36N2IQANUB5XVYOJR  0.5000000
  GDWUSKGGFDI4FRXK5EBTRECZSVQSSWJHHJOGH6JWG3AUMFFMQ435DIAG  0.2000000
```

This is the output of `summarizePlan(plan)` with the default 7 decimals. The list is in canonical order (R1, R0, R2), not in
policy order. The plan fingerprint (`planFingerprint`, a hash for application-side records) is
`5115c9404f6a52b0285cd42c6496b62ca74ff718af377a3a5ac98d257f6a704c`.

## Lifecycle of a plan

| State | How it is reached | What changes on-chain |
|---|---|---|
| Does not exist | Before `fund` | `get_plan` returns `PlanNotFound` |
| Funded, nothing claimed | `fund` succeeds | Total moves payer -> contract; plan stored; `outstanding` += total; `cascade_funded` emitted |
| Partly claimed | Some `claim` calls | Each call: share flagged claimed, `claimed` += amount, `outstanding` -= amount, tokens move contract -> recipient, `cascade_claimed` emitted |
| Fully claimed | Last `claim` | `claimed == total`. The plan entry remains, so the id stays occupied |

`outstanding()` always equals the sum of `total - claimed` over all plans, and the contract's token balance covers it.

## Reconciliation

Networks lose responses. A client that sends `fund` and never hears back cannot know whether the plan exists. The SDK's rule
is: **read confirmed state before every submission**. If the plan is already on-chain and equals what the payer signed, the
work is done; if a *different* plan holds the id, raise `PLAN_CONFLICT`; otherwise submit again. Claims follow the same rule.
See [Reconciliation reference](reference/reconciliation.md) for the exact loops.

## Where numbers come from

Costs and limits (16 recipients, instruction counts, fees) are measured in the contract repository; see
[Compatibility](compatibility.md) for the cost table summary and the
[contract cost page](https://github.com/cascade889/cascade-contract/blob/main/docs/cost.md) for the full measurement.
