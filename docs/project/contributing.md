# Contributing

Thank you for helping. This page is the short form; the workflow is in
[Maintainers and contributors](../guides/maintainers.md) and the mechanics are in the [Developer guide](../developer/setup.md).

## Setup

Node.js 20 or later.

```sh
npm ci
npm run typecheck && npm run lint && npm test && npm run build
```

The contract repository has its own setup (Rust 1.91 or later): see its
[developer guide](https://github.com/cascade889/cascade-contract/blob/main/docs/development.md).

## Guidelines

- One focused change per pull request, with [Conventional Commit](https://www.conventionalcommits.org) messages.
- Say `Closes #<issue>` in the pull request.
- Behaviour changes need a test. The default test run uses no network. The example in `examples/` is the opt-in testnet run.
- Allocation or plan-id changes must keep `planIdVector` and `orderVector` in `src/vectors.ts` in step with the contract tests in
  [cascade-contract](https://github.com/cascade889/cascade-contract).
- Never commit keys, tokens or `.env` files. Testnet and local networks only.
- Update `README.md`, `docs/` and `CHANGELOG.md` when behaviour changes.
- Keep public text factual: state limitations plainly, and avoid comparisons with other projects.

Open work is listed in [Wave issues](../wave-issues.md). Keep that page's layout intact: `scripts/create-issues.sh` parses it.
