# Glossary

**Allocation.** One `(recipient, amount)` pair in a plan. On-chain it is stored as an `AllocationStatus` with a `claimed`
flag.

**Archival.** A Soroban persistent ledger entry whose time to live has run out is archived: it is no longer readable until it
is restored. Cascade keeps plans in persistent storage and extends their TTL whenever they are touched. See
[Events and storage](reference/events-and-storage.md).

**Basis point (bps).** One hundredth of a percent. A policy's weights must total 10,000 bps. Constant `TOTAL_BPS`.

**Call graph.** The directed graph of which service called which during a job, as reported by the orchestrator:
`{ root, edges: [{ caller, callee }] }`. Untrusted input.

**Canonical order.** The order of addresses by their XDR bytes. Allocations are sorted into this order by the SDK and must
arrive in strictly ascending order at the contract. See [Concepts](concepts.md#canonical-address-order).

**Claim.** The contract call `claim(plan_id, recipient)` that pays one stored share. It needs no authorization, so a recipient
or any relayer can submit it.

**Constructor.** The contract's `__constructor(token)`, run once at deployment, which stores the settlement token.

**Contract id.** The `C...` address of a deployed Cascade contract. Supplied to the SDK as `CascadeConfig.contractId`.

**Fingerprint.** `planFingerprint(plan)`: a SHA-256 over the job reference, payer, total and ordered allocations, for records
kept by the application. It is not stored on-chain.

**Footprint.** The set of ledger entries a transaction reads and writes. Computed by simulation.

**Funding.** The contract call `fund(job_ref, payer, total, allocations)` that pulls the total from the payer and stores the
plan.

**Instance storage.** The single ledger entry shared by the whole contract. Cascade keeps only the token address there.

**Job reference (`job_ref`).** A 32-byte value chosen by the payer to identify a job. Together with the payer it determines the
plan id. The SDK's `deriveJobRef` hashes an application job id so the id itself is not published.

**Largest remainder.** The rounding method used by `allocateWeights`: floor every share, then give the leftover units one by
one to the shares with the largest fractional remainders.

**Orchestrator.** The agent or service that receives a job and delegates to others. It is the usual source of the call graph.

**Outstanding.** The contract's running total of funded-but-unclaimed amounts, readable through `outstanding()`.

**Payer.** The account that authorizes `fund` and supplies the tokens. In the SDK it is also the transaction source of the
funding transaction.

**Plan.** The payer-approved list of recipients and amounts, with its total and claim state.

**Plan id.** `sha256(XDR(payer address) || job_ref)`: the key under which the contract stores a plan.

**Policy.** The payer's map from service name to basis points.

**Reconciliation.** Comparing confirmed on-chain state with the plan the payer signed, before and after every submission.

**Recipient.** An address with a stored share in a plan.

**Registry.** The payer's map from service name to payee address. The only source of payee addresses.

**Relayer.** Any account that submits a `claim` and pays its fee on behalf of a recipient. The funds still go to the stored
recipient.

**RPC.** A Stellar RPC server (JSON-RPC) used to simulate, send and poll transactions and read ledger state.

**SAC (Stellar Asset Contract).** The built-in contract that exposes a classic Stellar asset (including native XLM) through the
SEP-41 token interface. The contract is tested with it.

**SEP-41.** The Soroban token interface (`transfer`, `balance`, and so on). Cascade settles in exactly one SEP-41 token per
deployment.

**Signer.** The object you inject into the SDK that signs transaction envelopes: `{ publicKey, signTransaction(xdr,
passphrase) }`. The SDK never sees secret keys.

**Simulation.** Running a transaction against current ledger state without committing it, to learn its footprint, resources,
fee and return value. `getPlan` reads state through simulation.

**Stroop.** One ten-millionth of a lumen (XLM). Seven-decimal tokens, including the native asset, use the same scale.

**TTL (time to live).** The ledger sequence until which a ledger entry stays live. Cascade extends entries to 1,555,200 ledgers
(about 90 days at 5-second ledgers) when fewer than 518,400 (about 30 days) remain.

**Weighted share.** `{ recipient, weightBps }`, the input to `allocateWeights`.
