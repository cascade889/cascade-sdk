# Contributing

## Setup

Node.js 20 or later.

```sh
npm ci
npm run typecheck && npm run lint && npm test && npm run build
```

## Guidelines

- One focused change per pull request, with [Conventional Commit](https://www.conventionalcommits.org) messages.
- Say `Closes #<issue>` in the pull request.
- Behaviour changes need a test. The default test run uses no network. The example in `examples/` is the opt-in testnet run.
- Allocation or plan-id changes must keep `planIdVector` and `orderVector` in `src/vectors.ts` in step with the contract tests in
  [cascade-contract](https://github.com/cascade889/cascade-contract).
- Never commit keys, tokens or `.env` files. Testnet and local networks only.
- Update `README.md`, `docs/` and `CHANGELOG.md` when behaviour changes.

The [developer guide](docs/developer/setup.md) covers setup, architecture, tests, CI, adding a feature and releases. Open work is
listed in [docs/wave-issues.md](docs/wave-issues.md); keep that file's section layout because `scripts/create-issues.sh` parses it.
