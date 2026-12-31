# Release checklist

Nothing has been released yet: the SDK is version 0.1.0 (`package.json`), not on npm, and the contract crate is `0.1.0` with
`publish = false`. This checklist describes how a release is prepared; the people who tag and publish are the repository
maintainers, and the steps involving GitHub or npm are done by them.

## Versioning

Semantic versioning. While the version is below 1.0.0, a minor bump may break the SDK API; a contract change that alters the
interface, an error code, a storage key or an event layout is a breaking change for deployed instances and for the SDK.
Because the contract has no upgrade function, a new contract version is a new deployment with a new contract id and a
separate plan namespace.

## Before tagging

SDK:

- [ ] `npm ci && npm run typecheck && npm run lint && npm test && npm run build` pass on Node 20 and 22
- [ ] `package.json` `version` updated; `CHANGELOG.md` entry moved from "unreleased" to the version
- [ ] README, `docs/` and examples match the code (quick-start script runs; error table lists every code)
- [ ] `files` in `package.json` is `dist`, `README.md`, `LICENSE`; check with `npm pack --dry-run` that no secrets, `.env` or
      tests are included
- [ ] `@stellar/stellar-sdk` pin is intentional; compatibility table in [Compatibility](../compatibility.md) updated

Contract:

- [ ] `cargo fmt --all --check`, clippy with `-D warnings`, `cargo test --locked` pass
- [ ] `stellar contract build` succeeds with the CI's stellar-cli version
- [ ] `cargo test --locked --release --test wasm_cost -- --ignored --nocapture` passes; cost tables in `docs/cost.md`, the
      SDK docs and the README match the new output
- [ ] `Cargo.toml` `version`, `CHANGELOG.md` and the interface table updated
- [ ] Event `version` constant bumped if any event layout changed
- [ ] The spec in the built Wasm matches the contract reference (functions, errors, events, storage keys)

Both:

- [ ] The shared vectors agree (the plan id and order vectors pass in both suites)
- [ ] No `.env`, key, seed phrase or token in the working tree or history
- [ ] Documentation says what changed and, for the contract, whether existing deployments are affected
- [ ] Testnet or local networks only. Do not publish mainnet addresses

## Publishing (maintainers)

1. Merge the release pull request on `main` with CI green.
2. Create the version tag and release notes from the changelog entry.
3. SDK: publish the package to npm when the maintainers decide it is ready; until then the install instructions stay "build from
   source".
4. Contract: record the Wasm hash of the released build and the SDK version it is paired with in the release notes, so
   integrators can check they run the pair that was tested together.
5. Update the "Install" sections in both READMEs.

## After a release

- Re-run the example against a fresh testnet deployment when the contract changed, and record the outcome in the README.
- Close the Wave issues that the release completed and update the issue pages.
- Announce only facts: what changed, the verified results, and the known limitations.
