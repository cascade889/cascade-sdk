# Troubleshooting

Find the symptom, read the cause, apply the fix. Messages quoted here are the SDK's or the toolchain's actual text. For code
tables see [Errors](reference/errors.md).

## Install and tooling

| Symptom | Cause | Fix |
|---|---|---|
| `npm ci` fails with a lockfile error | `package.json` and `package-lock.json` differ | Do not edit one by hand; regenerate with `npm install` and commit both |
| `npm run example` prints `Error: Set CASCADE_CONTRACT_ID to a testnet Cascade contract (see README)` | The variable is unset | Deploy a contract and export `CASCADE_CONTRACT_ID`; see the [deployment guide](https://github.com/cascade889/cascade-contract/blob/main/docs/deployment.md) |
| `tsx` or Node cannot resolve `@stellar/stellar-sdk` from a script you wrote outside the repository | Node resolves packages relative to the script's folder | Put the script inside the repository (it is not committed) or install the dependency next to it |
| A script using top-level `await` fails with `Top-level await is currently not supported with the "cjs" output format` | The script is treated as CommonJS | Name it `.ts` inside this repository (its `package.json` has `"type": "module"`) or use `.mts` |
| `eslint .` or `vitest run` takes minutes | Cold caches or a busy machine | Wait; run one test file with `npx vitest run test/<file>` |
| `cargo` cannot link the `cdylib` on Windows with the GNU toolchain | Toolchain limitation | Use the MSVC toolchain: `cargo +stable-x86_64-pc-windows-msvc test --locked` |
| `stellar contract build` fails or `stellar contract info` reports `xdr value max length exceeded` | stellar-cli older than 30 reading soroban-sdk 30 output | Install stellar-cli 30 or later |
| The cost test panics with `run stellar contract build first` | The Wasm is not under `$CARGO_TARGET_DIR/wasm32v1-none/release/` | Build it, and make sure `CARGO_TARGET_DIR` is the same for the build and the test |
| `Blocking waiting for file lock on build directory` | Another cargo process uses the same target directory | Wait, or use a separate `CARGO_TARGET_DIR` |

## Building a plan

| Symptom | Cause | Fix |
|---|---|---|
| `Cycle detected through a -> b` | The graph has a cycle or self call | Fix the trace |
| `Duplicate edge a -> b` | Same edge twice | Deduplicate |
| `Service "x" is not in the registry` | A service in the trace is unknown to the payer | Add it to the registry or reject the trace |
| `Service "x" is not reachable from root "r"` | An edge exists that cannot be reached from the root | Fix the root or remove the edge |
| `Policy pays "x", which is not part of this job's call graph` | The policy names a service not in the validated graph | Remove it from the policy |
| `weights total N bps, expected 10000` | Policy weights do not sum to 10,000 | Adjust; remember weights of repeated recipients add up |
| `Recipient G... would receive 0. Raise the total, raise its weight, or drop it from the plan.` | Rounding gave a recipient nothing | Follow the message |
| `At most 16 recipients, got N` | Too many recipients after merging | Group services or split plans |
| `Allocations sum to X, expected Y` | Exact amounts do not add up | Correct them (`allocateExact`/`buildPlan`) |
| `total is outside the contract's i128 range` | Total above `2^127 - 1` or negative | Use a smaller `bigint` |
| `jobRef must be 64 lowercase hex characters` | Wrong length or upper-case hex | Use `deriveJobRef` |
| `INVALID_POLICY: $.services[1].bps: ...` | A field of the policy document is wrong | Fix each listed path; the message names all problems at once |
| `... would receive X, minimum is Y` (`BELOW_MINIMUM`) | The total is too small for the policy's minimum amounts | Raise the total or change the policy |
| `Not a valid G or C address: ...` | Typo, truncated key, or an `M...`/`W...` address | Use a plain `G`/`C` address |

## Connecting

| Symptom | Cause | Fix |
|---|---|---|
| Constructor throws `Cannot connect to insecure Soroban RPC server if allowHttp isn't set` | `http://` URL | Use HTTPS, or `allowHttp: true` for a local node |
| `RPC reports "..." but config expects "..."` (`NETWORK_MISMATCH`) | The RPC node serves a different network | Fix `rpcUrl` or `networkPassphrase` together |
| `getPlan`/`prepareFund` fails to load the account | The source account does not exist on this network | Fund the account (Friendbot on testnet) |

## Funding

| Symptom | Cause | Fix |
|---|---|---|
| `simulation incorrect: ...` with `Error(Contract, #1)` | `PlanExists`: this payer and job reference are already funded | Read the plan; if it is yours, you are done; otherwise use a new job reference |
| `simulation incorrect: ...` with `Error(Contract, #8)` | `NotSorted`: allocations were not in canonical order | Build them with the SDK (`allocateExact` or `allocateWeights`) |
| `simulation incorrect: ...` with `Error(Contract, #10)` | `TokenMismatch`: the token did not deliver the full amount | Use a token without transfer fees. A different number may come from the token itself |
| Simulation fails inside the token (insufficient balance, not authorized) | The payer lacks tokens or a trustline | Fund the payer account in the contract's token |
| `Plan <id> exists on-chain with different contents` (`PLAN_CONFLICT`) | The id is taken by a plan with other recipients or amounts | Stop. Use a new job reference. Check how your system produced two different plans for one job |
| `Plan not confirmed after 3 attempts: ...` (`NOT_CONFIRMED`) | Every attempt failed or never appeared on-chain | Read the embedded last error; check balances, fees and RPC health; read the plan before retrying |
| `... is not a readable intent record` (`STORE_ERROR`) | A file in the intent directory was edited or damaged | Look up the plan on-chain first, then remove the file by hand if the plan is settled |
| `The RPC node did not accept the transaction after 5 tries` | The node kept answering `TRY_AGAIN_LATER` | Wait or use another RPC node, then run the same call again |
| `Submission rejected` | `sendTransaction` returned status `ERROR` | Check the payer's sequence number, fee and balance; the error XDR is in the message |
| `Transaction <hash> ended as NOT_FOUND` | Not seen within 60 seconds (congestion, low fee, node lag) | Wait, then call the same function again; it reads state first. Look the hash up in an explorer |
| `Transaction <hash> ended as FAILED` | The transaction ran and reverted | Find the contract error in the transaction result; see the code table |

## Claiming

| Symptom | Cause | Fix |
|---|---|---|
| `Plan <id> is not funded` | Wrong plan id, contract id or network, or not funded yet | Check all three |
| `<address> is not a recipient of plan <id>` | The address is not in the plan | Use the plan's allocation addresses (normalized upper case) |
| `Error(Contract, #4)` (`AlreadyClaimed`) | Share already paid | Nothing to do |
| The claim reverts inside the token | Missing trustline or restricted account | Fix it; the claim stays available |
| `Claim not confirmed after 3 attempts: ...` | Each submission failed | Read the embedded error; read the plan |
| Simulation reports that a restore is needed, or a ledger entry is archived | The plan or `Outstanding` expired | Restore the footprint with the stellar CLI or your tooling, then claim. The SDK does not do this; see [Events and storage](reference/events-and-storage.md#archival-and-restoration) |

## Decoding

| Symptom | Cause | Fix |
|---|---|---|
| `decodeEvent` returns `null` | Not a Cascade event (for example the token's `transfer`) | Expected |
| `decodeEvent` throws | A Cascade first topic but missing topics or data | Ensure you pass the event's real `topic` and `value`; wrap in `try`/`catch` |
| `decodePlan` returns undefined fields | The value is not a `Plan` map | Check you decoded the result of `get_plan` of this contract |

## Still stuck

1. Run the reproduction in the [Quick start](quick-start.md); if that works, the problem is in the inputs to your integration.
2. Read the plan on-chain with `CascadeClient.getPlan` and compare with your `Plan` through `reconcile`.
3. Open an issue with the command, the full output and versions (no keys or secrets). Security problems go through the private
   report flow (see [Security](project/security.md)).
