# Cascade

Cascade splits one Stellar payment into verifiable payouts for every service that contributed to a multi-agent job.

A job often passes through an orchestrator agent, several tools and sub-agents. The party that pays for the job (the
payer) wants to approve a fixed list of recipients and shares once, fund it in a single transaction, and know that each
recipient can later collect exactly its own share and nothing else. Cascade is the pair of components that do this on
Stellar: a Soroban contract that holds the funds and pays each stored share once, and a TypeScript SDK that turns a job's
call graph and a payment policy into the exact plan that is signed.

This documentation covers both repositories. It is written for people who will pay through Cascade, claim from it,
integrate it into software, review it, or contribute to it.

## The problem

Payment protocols for agents settle one payer to one payee. A multi-agent job does not look like that. The orchestrator
that received the job calls a scraper and a summarizer, the summarizer calls a model provider, and each of them expects
to be paid. Doing this with separate payments forces the payer to sign and fund many transactions, and gives the
recipients no shared, checkable record of what the payer agreed to.

Cascade changes the shape of that flow:

1. The payer approves **one plan**: a token, a total, and an ordered list of `(recipient, amount)` pairs.
2. One `fund` transaction moves the total from the payer into the contract and stores the plan. The payer's signature
   covers every argument, so the approved recipients and amounts cannot be altered afterwards.
3. Each recipient (or anyone relaying on its behalf) calls `claim` and receives exactly the stored amount, once.

## Who this is for

| You are | You want to | Start here |
|---|---|---|
| A payer or an orchestrator operator | Pay a set of services from one funded plan | [Payers and orchestrators](guides/payers.md) |
| A recipient, or a relayer acting for one | Collect a share and confirm it was paid | [Recipients and relayers](guides/recipients.md) |
| A developer integrating Cascade into an application | Build plans, sign, submit, decode receipts | [Integrators and developers](guides/integrators.md) |
| A reviewer or security reviewer | Check what is guaranteed, and what is not | [Reviewers and security reviewers](guides/reviewers.md) and the [threat model](security/threat-model.md) |
| A maintainer or contributor | Change the code, run CI, cut a release | [Maintainers and contributors](guides/maintainers.md) |

## What Cascade does

- **Validates a call graph** against a registry of services that the payer trusts, rejecting cycles, duplicate edges,
  unknown services and services that were never reachable from the job's root.
- **Computes exact allocations.** Shares can be given as exact minor units or as basis points. Basis points are merged per
  recipient, rounded down, and the leftover units are assigned by largest remainder with a deterministic tie-break, so
  equivalent plans always produce the same amounts. All arithmetic uses `bigint` and is checked against the contract's
  `i128` range.
- **Derives identifiers** for a job (`job_ref`) and for the stored plan (`plan_id = sha256(payer || job_ref)`), identically
  in the SDK and the contract. Shared test vectors keep the two in step.
- **Funds a plan atomically.** `fund` checks the plan, pulls the full total from the payer, stores the plan, and emits a
  versioned `cascade_funded` event. If anything fails nothing is stored and nothing moves.
- **Pays each recipient once.** `claim` pays only the stored recipient and amount. The caller can be anyone, because the
  caller cannot change the destination or the amount.
- **Reconciles under uncertainty.** The SDK checks confirmed on-chain state before every submission, so a lost RPC
  response does not lead to a second funding or a second claim.
- **Survives a restart.** `fundDurably` and `claimDurably` write each transaction's hash to a store before sending it, so a
  process that dies can be started again and will find what it already sent.
- **Shows the cost first.** `previewFund` returns the fee before the payer signs.
- **Fetches and decodes receipts** (`get_plan` results and the two event types) into typed values.

## What Cascade does not do

These are deliberate boundaries of this release. They are stated plainly so that nobody has to discover them in
production.

- It does **not** verify that a call trace is true. A trace from an agent is an input to the payer's policy; it never grants
  a share. Shares come from the payer's policy and registry.
- It does **not** cancel or refund a funded plan. After `fund`, every recipient keeps its stored share.
- It does **not** support more than one token per deployment, or more than 16 recipients per plan.
- It does **not** include an x402 or MPP funding adapter. The payer signs the `fund` transaction directly.
- It does **not** run a hosted service. Integrators bring their own RPC endpoint, accounts and signer.
- It has **no admin, no upgrade entry point and no pause switch**.
- It has **not been audited**, and it has **not been deployed to mainnet**.
- It does **not** accept `M...` (muxed) or `W...` (muxed contract) addresses as recipients in the SDK.

See [Limitations and known gaps](limitations.md) for the complete list with the reasons behind each item.

## Status

Cascade is pre-1.0 and not on npm. The contract is verified by host tests and by a compiled-Wasm cost test
against mainnet per-transaction limits; the SDK is verified by unit tests with an in-memory chain. A one-off testnet run
of the example is described in the repository README; the default test suites and the documentation here do not require a
network. Use testnet and local networks only.

## How the pieces fit

```
                      payer's trusted inputs                         off-chain (SDK)
   +-----------------------------------------------------+   +--------------------------------+
   | call graph (from the orchestrator)                  |   | validateCallGraph              |
   | service registry  { name -> G/C address }           |-->| sharesFromPolicy               |
   | policy            { name -> basis points }          |   | allocateWeights / allocateExact|
   +-----------------------------------------------------+   | buildPlan  ->  Plan            |
                                                             | summarizePlan (shown to payer) |
                                                             +---------------+----------------+
                                                                             | signed fund(job_ref, payer, total, allocations)
                                                                             v
                                                             +--------------------------------+
                                  SEP-41 token  <----------->| Cascade contract (on-chain)    |
                                  (one per deployment)       | plans, claims, outstanding     |
                                                             | events: cascade_funded/claimed |
                                                             +---------------+----------------+
                                                                             | claim(plan_id, recipient)  (recipient or relayer)
                                                                             v
                                                             tokens move to the stored recipient
                                                                             |
                                          getPlan / events  ---> reconcile(plan, onChain)   (SDK)
```

| Repository | Role | Documentation |
|---|---|---|
| [cascade-sdk](https://github.com/cascade889/cascade-sdk) | Call-graph validation, allocation, plan building, transaction preparation, reconciliation, receipt decoding | This site (built from its `docs/` folder) |
| [cascade-contract](https://github.com/cascade889/cascade-contract) | Soroban contract: funding, custody, claims, events | [Contract documentation](https://github.com/cascade889/cascade-contract/tree/main/docs) |

The contract stays small on purpose. Call-chain parsing and allocation policy live in the SDK, and the contract only
enforces that the plan the payer authorized is stored immutably, fully funded and paid out exactly once per recipient.

## Where to go next

- New here: read [Concepts and worked numbers](concepts.md), then run the [Quick start](quick-start.md), which needs no
  network.
- Looking for a definition: the [Glossary](glossary.md).
- Something failed: [Troubleshooting](troubleshooting.md) and the [error reference](reference/errors.md).
- Planning a deployment: [Compatibility](compatibility.md), [Limitations](limitations.md) and the
  [threat model](security/threat-model.md).
