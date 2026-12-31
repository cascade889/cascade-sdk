# Limitations and known gaps

Stated as facts about this release (0.1.0, pre-1.0). Each item says what is true, why, and what you can do. Items with an issue
link are tracked work.

## By design

| Limitation | Detail | What to do |
|---|---|---|
| No cancellation or refund | After `fund`, every recipient keeps its share. There is no admin, pause or sweep. If a recipient's key is lost, its share stays in the contract | Verify registry addresses before funding; fund per job with amounts you are willing to commit |
| One token per deployment | The token is set in the constructor and never changes | Deploy one contract per token |
| At most 16 recipients per plan | `MAX_RECIPIENTS` on both sides, measured at the cap in the cost test | Group services (for example, pay a sub-orchestrator that pays its own sub-agents off-chain) or fund several plans |
| Immutable plans | Recipients and amounts cannot be changed or extended after funding | Fund a second plan with a new job reference |
| Plans are never deleted | A plan id stays occupied after the last claim | Use a fresh job reference per payment |
| Claims are all-or-nothing per recipient | Each recipient is paid its whole share in one claim | none |
| The contract trusts its token | Re-entrancy and balance misreporting by the token are out of scope; fee-on-transfer behaviour is detected at funding | Choose a token you trust |
| Call traces are not proof | A trace only narrows who can be paid; shares come from the payer's registry and policy | Keep the registry and policy under the payer's control |

## Current implementation gaps

| Gap | Detail | Tracking |
|---|---|---|
| No audit | Neither repository has been audited, fuzzed or formally verified | Use testnet and local networks only |
| No mainnet use | There is no mainnet deployment and none is supported | |
| Archival and restoration | The SDK client does not issue or detect restore operations; no test exercises an archived plan | Contract issue "claim after archival and restoration" |
| `extend_plan` does not extend `Outstanding` | Only `fund` and `claim` extend the contract-wide total; long idle periods could archive it | Document and operate around it; see [Events and storage](reference/events-and-storage.md) |
| Single-entry contention | All `fund` and `claim` calls write `Outstanding` | Inherent to the current design |
| Only the Stellar Asset Contract is tested | Cost and behavior with other SEP-41 tokens are unmeasured | Contract issue "measure claim cost with a token other than the Stellar Asset Contract" |
| No durable reconciliation | The reconciliation loops are in-process; intent is not persisted | SDK issue "durable reconciliation store" |
| No event fetching helper | `decodeEvent` decodes; fetching is left to the caller | SDK issue "decode funding and claim events from RPC" |
| No `M...` or `W...` addresses | Rejected as recipients; not supported as sources | SDK issue "accept muxed addresses for payers and relayers" |
| Payer must be a `G` account in the SDK | `prepareFund` uses the payer as the transaction source and loads it with `getAccount` | |
| No fee strategy | Inclusion fee is `BASE_FEE`; no fee bump, no fee preview | SDK issue "fee and resource preview before signing" |
| No funding adapters | No x402 or MPP integration; the payer signs `fund` directly | |
| No policy files | Policies are passed as in-memory objects | SDK issue "policy files" |
| No property-based tests | Allocation is covered by example and vector tests | SDK issue "property tests for allocation" |
| No per-recipient view | A recipient's state is read from the whole plan | Contract issue "view for one recipient's claim state" |
| No plan contents in events | Indexers must call `get_plan` to learn recipients | Contract issue "emit plan contents on funding" |
| No deployment script | Deployment is manual (see the contract's deployment guide) | Contract issue "testnet deployment script" |
| One-off testnet run | A one-off testnet run is described in the repository README; it is not part of CI and was not repeated for this documentation | |
| Node.js only | The SDK uses `node:crypto` and `Buffer` | |
| Not published | The SDK is not on npm; install from source | |

## Numeric and encoding limits

- Amounts are `i128`; the SDK checks `0 <= amount <= 2^127 - 1`.
- Weights are integers in basis points; a recipient that rounds to zero is rejected rather than dropped.
- Job references and plan ids are exactly 32 bytes (64 lowercase hex characters).
- Canonical order is by address XDR bytes; mixed `G` and `C` ordering has no shared cross-repository vector.

## Operational facts

- The funding transaction is large relative to a claim: the cost test estimates about 4.1 lumens for `fund` at 16 recipients on its
  fee configuration, mostly rent for 90 days of storage. Claims are about 0.11 lumens.
- Each submission waits up to 60 seconds for confirmation; three attempts can take over three minutes.
- Reads (`getPlan`) are simulations against one RPC node; they are as trustworthy as that node.

## Reporting a gap

If you find behaviour that the documentation does not state, open an issue on the relevant repository (not for security
problems; see [Security](project/security.md)).
