# Compatibility

Versions below are read from `package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock` and the CI workflows.

## Version matrix

| Component | Version | Source |
|---|---|---|
| Cascade SDK (`@cascade889/cascade-sdk`) | 0.1.0 (unreleased, not on npm) | `package.json` |
| Cascade contract crate (`cascade-contract`) | 0.1.0 (unreleased, `publish = false`) | `Cargo.toml` |
| Stellar protocol | 30 (the contract is built with soroban-sdk 30) | `Cargo.toml`, repository README |
| `soroban-sdk` | 30.0.0 (exact requirement string `"30.0.0"`; lockfile resolves `soroban-env-host` 30.0.1) | `Cargo.toml`, `Cargo.lock` |
| Rust, minimum | 1.91 (`rust-version`) | `Cargo.toml` |
| Rust used for the recorded runs | 1.99.1 (stable, MSVC) | this documentation's runs |
| Wasm target | `wasm32v1-none` | CI, cost test |
| `stellar-cli` for building Wasm | 30 or later; CI uses 30.0.1 | contract CI |
| Node.js | 20 or later (`engines`); CI runs 20 and 22; documentation commands also run on 24.15.0 | `package.json`, CI |
| `@stellar/stellar-sdk` | 17.5.0 (exact) | `package.json` |
| TypeScript | 6.0.3 | `package.json` |
| vitest | 5.1.2 | `package.json` |
| ESLint | 10.16.0, with `@eslint/js` 10.0.1 and `typescript-eslint` 8.74.0 | `package.json` |
| tsx | 4.23.16 | `package.json` |
| `@types/node` | 26.6.11 | `package.json` |
| Module format | ESM only (`"type": "module"`), `exports` has a single `.` entry | `package.json` |
| TypeScript target | ES2022, `module` and `moduleResolution` `NodeNext`, strict, `noUncheckedIndexedAccess` | `tsconfig.json` |
| License | Apache-2.0 (both repositories) | `LICENSE`, manifests |

The SDK and the contract are developed as a pair at the versions above. Use the SDK and contract from matching revisions: the
plan id derivation, canonical order, argument encoding and event layout must agree, and there is no version negotiation between
them.

## Token compatibility

| Token | Status |
|---|---|
| Stellar Asset Contract (native lumen or a classic asset) | Tested (contract suite and cost test) |
| Other SEP-41 token contracts | Not tested in this release. Behavior depends on the token; `fund` requires the full amount to arrive (fee-on-transfer tokens fail with `TokenMismatch`) and `claim` requires `transfer` to succeed. A cost measurement with a non-SAC token is a Wave issue |
| Tokens whose issuer can freeze, claw back or restrict transfers | Work, with the issuer's powers applying to the contract's balance and to recipients |

One token per deployment; to pay in several tokens deploy several contracts.

## Address compatibility

| Kind | Payer | Recipient |
|---|---|---|
| `G...` account | Yes (required by the SDK client) | Yes |
| `C...` contract | No in the SDK client (payer is the transaction source); the contract itself accepts any `Address` | Yes in both |
| `M...` muxed account | No as payer. Accepted as the fee source of a claim, where it resolves to its base `G...` account | No (`INVALID_ADDRESS`) |
| `W...` muxed contract (Protocol 30) | No | No (`INVALID_ADDRESS`) |

## Measured cost

From `tests/wasm_cost.rs`, run for this documentation against the compiled Wasm (10,678 bytes) with a Stellar Asset Contract token
at the 16-recipient cap. The test environment enforces mainnet per-transaction limits. The fee column is the host's estimate with the
test environment's fee configuration (including rent for the entries written); a live network's figures differ, and simulation
through RPC gives the real value for a given transaction.

| Call | Instructions | Memory bytes | Write entries | Write bytes | Read entries (in memory) | Event bytes | Fee estimate (stroops) |
|---|---|---|---|---|---|---|---|
| `fund` | 1,209,230 | 1,305,138 | 5 | 3,032 | 9 | 508 | 41,029,671 |
| `claim` | 958,930 | 1,291,538 | 4 | 2,960 | 7 | 464 | 1,145,866 |
| `get_plan` | 483,692 | 1,232,084 | 0 | 0 | 3 | 0 | 339 |
| `extend_plan` | 456,967 | 1,227,909 | 0 | 0 | 4 | 0 | 320 |

The test fails if any call needs 50,000,000 instructions or more, which leaves room for tokens that cost more than the Stellar
Asset Contract. 41,029,671 stroops is 4.1029671 lumens; 1,145,866 stroops is 0.1145866 lumens. The much larger `fund` figure
reflects rent for newly written persistent entries for the TTL set at funding. Reproduce with the commands on the
[contract cost page](https://github.com/cascade889/cascade-contract/blob/main/docs/cost.md).

## Network compatibility

Testnet and local networks only. The default test suites need no network. The example needs testnet RPC, Horizon and Friendbot.
Mainnet is out of scope until the code has been reviewed.

## Browser and runtime notes

The SDK imports `node:crypto` (`createHash`) and uses Node's `Buffer`, so it targets Node.js. Running it in a browser requires a
bundler that supplies those; this is not tested.
