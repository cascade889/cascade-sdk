# Continuous integration

Each repository has two workflows. `.github/workflows/ci.yml` has one job and runs on every pull request and on pushes to
`main`, with read-only repository permissions (`permissions: contents: read`). `.github/workflows/docs.yml` builds the
[documentation site](#documentation-site).

## SDK workflow: "typecheck, lint, test, build"

| Item | Value |
|---|---|
| Triggers | `pull_request`, `push` to `main` |
| Runner | `ubuntu-latest` |
| Matrix | Node.js 20 and 22 |
| Cache | `actions/setup-node` with `cache: npm` |

Steps, in order, each failing the job if it fails:

1. `actions/checkout@v4`
2. `actions/setup-node@v4` with the matrix Node version
3. `npm ci` (installs exactly what `package-lock.json` pins)
4. `npm run typecheck` (`tsc --noEmit` over `src`, `test`, `examples`, `vitest.config.ts`)
5. `npm run lint` (`eslint .`)
6. `npm test` (`vitest run`, no network)
7. `npm run build` (`tsc -p tsconfig.build.json`)

The job does not run the example, so no CI step touches a network or needs a secret. The documentation
has its own workflow, described [below](#documentation-site).

Reproduce locally with the same four commands:

```sh
npm ci && npm run typecheck && npm run lint && npm test && npm run build
```

## Contract workflow: "fmt, clippy, test, wasm"

| Item | Value |
|---|---|
| Triggers | `pull_request`, `push` to `main` |
| Runner | `ubuntu-latest` |
| Toolchain | Rust stable via `dtolnay/rust-toolchain@stable` with `rustfmt`, `clippy` and target `wasm32v1-none` |
| Cache | `Swatinem/rust-cache@v2` |
| Stellar CLI | `stellar/stellar-cli@v30.0.1` |

Steps:

1. `actions/checkout@v4`
2. Install Rust stable with components and target; restore the Rust cache
3. `cargo fmt --all --check`
4. `cargo clippy --locked --all-targets -- -D warnings`
5. `cargo test --locked` (19 host tests)
6. Install stellar-cli 30.0.1 (soroban-sdk 30 builds contract Wasm only through stellar-cli 30 or later)
7. `stellar contract build`
8. `cargo test --locked --release --test wasm_cost -- --ignored --nocapture` (the Wasm cost test against mainnet limits)

`--locked` makes cargo fail instead of changing `Cargo.lock`, so a dependency change must be committed deliberately.

## Documentation site

`.github/workflows/docs.yml` is the same in both repositories. It runs when `docs/`, `guide/` or the workflow itself changes.

| Job | Runs on | What it does |
|---|---|---|
| `build docs site` | Pull requests and `main` | `npm ci --ignore-scripts` and `npm run build` in `guide/`. It fails if `SUMMARY.md` lists a missing page or a page links to a missing file |
| `publish docs site` | `main` only | Deploys the build to GitHub Pages. Only this job has `pages: write` |

The site is generated from `docs/`, so there is one copy of every page. `guide/` holds the generator, its theme and its own
lockfile; the published npm package and the contract Wasm contain none of it. Preview your change with
`cd guide && npm ci && npm run dev`.

## When a job fails

| Failing step | Usual cause | Fix |
|---|---|---|
| `build docs site` | A page listed in `SUMMARY.md` or a linked file does not exist | The error names the page and the link; fix the path |
| `npm ci` | `package.json` and `package-lock.json` disagree | Run `npm install` locally, commit the lockfile, then use `npm ci` |
| `typecheck` | A type error, or a test or example that no longer matches `src` | Fix the types; the check includes tests and examples |
| `lint` | ESLint recommended rules (unused variables, `any`) | Fix the code; there are no custom rules in `eslint.config.js` |
| `npm test` on one Node version only | Node API differences between 20 and 22 | Reproduce with that Node version (for example via `nvm`) |
| `cargo fmt --check` | Unformatted code | Run `cargo fmt --all` |
| `clippy` | Any warning | Fix it; `-D warnings` makes warnings errors |
| `cargo test` | A behaviour regression, or vectors out of step with the SDK | Read the failing test; check the shared vectors |
| `stellar contract build` | Wrong CLI major version for soroban-sdk | Use stellar-cli 30 or later |
| `wasm_cost` | An instruction or resource limit was exceeded, or the Wasm is missing | Check `docs/cost.md`; rebuild the Wasm first |

## Changing the workflows

Keep the commands in the workflow identical to those in `CONTRIBUTING.md`, the pull request template and the
[developer setup](setup.md), so that "green locally" means "green in CI". If you add a job that needs a network or a secret,
make it opt-in (a separate workflow triggered manually or by label), never part of the default pull request run, and never
write keys to disk or logs.
