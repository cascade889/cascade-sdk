# Policy files

Module `src/policy.ts`. A policy says how a payment is divided: basis points per service, and optionally the smallest payout each
service must receive. Keeping it in a JSON file lets the payer review and version it apart from the code.

## Document format

```json
{
  "version": 1,
  "services": [
    { "name": "orchestrator", "bps": 5000, "minAmount": "1000000" },
    { "name": "scraper", "bps": 3000 },
    { "name": "summarizer", "bps": 2000 }
  ]
}
```

| Field | Type | Rule |
|---|---|---|
| `version` | number | Must be `1` |
| `services` | list | 1 to 16 entries. A list and not an object, so that a service written twice is reported instead of silently overwritten by the JSON parser |
| `services[].name` | string | Not empty, used once, and the same name as in the registry |
| `services[].bps` | number | Whole number from 1 to 10,000. All entries together must total exactly 10,000 |
| `services[].minAmount` | string, optional | Whole number in the token's smallest unit. A string, because JSON numbers lose precision above 2^53 |

Any other field is an error, so a typing mistake such as `minamount` is caught.

## `loadPolicy(json, opts?): LoadedPolicy`

```ts
loadPolicy(json: string | unknown, opts?: { services?: Iterable<string> }): LoadedPolicy

interface LoadedPolicy {
  weights: Record<string, bigint>;     // pass to sharesFromPolicy
  minAmounts: Record<string, bigint>;  // pass to assertMinimums
}
```

`json` is the file's text or an already parsed value. Pass the names of your registry as `services` to reject unknown names.

All problems are collected into one `INVALID_POLICY` error, separated by `; `, each with the path of the field:

```
$.services[1].bps: expected a whole number from 1 to 10000; $.services[2].name: duplicate service "scraper"
```

## `assertMinimums(graph, allocations, minAmounts): void`

Compares computed payouts with the minimum amounts and throws `BELOW_MINIMUM` naming every service that falls short. When several
services share one payee address, that address's payout is compared with the sum of their minimums. A minimum for a service outside
the validated graph throws `UNKNOWN_NODE`.

Rounding can only take a payout to the floor of its exact share or one unit above it, so a minimum mainly protects against a total
that is too small for the job.

## Example

```ts
import { readFileSync } from "node:fs";
import { allocateWeights, assertMinimums, loadPolicy, sharesFromPolicy } from "@cascade889/cascade-sdk";

const policy = loadPolicy(readFileSync("policy.json", "utf8"), { services: Object.keys(registry) });
const allocations = allocateWeights(total, sharesFromPolicy(graph, policy.weights));
assertMinimums(graph, allocations, policy.minAmounts);
```

With the document above and a total of 10,000,000 units, the payouts are 5,000,000, 3,000,000 and 2,000,000, and the
orchestrator's minimum of 1,000,000 holds. With a total of 1,000,000 the orchestrator would receive 500,000 and the call throws.

A similar document is in the repository as `test/fixtures/three-agents.policy.json`; the demo script loads it.
