# SDK errors

`CascadeError.code` is one of: `CYCLE`, `DUPLICATE_EDGE`, `UNKNOWN_SERVICE`, `UNKNOWN_NODE`, `INVALID_ADDRESS`, `INVALID_PLAN`,
`INVALID_AMOUNT`, `INVALID_WEIGHTS`, `TOO_MANY_RECIPIENTS`, `ZERO_PAYOUT`, `SUM_MISMATCH`, `NETWORK_MISMATCH`, `PLAN_CONFLICT`,
`NOT_CONFIRMED`.

`PLAN_CONFLICT` means a different plan already occupies the id on-chain. `NOT_CONFIRMED` means a transaction or read could not
be confirmed within the attempts allowed; check the plan state before retrying.
