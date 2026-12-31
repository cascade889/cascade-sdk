# Security and threat model

This page states what Cascade protects, who it assumes can do what, and the residual risks. It is derived from the source of
both repositories. It is not an audit: **Cascade has not been audited and has not been deployed to mainnet. Use testnet and
local networks only.**

## Assets

| Asset | Where it lives | Why it matters |
|---|---|---|
| Tokens held for unclaimed shares | The Cascade contract's balance of its settlement token | The funds owed to recipients |
| The payer's approval | The signed `fund` transaction | Binds recipients and amounts |
| Plan integrity | Persistent contract storage | Recipients rely on the stored amounts |
| Payer's registry and policy | The payer's own systems | Decide who can ever be paid and how much |
| Signing keys | The payer's signer | Outside the SDK; the SDK never holds them |
| Plan and job metadata | Public ledger | Reveals payer, recipients and amounts |

## Actors and trust

| Actor | Trusted for | Not trusted for |
|---|---|---|
| Payer | Choosing the registry, policy and total | Nothing else; the payer cannot change a plan after funding |
| Orchestrator / agents | Nothing. Their call graph is data | Naming who gets paid, or how much |
| Recipient | Nothing; its address and amount are fixed at funding | |
| Relayer | Nothing. It can submit claims, and only pay stored recipients | |
| Contract deployer | Choosing the token at deployment | After deployment the deployer has no privileges: there is no admin or upgrade function |
| Settlement token (SEP-41 contract) | Honest transfers and balances; not freezing or clawing back | The issuer of a classic asset may hold freeze or clawback powers |
| RPC node | Returning true ledger data and simulation results | A node that lies about state can mislead the SDK's reconciliation |
| Signer implementation | Signing only what it is shown | |

## Trust boundaries

1. **Agent output to payer policy.** A call trace crosses from untrusted to trusted only through `validateCallGraph` against the
   payer's registry, and through the payer's own policy. A trace can drop a payee; it cannot add one or change a share.
2. **SDK to chain.** The SDK builds and simulates; the payer's signer authorizes; the contract validates again. The contract
   does not trust the SDK's output: it re-checks counts, ordering, positivity and the exact sum.
3. **Contract to token.** The contract calls `transfer` and `balance` on the one token fixed at deployment.

## Threats and mitigations

| # | Threat | Mitigation | Residual risk |
|---|---|---|---|
| T1 | A recipient list different from what the payer approved gets funded | `payer.require_auth()` covers all arguments of `fund`; a different list is a different authorization | The payer must read the summary before signing; a compromised signer can approve anything |
| T2 | Someone else registers a payer's plan id first | The payer's address is part of the id | None identified |
| T3 | The same plan is funded twice | Duplicate ids fail with `PlanExists`, also after all shares are claimed | None |
| T4 | A recipient is paid twice or paid the wrong amount | The claim flag is set before the transfer; destination and amount come from storage | None identified; the token is trusted |
| T5 | A caller redirects a claim | `claim` takes only `(plan_id, recipient)`; the recipient must already be in the plan | None. Front-running a claim only pays the same recipient earlier |
| T6 | A fee-on-transfer token makes the contract owe more than it holds | Received amount must equal the total (`TokenMismatch`) | Tokens that misreport balances in other ways are not detected |
| T7 | Integer overflow in sums | `checked_add`, `i128` range checks in the SDK, `overflow-checks = true` | None identified |
| T8 | A failing recipient (for example no trustline, or a contract that rejects the transfer) blocks others | Each claim is a separate call; failure reverts only that call | The failing recipient's share stays unclaimable until the cause is fixed |
| T9 | Funds locked forever (lost recipient key, wrong address in the registry) | None by design: there is no cancellation | Accepted limitation; verify addresses before funding |
| T10 | Tokens sent directly to the contract address | They are not tracked in `outstanding` and cannot be withdrawn | Do not send tokens to the contract outside `fund` |
| T11 | Storage archival makes a plan unusable | TTL extended on every touch; `extend_plan` is public | Nobody is obliged to extend; `extend_plan` does not extend the `Outstanding` entry, which only `fund` and `claim` extend; restoration is not exercised by tests |
| T12 | Plan contention on one deployment | None | All `fund` and `claim` calls write the same `Outstanding` entry, so concurrent transactions on one deployment can conflict and be retried |
| T13 | A cyclic or duplicated graph inflates payouts | `validateCallGraph` rejects cycles, duplicate edges, unreachable and unregistered services | None identified |
| T14 | Prototype-style registry keys (`toString`, `__proto__`) | Lookups use `Object.hasOwn` | None identified |
| T15 | Lost RPC responses cause double submission | State is read before every submission | A lying RPC node can defeat this; use an RPC you trust |
| T16 | Signing for the wrong network | `assertNetwork` compares the passphrase before preparing | The check trusts the node's own report of its passphrase |
| T17 | Replayed or altered signed transactions | Soroban authorization binds network, contract, function and arguments; transactions have a 60-second timeout (`setTimeout(60)`) and a sequence number | None identified |
| T18 | Token issuer freezes or claws back | Not mitigated by Cascade | Choose a token whose issuer you trust; a frozen contract balance blocks all claims for that token |
| T19 | Privacy: plan details are public | `deriveJobRef` hashes the application job id; descriptions and traces stay off-chain | Payer, recipients, amounts and timing are public |
| T20 | Compromised dependency | `@stellar/stellar-sdk` is pinned to an exact version; lockfiles are committed | Standard supply-chain risk; run `npm ci` |

## Out of scope

- Whether a service really did the work it is paid for.
- Dispute resolution, refunds, escrow release conditions or milestone payouts.
- Legal, tax and compliance treatment of payments.
- Key management for signers, wallets and relayers.
- Availability of RPC providers.
- Mainnet operation.

## Secrets and data handling

- The SDK takes no secret keys. Signers are injected; the example generates throwaway keys in memory and writes nothing to disk.
- `.env.example` in each repository lists names only. Never commit `.env` files, keys, seed phrases or tokens.
- Do not put identifying customer data or call payloads in `jobId` strings you later publish; only the hash from
  `deriveJobRef` reaches the ledger, but the plan's recipients and amounts are public.
- Logs: `summarizePlan` prints addresses and amounts only. Error messages contain addresses and plan ids, no secrets.

## Reporting vulnerabilities

Use the repository's Security tab and choose "Report a vulnerability". Do not open public issues for security problems.
