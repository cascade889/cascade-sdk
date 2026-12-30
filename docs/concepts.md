# Concepts and worked numbers

**Plan.** The payer, a token total and an ordered list of `(recipient, amount)` pairs. It is stored once and never changes,
apart from claim flags.

**Plan id.** `sha256(payer ScVal XDR || job_ref)`. The payer is part of the id, so no one else can occupy it. Funding the same
job reference twice fails with `PlanExists`.

**Registry and policy.** The registry maps service names to payee addresses and belongs to the payer. The policy says how many
basis points each service earns. A call trace only tells the SDK which services took part; it never grants a share.

## Worked example: rounding

Total 100 units, three services with weights 3334, 3333 and 3333 basis points (sum 10,000):

| Service | Weight | `total * weight / 10,000` | Remainder | Final |
|---|---|---|---|---|
| A | 3334 | 33 | 3,400 | 34 |
| B | 3333 | 33 | 3,300 | 33 |
| C | 3333 | 33 | 3,300 | 33 |

Each amount is floored (99 in total), and the 1 leftover unit goes to the largest remainder, which is A. Ties go to the
lower address in canonical order, so equivalent plans always give the same result.

## Worked example: merged recipients

Total 10, with service X listed twice at 2,500 bps and service Y at 5,000 bps. X merges to 5,000 bps before rounding, so X
gets 5 and Y gets 5.

## Worked example: testnet run

Total 10,000,000 stroops (1 XLM), weights 5,000 / 3,000 / 2,000 give 5,000,000 / 3,000,000 / 2,000,000 stroops. After one
`fund` and three `claim` calls, the balances of the three recipients changed by exactly those amounts.

## Zero payouts

A recipient whose share rounds to zero is rejected with `ZERO_PAYOUT`. Raise the total, raise its weight or drop it.
