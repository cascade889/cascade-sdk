# Call graph

Module `src/graph.ts`. Turns an orchestrator's report of who called whom into validated services and, with the payer's policy,
into weighted shares.

## Types

```ts
interface CallEdge { caller: string; callee: string }

interface CallGraph {
  root: string;          // service id that received the original job
  edges: CallEdge[];
}

type ServiceRegistry = Record<string, string>;   // service id -> payee address (the payer's trusted registry)

interface ValidatedGraph {
  services: string[];                    // depth-first discovery order, root first
  addresses: Record<string, string>;     // normalized payee address per service
}
```

Service ids are arbitrary strings that you define; they only need to be consistent between the graph, the registry and the
policy. `registry` is the payer's data, not agent output.

## `validateCallGraph(graph, registry): ValidatedGraph`

Validates in this order:

1. **Duplicate edges.** The same `(caller, callee)` pair twice throws `DUPLICATE_EDGE` (`Duplicate edge a -> b`). Duplicates are
   ambiguous references and are rejected rather than merged.
2. **Registry membership.** Every node (the root, and every caller and callee) must be an own property of `registry`
   (`Object.hasOwn`), otherwise `UNKNOWN_SERVICE` (`Service "x" is not in the registry`). Names such as `toString` do not
   match inherited properties.
3. **Cycles.** An iterative depth-first search from the root detects back edges, including self calls, and throws `CYCLE`
   (`Cycle detected through a -> b`).
4. **Reachability.** Any node not reached from the root throws `UNKNOWN_NODE` (`Service "x" is not reachable from root "r"`).
   Before reporting it the SDK walks from that node, so an unreachable cycle is reported as `CYCLE`.
5. **Addresses.** Each service's registry value goes through `normalizeAddress`; an invalid address throws `INVALID_ADDRESS`.

Returns the services in depth-first discovery order and a map of normalized addresses. A service with several callers is valid
(the graph is a DAG) and appears once.

Observed behaviour for a graph with edges `orchestrator -> search`, `orchestrator -> llm`, `search -> db`, `llm -> db`:

```json
{
  "services": ["orchestrator", "search", "db", "llm"],
  "addresses": { "orchestrator": "G...", "search": "G...", "db": "G...", "llm": "G..." }
}
```

A graph with only a root and no edges is valid; the root alone is paid if the policy says so.

| Input | Error code | Message |
|---|---|---|
| Edges `orchestrator -> search`, `search -> orchestrator` | `CYCLE` | `Cycle detected through search -> orchestrator` |
| Edge `search -> search` | `CYCLE` | `Cycle detected through search -> search` |
| `orchestrator -> search` listed twice | `DUPLICATE_EDGE` | `Duplicate edge orchestrator -> search` |
| Callee `rogue` not in the registry | `UNKNOWN_SERVICE` | `Service "rogue" is not in the registry` |
| Edge `search -> db` with root `orchestrator` | `UNKNOWN_NODE` | `Service "search" is not reachable from root "orchestrator"` |
| Registry value `not-an-address` | `INVALID_ADDRESS` | `Not a valid G or C address: not-an-address` |

## `sharesFromPolicy(graph: ValidatedGraph, policyBps: Record<string, bigint>): WeightedShare[]`

Maps each policy entry `{ service: weight }` to `{ recipient: graph.addresses[service], weightBps }`, in the policy object's
key order. A policy entry naming a service that is not in `graph.addresses` throws `UNKNOWN_NODE` (`Policy pays "x", which is
not part of this job's call graph`). A validated service that the policy omits is simply not paid.

The function does not check the weights. Totals, negative values and zero weights are handled by `allocateWeights`.

```ts
const shares = sharesFromPolicy(validated, { orchestrator: 5000n, scraper: 3000n, summarizer: 2000n });
// [{ recipient: "G...", weightBps: 5000n }, ...]
```

Two services mapped to the same address in the registry yield two shares for one recipient; `allocateWeights` merges them.

## Design notes

- The graph only proves that a service took part. Money follows the **policy**, which belongs to the payer.
- The functions are pure and synchronous; they never touch a network.
- There is no limit on graph size other than the 16-recipient cap applied later by the allocators.
