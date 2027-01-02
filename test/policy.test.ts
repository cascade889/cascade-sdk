import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CascadeError,
  allocateWeights,
  assertMinimums,
  loadPolicy,
  sharesFromPolicy,
  validateCallGraph,
} from "../src/index.js";
import { addr } from "./helpers.js";

const fixture = readFileSync(new URL("./fixtures/three-agents.policy.json", import.meta.url), "utf8");
const registry = { orchestrator: addr(1), scraper: addr(2), summarizer: addr(3) };
const calls = {
  root: "orchestrator",
  edges: [
    { caller: "orchestrator", callee: "scraper" },
    { caller: "orchestrator", callee: "summarizer" },
  ],
};
const graph = validateCallGraph(calls, registry);

function problem(doc: unknown, opts?: { services?: string[] }): string {
  try {
    loadPolicy(doc, opts);
  } catch (e) {
    expect(e).toBeInstanceOf(CascadeError);
    expect((e as CascadeError).code).toBe("INVALID_POLICY");
    return (e as Error).message;
  }
  throw new Error("the policy was accepted");
}
const one = (entry: object) => ({ version: 1, services: [{ name: "a", bps: 10000, ...entry }] });

describe("loadPolicy", () => {
  it("loads the three-agent fixture into weights the allocator accepts", () => {
    const { weights, minAmounts } = loadPolicy(fixture, { services: Object.keys(registry) });
    expect(weights).toEqual({ orchestrator: 5000n, scraper: 3000n, summarizer: 2000n });
    expect(minAmounts).toEqual({ orchestrator: 1_000_000n, scraper: 1_000_000n });
    const allocations = allocateWeights(10_000_000n, sharesFromPolicy(graph, weights));
    expect(allocations.reduce((s, a) => s + a.amount, 0n)).toBe(10_000_000n);
    expect(() => assertMinimums(graph, allocations, minAmounts)).not.toThrow();
  });

  it("names the field that is wrong", () => {
    expect(problem("{")).toContain("$: not valid JSON");
    expect(problem([])).toContain("$: expected an object");
    expect(problem({ version: 2, services: one({}).services })).toContain("$.version");
    expect(problem({ version: 1, services: [] })).toContain("$.services: expected a non-empty list");
    expect(problem({ ...one({}), extra: 1 })).toContain("$.extra: unknown field");
    expect(problem(one({ share: 1 }))).toContain("$.services[0].share: unknown field");
    expect(problem(one({ name: "" }))).toContain("$.services[0].name");
    for (const bps of [0, -1, 1.5, 10001, "5000", null]) {
      expect(problem(one({ bps }))).toContain("$.services[0].bps");
    }
    for (const minAmount of [5, "1.5", "-1", "01", "9".repeat(39)]) {
      expect(problem(one({ minAmount }))).toContain("$.services[0].minAmount");
    }
  });

  it("reports duplicate and unknown services and a total that is not 10000", () => {
    const doc = { version: 1, services: [{ name: "a", bps: 4000 }, { name: "a", bps: 4000 }, { name: "zed", bps: 1000 }] };
    const message = problem(doc, { services: ["a"] });
    expect(message).toContain('$.services[1].name: duplicate service "a"');
    expect(message).toContain('$.services[2].name: unknown service "zed"');
    expect(message).toContain("bps total 9000, expected 10000");
  });

  it("accepts 16 services and rejects 17", () => {
    const list = (n: number) => ({
      version: 1,
      services: Array.from({ length: n }, (_, i) => ({ name: `s${i}`, bps: i === 0 ? 10000 - (n - 1) : 1 })),
    });
    expect(Object.keys(loadPolicy(list(16)).weights)).toHaveLength(16);
    expect(problem(list(17))).toContain("at most 16");
  });
});

describe("assertMinimums", () => {
  const split = (total: bigint) =>
    allocateWeights(total, sharesFromPolicy(graph, { orchestrator: 5000n, scraper: 3000n, summarizer: 2000n }));

  it("rejects a payout below the minimum and names the service and both amounts", () => {
    expect(() => assertMinimums(graph, split(1000n), { scraper: 301n })).toThrowError(
      "scraper would receive 300, minimum is 301",
    );
    expect(() => assertMinimums(graph, split(1000n), { scraper: 300n })).not.toThrow();
  });

  it("adds the minimums of services that share one payee address", () => {
    const shared = validateCallGraph(calls, { ...registry, summarizer: registry.scraper });
    const allocations = allocateWeights(1000n, sharesFromPolicy(shared, { orchestrator: 5000n, scraper: 3000n, summarizer: 2000n }));
    expect(() => assertMinimums(shared, allocations, { scraper: 300n, summarizer: 200n })).not.toThrow();
    expect(() => assertMinimums(shared, allocations, { scraper: 300n, summarizer: 201n })).toThrowError(/scraper \+ summarizer/);
  });

  it("rejects a minimum for a service outside the call graph", () => {
    expect(() => assertMinimums(graph, split(1000n), { toString: 1n })).toThrowError(/not part of/);
  });
});
