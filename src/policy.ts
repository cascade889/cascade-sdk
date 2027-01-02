import { CascadeError } from "./errors.js";
import { I128_MAX } from "./address.js";
import { MAX_RECIPIENTS, TOTAL_BPS, type Allocation } from "./allocation.js";
import type { ValidatedGraph } from "./graph.js";

/**
 * A payout policy stored as JSON. `services` is a list, not an object, so that a service
 * listed twice is reported instead of silently overwritten by the JSON parser.
 */
export interface PolicyDocument {
  version: 1;
  services: { name: string; bps: number; minAmount?: string }[];
}

export interface LoadedPolicy {
  /** Basis points per service: the record `sharesFromPolicy` takes. */
  weights: Record<string, bigint>;
  /** Smallest acceptable payout per service, in the token's smallest unit. */
  minAmounts: Record<string, bigint>;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Parse and validate a policy document. Every problem is reported in one INVALID_POLICY
 * error, each with the path of the field. Pass `services` (for example the keys of the
 * payer's registry) to also reject names that are not known.
 */
export function loadPolicy(json: string | unknown, opts: { services?: Iterable<string> } = {}): LoadedPolicy {
  let doc: unknown = json;
  if (typeof json === "string") {
    try {
      doc = JSON.parse(json);
    } catch (e) {
      throw new CascadeError("INVALID_POLICY", `$: not valid JSON (${(e as Error).message})`);
    }
  }
  const problems: string[] = [];
  const known = opts.services ? new Set(opts.services) : undefined;
  const weights = new Map<string, bigint>();
  const minAmounts = new Map<string, bigint>();

  if (!isObject(doc)) throw new CascadeError("INVALID_POLICY", "$: expected an object");
  for (const key of Object.keys(doc)) {
    if (key !== "version" && key !== "services") problems.push(`$.${key}: unknown field`);
  }
  if (doc.version !== 1) problems.push(`$.version: expected 1, got ${JSON.stringify(doc.version)}`);

  if (!Array.isArray(doc.services) || doc.services.length === 0) {
    problems.push("$.services: expected a non-empty list");
  } else {
    if (doc.services.length > MAX_RECIPIENTS) {
      problems.push(`$.services: at most ${MAX_RECIPIENTS} services, got ${doc.services.length}`);
    }
    let sum = 0n;
    let allWeightsValid = true;
    doc.services.forEach((entry: unknown, i: number) => {
      const path = `$.services[${i}]`;
      if (!isObject(entry)) {
        problems.push(`${path}: expected an object`);
        allWeightsValid = false;
        return;
      }
      for (const key of Object.keys(entry)) {
        if (!["name", "bps", "minAmount"].includes(key)) problems.push(`${path}.${key}: unknown field`);
      }
      const { name, bps, minAmount } = entry;
      const named = typeof name === "string" && name.length > 0;
      if (!named) problems.push(`${path}.name: expected a non-empty string`);
      else if (weights.has(name)) problems.push(`${path}.name: duplicate service "${name}"`);
      else if (known && !known.has(name)) problems.push(`${path}.name: unknown service "${name}"`);

      if (typeof bps !== "number" || !Number.isInteger(bps) || bps < 1 || bps > Number(TOTAL_BPS)) {
        problems.push(`${path}.bps: expected a whole number from 1 to ${TOTAL_BPS}`);
        allWeightsValid = false;
      } else {
        sum += BigInt(bps);
        if (named && !weights.has(name)) weights.set(name, BigInt(bps));
      }

      if (minAmount !== undefined) {
        if (typeof minAmount !== "string" || !/^(0|[1-9][0-9]{0,38})$/.test(minAmount) || BigInt(minAmount) > I128_MAX) {
          problems.push(`${path}.minAmount: expected a whole number of smallest units, written as a string`);
        } else if (named && !minAmounts.has(name)) {
          minAmounts.set(name, BigInt(minAmount));
        }
      }
    });
    if (allWeightsValid && sum !== TOTAL_BPS) {
      problems.push(`$.services: bps total ${sum}, expected ${TOTAL_BPS}`);
    }
  }
  if (problems.length > 0) throw new CascadeError("INVALID_POLICY", problems.join("; "));
  // fromEntries defines own properties, so a service named "__proto__" is kept as data.
  return { weights: Object.fromEntries(weights), minAmounts: Object.fromEntries(minAmounts) };
}

/**
 * Check computed allocations against the policy's minimum amounts. When several services
 * share one payee address, the payout is compared with the sum of their minimums.
 */
export function assertMinimums(
  graph: ValidatedGraph,
  allocations: Allocation[],
  minAmounts: Record<string, bigint>,
): void {
  const required = new Map<string, { amount: bigint; services: string[] }>();
  for (const [service, amount] of Object.entries(minAmounts)) {
    if (!Object.hasOwn(graph.addresses, service)) {
      throw new CascadeError("UNKNOWN_NODE", `Policy names "${service}", which is not part of this job's call graph`);
    }
    const address = graph.addresses[service]!;
    const entry = required.get(address) ?? { amount: 0n, services: [] };
    entry.amount += amount;
    entry.services.push(service);
    required.set(address, entry);
  }
  const short: string[] = [];
  for (const [address, { amount, services }] of required) {
    const paid = allocations.find((a) => a.recipient === address)?.amount ?? 0n;
    if (paid < amount) short.push(`${services.join(" + ")} would receive ${paid}, minimum is ${amount}`);
  }
  if (short.length > 0) throw new CascadeError("BELOW_MINIMUM", short.join("; "));
}
