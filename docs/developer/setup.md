# Setup and environment

This page gets a development machine ready for both repositories. Commands are the ones used by CI.

## SDK (TypeScript)

Requirements: Node.js 20 or later (CI runs 20 and 22; the documentation commands were also run on 24.15.0) and npm.

```sh
git clone https://github.com/cascade889/cascade-sdk
cd cascade-sdk
npm ci
```

Use `npm ci`, not `npm install`: the lockfile pins every dependency and `@stellar/stellar-sdk` is pinned to exactly 17.5.0.

| Script | Command it runs | Purpose |
|---|---|---|
| `npm run typecheck` | `tsc --noEmit` | Type check `src`, `test`, `examples`, `vitest.config.ts` with strict settings and `noUncheckedIndexedAccess` |
| `npm run lint` | `eslint .` | ESLint with `@eslint/js` recommended and `typescript-eslint` recommended; ignores `dist` and `node_modules` |
| `npm test` | `vitest run` | Runs `test/**/*.test.ts` (10 files, 75 tests) |
| `npm run build` | `tsc -p tsconfig.build.json` | Compiles `src` to `dist` with declarations |
| `npm run example` | `tsx examples/three-agents.ts` | Testnet run; needs `CASCADE_CONTRACT_ID` |

Run one test file: `npx vitest run test/allocation.test.ts`. Watch mode: `npx vitest`. Search by name:
`npx vitest run -t "ties go to"`.

On a loaded machine the first `eslint .` and `vitest run` can each take a minute or more; this is normal. The package manager
cache and temp folders can be redirected with `npm_config_cache` and `TMP`/`TEMP` if your default drive is small.

### Environment variables

Only the example reads variables; the library takes a `CascadeConfig`. See [Configuration](../reference/configuration.md) and
copy `.env.example` (names only) if you use a dotenv loader. Never commit a filled-in `.env`.

## Contract (Rust)

Requirements:

| Tool | Version | Why |
|---|---|---|
| Rust | 1.91 or later (`rust-version` in `Cargo.toml`) | Compile the crate; CI uses the stable channel |
| Target `wasm32v1-none` | with Rust | Compiled contract Wasm |
| `stellar-cli` | 30 or later | `stellar contract build` for soroban-sdk 30; CI installs 30.0.1 |
| `soroban-sdk` | 30.0.0 (exact, from `Cargo.toml`/`Cargo.lock`) | Contract SDK, with `testutils` for tests |

```sh
git clone https://github.com/cascade889/cascade-contract
cd cascade-contract
rustup target add wasm32v1-none
cargo test --locked
```

| Command | Purpose |
|---|---|
| `cargo fmt --all --check` | Formatting |
| `cargo clippy --locked --all-targets -- -D warnings` | Lints, warnings are errors |
| `cargo test --locked` | 19 host tests (the cost test is ignored) |
| `stellar contract build` | Compile the Wasm to `target/wasm32v1-none/release/cascade_contract.wasm` |
| `cargo test --locked --release --test wasm_cost -- --ignored --nocapture` | Cost test against mainnet per-transaction limits |

On Windows, if the GNU toolchain cannot link the `cdylib`, use the MSVC toolchain: `cargo +stable-x86_64-pc-windows-msvc test --locked`.
The cost test finds the Wasm under `$CARGO_TARGET_DIR` (or the crate's `target/`) at
`wasm32v1-none/release/cascade_contract.wasm`.

`cargo test` writes JSON snapshots under `test_snapshots/` (listed in `.gitignore`); they are not committed.

## Editor setup

Nothing project-specific is required. The TypeScript config is `tsconfig.json` (editor and type check) and
`tsconfig.build.json` (emit). ESLint uses the flat config in `eslint.config.js`.

## Two repositories side by side

Clone both next to each other when you change anything shared. The shared vectors live in the SDK (`src/vectors.ts`) and are
repeated as constants in the contract's `tests/funding.rs`; they are not loaded across repositories.

## Local network

The default tests need no network. To exercise the contract against a local ledger, run the Stellar Quickstart container and
use `Networks.STANDALONE`, with `allowHttp: true` in `CascadeConfig` because local RPC endpoints are plain HTTP. No local-network
test is part of CI.
