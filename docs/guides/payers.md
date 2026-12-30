# Payers and orchestrators

1. Keep a registry of the services you are willing to pay: `{ name: "G..." }`.
2. Validate the call graph for the job with `validateCallGraph`. Unknown services, cycles, duplicate edges and services not
   reachable from the root are rejected.
3. Write the policy in basis points and turn it into shares with `sharesFromPolicy`, then `allocateWeights` (or
   `allocateExact` with exact amounts).
4. `buildPlan` and show `summarizePlan(plan)` to whoever signs.
5. `fundWithReconciliation` checks on-chain state before each attempt, so a lost RPC response never funds a plan twice.

Plans hold up to 16 recipients and settle in the token the contract was deployed with. After funding there is no
cancellation: each recipient keeps its share.
