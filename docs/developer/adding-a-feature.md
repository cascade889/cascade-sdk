# Adding a feature

This page is a procedure plus worked examples for the most common kinds of change.

## The general procedure

1. **Read the issue and the affected files.** Issues on the Wave issue pages name them.
2. **Write the failing test first.** SDK: a vitest case in the matching `test/*.test.ts`. Contract: a test in `tests/`.
3. **Implement.** Keep functions small and typed. Throw `CascadeError` with a specific code (SDK) or add an `Error` variant at the
   end of the enum (contract; see below).
4. **Export.** In the SDK, anything public must be re-exported from `src/index.ts` (the existing files are exported with
   `export *`).
5. **Run the checks** from [Setup](setup.md).
6. **Update documentation** in the same pull request: the README tables, the relevant reference page, the
   [error reference](../reference/errors.md) if you added a code, `CHANGELOG.md`, and the Wave issue page if the issue is done.
7. **Open the pull request** with `Closes #<issue>`.

## Example: add an SDK error code

1. Add the literal to the `CascadeErrorCode` union in `src/errors.ts`.
2. Throw it where appropriate: `throw new CascadeError("NEW_CODE", "message with the offending value")`.
3. Test with `expect(...).toThrow(/fragment/)` or `rejects.toMatchObject({ code: "NEW_CODE" })`.
4. Add a row to [SDK errors](../reference/errors.md) with cause and fix.

Messages should name the offending value (an address, a service name, a plan id) and, where there is a remedy, state it, as
`ZERO_PAYOUT` does.

## Example: add an allocation rule

1. Change `src/allocation.ts`. All rounding is on `bigint`; never use floating point.
2. Add a case to `weightVectors` in `src/vectors.ts` if the rule changes outputs, with the expected amounts by recipient index.
3. Add tests for conservation (the sum equals the total), canonical order and independence of input order.
4. Re-read [Concepts](../concepts.md): the worked numbers there came from the code and must be regenerated if behaviour changes.

## Example: add a client method

1. Add the method to `CascadeClient` in `src/transactions.ts`. Build transactions with the private `build(source, method,
   args)`, which fetches the account, sets `BASE_FEE`, the network passphrase and a 60-second timeout.
2. Call `assertNetwork()` first if the method prepares something that will be signed.
3. For anything that sends, go through `signAndSubmit` and poll for confirmation.
4. Offer a seam for tests: either a small interface like `PlanChain`/`ClaimChain` or an injectable `rpc.Server`.
5. Document it in the [client reference](../reference/client.md).

## Example: add a contract function

1. Add the function in `src/lib.rs` inside `#[contractimpl]`. Decide its authorization (who must `require_auth`), its error
   returns and its storage effects. Anything that writes persistent state must extend the entry's TTL through `storage.rs`.
2. Errors: **append** a new variant with the next number to `Error` in `src/plan.rs`. Never renumber or reuse numbers; they are
   part of the public interface and the SDK matches `#2`.
3. Events: add a type in `src/events.rs`, bump `EVENT_VERSION` if an existing layout changes, and update the
   [events reference](../reference/events-and-storage.md) and the contract's `docs/events.md`.
4. Tests: success, each error, authorization (use an exact `MockAuth` or `env.auths()`), and conservation if tokens move.
5. Measure cost again if the change touches `fund` or `claim`: build the Wasm and run the cost test, then update
   `docs/cost.md` and the tables that quote it.
6. Update the README interface table, the contract reference and `CHANGELOG.md`.
7. If the SDK needs to call it, add an encoder and a method in the SDK in a separate pull request that references the
   contract change.

## Changes that cross the repositories

| You change | You must also |
|---|---|
| Plan id derivation (`plan_id`, `derivePlanId`) | Update `planIdVector` and the constants in `plan_id_matches_sdk_vector`; both suites must pass |
| Address ordering or the sort in `plan::validate` | Update `orderVector` and `host_order_matches_sdk_order_vector`, and `compareAddresses` |
| `MAX_RECIPIENTS` | Change it in both `src/plan.rs` and `src/allocation.ts`; re-run the cost test; update every doc that states 16 |
| A struct field or its type (`Plan`, `Allocation`) | Update `allocationToScVal`, `decodePlan`, their fixtures and the contract reference |
| An event layout | Bump `EVENT_VERSION`; update `decodeEvent` and its fixtures; document the old and new layouts |
| An error code | Keep numbers stable; update the SDK's `Error(Contract, #2)` match if `PlanNotFound` moves (it must not) |

## Documentation checklist

- [ ] README tables mention the new function or option
- [ ] Reference page updated with signature, behaviour, errors
- [ ] Examples in docs still run (copy them into a scratch file and run them)
- [ ] `CHANGELOG.md` has an entry
- [ ] Links resolve (every relative link and every entry in `docs/SUMMARY.md` points to an existing file)
- [ ] Tone: facts and limits stated plainly; no comparisons with other projects
