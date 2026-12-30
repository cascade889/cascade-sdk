import { CascadeError } from "./errors.js";
import { normalizeAddress } from "./address.js";
import type { WeightedShare } from "./allocation.js";

export interface CallEdge {
  caller: string;
  callee: string;
}

export interface CallGraph {
  /** Service id that received the original job. */
  root: string;
  edges: CallEdge[];
}

/** Service id to payee address. This is the payer's trusted registry, not agent output. */
export type ServiceRegistry = Record<string, string>;

export interface ValidatedGraph {
  /** Services in depth-first discovery order, root first. */
  services: string[];
  /** Normalized payee address per service. */
  addresses: Record<string, string>;
}

/**
 * Validate a call graph against a trusted service registry. Rejects unknown services,
 * duplicate edges (ambiguous references), self calls and cycles. Services unreachable
 * from the root are rejected too, since they did not contribute to this job.
 * A graph is a DAG: one service may be called by several callers.
 */
export function validateCallGraph(graph: CallGraph, registry: ServiceRegistry): ValidatedGraph {
  const nodes = new Set<string>([graph.root]);
  const seen = new Set<string>();
  const adj = new Map<string, string[]>();
  for (const e of graph.edges) {
    const key = JSON.stringify([e.caller, e.callee]);
    if (seen.has(key)) {
      throw new CascadeError("DUPLICATE_EDGE", `Duplicate edge ${e.caller} -> ${e.callee}`);
    }
    seen.add(key);
    nodes.add(e.caller);
    nodes.add(e.callee);
    (adj.get(e.caller) ?? adj.set(e.caller, []).get(e.caller)!).push(e.callee);
  }
  for (const n of nodes) {
    if (!Object.hasOwn(registry, n)) {
      throw new CascadeError("UNKNOWN_SERVICE", `Service "${n}" is not in the registry`);
    }
  }

  // Cycle detection and reachability via iterative DFS with colors.
  const state = new Map<string, 1 | 2>(); // 1 visiting, 2 done
  const order: string[] = [];
  const visit = (start: string) => {
    const stack: { n: string; i: number }[] = [{ n: start, i: 0 }];
    state.set(start, 1);
    order.push(start);
    while (stack.length) {
      const top = stack[stack.length - 1]!;
      const next = adj.get(top.n)?.[top.i++];
      if (next === undefined) {
        state.set(top.n, 2);
        stack.pop();
        continue;
      }
      const s = state.get(next);
      if (s === 1) throw new CascadeError("CYCLE", `Cycle detected through ${top.n} -> ${next}`);
      if (s === undefined) {
        state.set(next, 1);
        order.push(next);
        stack.push({ n: next, i: 0 });
      }
    }
  };
  visit(graph.root);
  for (const n of nodes) {
    if (!state.has(n)) {
      // Could be an unreachable cycle; check it before reporting unreachable.
      visit(n);
      throw new CascadeError("UNKNOWN_NODE", `Service "${n}" is not reachable from root "${graph.root}"`);
    }
  }

  const addresses: Record<string, string> = {};
  for (const n of order) addresses[n] = normalizeAddress(registry[n]!);
  return { services: order, addresses };
}

/**
 * Turn the payer's policy (basis points per service) into weighted shares. Every service
 * in the policy must appear in the validated graph; the graph alone never grants a share.
 */
export function sharesFromPolicy(graph: ValidatedGraph, policyBps: Record<string, bigint>): WeightedShare[] {
  return Object.entries(policyBps).map(([service, weightBps]) => {
    if (!Object.hasOwn(graph.addresses, service)) {
      throw new CascadeError("UNKNOWN_NODE", `Policy pays "${service}", which is not part of this job's call graph`);
    }
    return { recipient: graph.addresses[service]!, weightBps };
  });
}
