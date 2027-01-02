# FAQ

## Concept

**What does Cascade do in one sentence?**
It stores a payer-approved split of one payment among several recipients in a Soroban contract and pays each recipient its
share exactly once when they (or a relayer) claim it.

**Why not just send several payments?**
Several payments need several signatures and fundings, and give recipients no single record of what was approved. With Cascade
the payer signs one `fund` call whose arguments are the whole plan, and the contract holds the money until each recipient claims.

**Does the contract know about agents or call traces?**
No. It sees addresses and amounts. The SDK validates call graphs and applies the payer's policy off-chain.

**Who decides who gets paid and how much?**
The payer, through its registry (who may be paid) and policy (how much). A call graph from an agent only limits who can be paid;
it cannot add a recipient.

**Is the call graph checked on-chain?**
No. Only the final plan is, and it is checked structurally (count, order, positivity, exact sum), not semantically.

## Using it

**Can I cancel a plan or get my money back?**
No. This release has no cancellation, refund, admin or upgrade function. Every recipient keeps its stored share.

**What happens if a recipient never claims?**
The share stays in the contract. Keep the plan's storage alive with `extend_plan` if you expect a long delay; see
[Events and storage](reference/events-and-storage.md).

**Who can call `claim`?**
Anyone. The recipient and amount come from the stored plan, so the caller cannot redirect funds. The caller pays the fee.

**Can I fund the same job twice?**
No: the plan id is `sha256(payer || job_ref)`, so the same payer and job reference collide (`PlanExists`), even after all shares
are claimed. Use a new job reference for each payment.

**Can another account block my plan id?**
No. Your address is part of the id.

**How many recipients can a plan have?**
Up to 16. The cost test measures the contract at that size within mainnet per-transaction limits.

**Which tokens work?**
Any single SEP-41 token chosen at deployment; the Stellar Asset Contract is the one that is tested. Tokens that keep a fee on
transfer are rejected at funding.

**Which amount unit do I use?**
The token's smallest unit, as `bigint`. For a 7-decimal token, 1.0 token is `10_000_000n`.

**Why did my 3,334 / 3,333 / 3,333 split give someone 34?**
Floors sum to 99, so one unit is left, and it goes to the largest remainder. See the worked example in
[Concepts](concepts.md#basis-point-allocation-allocateweights).

**Why is the plan list not in the order of my policy?**
Allocations are sorted into canonical address order because the contract requires strictly ascending order.

**What if a service would get zero?**
The SDK rejects the plan (`ZERO_PAYOUT`) instead of silently dropping that service. Raise the total or the weight, or remove it.

**Can the same service appear twice in a policy?**
Yes, with different service names mapped to the same address; their weights merge before rounding.

**Can I use a contract (`C...`) address as a recipient?**
Yes. The payer must be a `G` account in the current SDK.

**Do I need a trustline?**
If the token is a classic asset (through its Stellar Asset Contract) and the recipient is a `G` account, the recipient needs a
trustline for the asset or the claim fails. The claim stays available.

## Operations

**Does it work on mainnet?**
It has not been reviewed or deployed there and should only be used on testnet and local networks.

**How do I deploy it?**
See the contract repository's [deployment guide](https://github.com/cascade889/cascade-contract/blob/main/docs/deployment.md).

**How much does it cost?**
At 16 recipients, the cost test measures about 1.45 million instructions for `fund` and about 1.10 million for `claim`, against a
limit that the test sets at 50 million. Fee estimates from the test environment are in [Compatibility](compatibility.md#measured-cost);
simulate on your network for the real figure.

**Does the SDK retry for me?**
`fundWithReconciliation` and `claimWithReconciliation` retry up to three times, always reading confirmed state first. They never
resubmit blindly.

**What if my process dies after submitting?**
If you used `fundDurably`, call it again with the same plan and store. It finds the transaction that was sent and returns its
result. `fundWithReconciliation` also reads the chain first, but it does not know about a transaction that is still in flight.

**How do I know a claim happened?**
The plan's allocation shows `claimed: true`, the recipient's token balance rises, and `cascade_claimed` is emitted.

**Can I see plans without calling the contract?**
Events show that a plan was funded or claimed (with the totals) but not who the recipients are; read the plan with `get_plan`.

## Project

**Is there a hosted service?**
No. You bring your RPC endpoint, accounts and signer.

**Is it audited?**
No.

**How do I report a security problem?**
Privately, through GitHub's "Report a vulnerability" on the repository's Security tab.

**How do I contribute?**
See [Maintainers and contributors](guides/maintainers.md) and [Wave issues](wave-issues.md).

**Who maintains it?**
The GitHub account [cascade889](https://github.com/cascade889).
