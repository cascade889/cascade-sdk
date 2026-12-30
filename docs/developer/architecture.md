# Architecture and cost

```
call graph + registry + policy
        |  validateCallGraph, sharesFromPolicy, allocateWeights, buildPlan   (SDK, off-chain)
        v
signed fund(job_ref, payer, total, allocations)  ---> Cascade contract: pulls total, stores plan
        |
claim(plan_id, recipient)  (recipient or relayer)  ---> token transfer to the stored recipient
        |
getPlan / events  ---> reconcile(plan, onChain)                              (SDK)
```

Storage: token address in instance storage; plans and the outstanding total in persistent storage, extended to about 90 days
on every touch.

Cost at the 16-recipient cap (soroban-sdk 30, Stellar Asset Contract): `fund` about 1.45M instructions, `claim` about 1.10M,
Wasm 25,184 bytes. Details and the command to reproduce are in the contract's `docs/cost.md`.
