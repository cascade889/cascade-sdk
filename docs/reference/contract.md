# Contract reference

See the contract repository's [README](https://github.com/cascade889/cascade-contract#interface) for the function table and
`src/plan.rs` for error codes.

| Error | Code | Meaning |
|---|---|---|
| `PlanExists` | 1 | The plan id is already funded |
| `PlanNotFound` | 2 | Unknown plan id |
| `NotRecipient` | 3 | Address has no share in the plan |
| `AlreadyClaimed` | 4 | The share was paid |
| `EmptyPlan` | 5 | No allocations |
| `TooManyRecipients` | 6 | More than 16 |
| `InvalidAmount` | 7 | An amount is zero or negative |
| `NotSorted` | 8 | Allocations are not strictly ascending by address |
| `SumMismatch` | 9 | Amounts do not sum to the total |
| `TokenMismatch` | 10 | The contract received less than the total |
| `Overflow` | 11 | Integer overflow |
| `InvalidRecipient` | 12 | The contract itself is listed as a recipient |
| `NotInitialized` | 13 | No token is stored for this deployment |
