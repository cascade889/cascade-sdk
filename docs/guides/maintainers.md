# Maintainers and contributors

This guide is for people who change Cascade: contributors picking up an issue and maintainers running the repositories. The
mechanics (setup, CI, tests, release) are on the [Developer guide](../developer/setup.md) pages; this page is the workflow.

## The two repositories

| Repository | Language | Owns | Default check |
|---|---|---|---|
| [cascade-sdk](https://github.com/cascade889/cascade-sdk) | TypeScript | Graph validation, allocation, plan ids, transactions, reconciliation, receipts, and these docs | `npm run typecheck && npm run lint && npm test && npm run build` |
| [cascade-contract](https://github.com/cascade889/cascade-contract) | Rust (Soroban) | Funding, custody, claims, events | `cargo fmt --all --check && cargo clippy --locked --all-targets -- -D warnings && cargo test --locked` |

Some changes touch both. The plan id derivation, the canonical address order and the event layout are shared: change one side
and you must change the other, and the shared vectors catch a mismatch. See
[Adding a feature](../developer/adding-a-feature.md#changes-that-cross-the-repositories).

## Picking up an issue

Open work is listed in [Wave issues](../wave-issues.md) (SDK) and in the contract repository's
[`docs/wave-issues.md`](https://github.com/cascade889/cascade-contract/blob/main/docs/wave-issues.md). Each issue states a
summary, the affected files, acceptance criteria as a checklist, and the tech stack. The size label means:

| Label | Points | Typical scope |
|---|---|---|
| `complexity:trivial` | 100 | Small and bounded with obvious acceptance criteria |
| `complexity:medium` | 150 | A feature or fix touching several parts |
| `complexity:high` | 200 | Integration, architecture change or a complex feature |

Workflow:

1. Comment on the issue so a maintainer can assign it. Work an assigned issue; follow the
   [Drips Wave terms](https://docs.drips.network/wave/terms-and-rules/) for participation.
2. Branch from `main`. One focused change per pull request; [Conventional Commit](https://www.conventionalcommits.org)
   messages such as `feat(reconcile): durable reconciliation store`.
3. Make the acceptance criteria true, with tests. Behaviour changes need a test; interface, error-code or event changes need
   `docs/` and `CHANGELOG.md` updates in the same pull request.
4. Run the full default check locally (see the table above).
5. Open the pull request using the template: it must say `Closes #<issue>` so points are tracked, describe what changed and how
   it was tested, and tick the checklist (`typecheck`, `lint`, `test`, `build`, changelog).
6. Respond to review; CI must be green before merge.

## Reviewing a pull request

A maintainer checks, in this order:

- The change satisfies each acceptance criterion in the issue, and nothing else changed unexpectedly.
- Tests fail without the change and pass with it. For allocation or plan-id changes, the shared vectors are updated on **both**
  sides and still agree.
- No secrets, keys, `.env` files, or mainnet identifiers. Testnet and local networks only.
- Public text is factual: limits and gaps are stated plainly, without comparisons to other projects.
- Docs match the code: reference pages, error tables, the README tables and the changelog.
- CI is green on every matrix entry.

## Keeping issues healthy

`scripts/create-issues.sh` creates GitHub issues from the Wave issues page: each `## ` heading becomes an issue title and the
body is the section. The format is part of the tooling, so keep it: a commit-style title, then `- Complexity:` and `- Type:`
lines, then the `### Summary`, `### Acceptance Criteria` and `### Tech Stack` headings. The script validates every section
before creating anything. A dry run needs no GitHub access:

```sh
bash scripts/create-issues.sh --dry-run
```

Output for the SDK repository at the time of writing:

```
label: complexity:trivial
label: complexity:medium
label: complexity:high
label: type:docs
label: type:feature
label: type:test
would create: test(allocation): property tests for allocation [complexity:medium, type:test]
would create: feat(client): configurable inclusion fee [complexity:medium, type:feature]
would create: feat(client): restore archived entries before a claim [complexity:high, type:feature]
would create: feat(client): contract accounts as payers [complexity:high, type:feature]
would create: feat(example): fund a plan from an x402 payment [complexity:high, type:feature]
would create: feat(example): sign a plan in a browser wallet [complexity:medium, type:feature]
would create: feat(example): index claims across plans [complexity:medium, type:feature]
would create: test(e2e): run the example against a local network [complexity:medium, type:test]
would create: docs(guide): choosing job ids and storing plans [complexity:trivial, type:docs]
dry run for cascade889/cascade-sdk: 9 issues
```

The real run (`bash scripts/create-issues.sh`, or with `--repo owner/name`) uses the `gh` CLI, updates labels in place and skips
any issue whose title already exists, so it is safe to run again. Scope issues so one contributor can finish and verify them
within a Wave: include context, the affected code, acceptance criteria and the test commands.

## Making a good first contribution

| Interest | Where to start |
|---|---|
| Docs | Run the [three-agent demo](three-agent-demo.md) and report any step that is unclear |
| Tests | Property tests for allocation (conservation, order independence, tie-breaking) |
| Features | Inclusion fee settings, restoring archived entries, an x402 funding adapter, a browser wallet example |
| Contract | The contract repository's issues on a second test token, decoded event fixtures and per-recipient events |

## Releases

The release checklist is in [Release checklist](../developer/release.md). Nothing is published yet: the SDK is version 0.1.0
and not on npm; the contract is `publish = false`.

## Conduct and contact

Report security issues privately (see [Security](../project/security.md)). The maintainer's contact is the GitHub account
[cascade889](https://github.com/cascade889).
