import { describe, expect, it } from "vitest";
import { sharesFromPolicy, validateCallGraph } from "../src/index.js";
import { addr } from "./helpers.js";

const registry = { orchestrator: addr(0), search: addr(1), llm: addr(2), db: addr(3) };

describe("validateCallGraph", () => {
  it("accepts a DAG where a service has several callers", () => {
    const g = validateCallGraph(
      { root: "orchestrator", edges: [
        { caller: "orchestrator", callee: "search" },
        { caller: "orchestrator", callee: "llm" },
        { caller: "search", callee: "db" },
        { caller: "llm", callee: "db" },
      ] },
      registry,
    );
    expect(g.services).toHaveLength(4);
    expect(g.addresses.db).toBe(addr(3));
  });
  it("rejects cycles", () => {
    expect(() => validateCallGraph(
      { root: "orchestrator", edges: [
        { caller: "orchestrator", callee: "search" },
        { caller: "search", callee: "orchestrator" },
      ] }, registry)).toThrow(/Cycle/);
  });
  it("rejects self calls", () => {
    expect(() => validateCallGraph({ root: "search", edges: [{ caller: "search", callee: "search" }] }, registry)).toThrow(/Cycle/);
  });
  it("rejects duplicate edges", () => {
    const e = { caller: "orchestrator", callee: "search" };
    expect(() => validateCallGraph({ root: "orchestrator", edges: [e, e] }, registry)).toThrow(/Duplicate/);
  });
  it("rejects services missing from the registry", () => {
    expect(() => validateCallGraph({ root: "orchestrator", edges: [{ caller: "orchestrator", callee: "rogue" }] }, registry)).toThrow(/not in the registry/);
  });
  it("rejects unreachable services", () => {
    expect(() => validateCallGraph({ root: "orchestrator", edges: [{ caller: "search", callee: "db" }] }, registry)).toThrow(/not reachable/);
  });
  it("rejects invalid registry addresses", () => {
    expect(() => validateCallGraph({ root: "a", edges: [] }, { a: "not-an-address" })).toThrow(/valid G or C/);
  });
  it("normalizes address case and whitespace", () => {
    const g = validateCallGraph({ root: "a", edges: [] }, { a: ` ${addr(1).toLowerCase()} ` });
    expect(g.addresses.a).toBe(addr(1));
  });
});

describe("sharesFromPolicy", () => {
  const graph = validateCallGraph({ root: "orchestrator", edges: [{ caller: "orchestrator", callee: "search" }] }, registry);
  it("pays only services named by the policy", () => {
    expect(sharesFromPolicy(graph, { search: 10_000n })).toEqual([{ recipient: addr(1), weightBps: 10_000n }]);
  });
  it("rejects a policy entry outside the call graph", () => {
    expect(() => sharesFromPolicy(graph, { llm: 10_000n })).toThrow(/not part of this job/);
  });
});
