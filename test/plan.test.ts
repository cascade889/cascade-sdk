import { describe, expect, it } from "vitest";
import { Address, scValToNative } from "@stellar/stellar-sdk";
import { allocateExact, buildPlan, deriveJobRef, derivePlanId, fundArgs, planFingerprint, summarizePlan, allocationToScVal, compareAddresses, orderVector, planIdVector } from "../src/index.js";
import { addr } from "./helpers.js";

const mk = () => buildPlan({
  jobRef: deriveJobRef("job-1"),
  payer: addr(9),
  total: 100n,
  allocations: allocateExact(100n, [{ recipient: addr(1), amount: 60n }, { recipient: addr(2), amount: 40n }]),
});

describe("plan", () => {
  it("derives stable ids that are scoped to the payer", () => {
    expect(deriveJobRef("job-1")).toBe(deriveJobRef("job-1"));
    expect(deriveJobRef("job-1")).not.toBe(deriveJobRef("job-2"));
    expect(mk().planId).toBe(derivePlanId(addr(9), deriveJobRef("job-1")));
    expect(derivePlanId(addr(8), deriveJobRef("job-1"))).not.toBe(mk().planId);
  });
  it("matches the contract's plan id vector", () => {
    expect(derivePlanId(planIdVector.payer, planIdVector.jobRef)).toBe(planIdVector.planId);
  });
  it("keeps the canonical order vector shared with the contract tests", () => {
    const sorted = [...orderVector].reverse().sort(compareAddresses);
    expect(sorted).toEqual(orderVector);
  });
  it("fingerprint is stable and sensitive to amounts", () => {
    const a = mk();
    expect(planFingerprint(a)).toBe(planFingerprint(mk()));
    const b = { ...a, allocations: [{ ...a.allocations[0]!, amount: a.allocations[0]!.amount + 1n }, ...a.allocations.slice(1)] };
    expect(planFingerprint(b)).not.toBe(planFingerprint(a));
  });
  it("summary shows totals", () => {
    expect(summarizePlan(mk(), 2)).toContain("Total 1.00 to 2");
  });
  it("encodes contract arguments", () => {
    const args = fundArgs(mk());
    expect(args).toHaveLength(4);
    expect(scValToNative(args[2]!)).toBe(100n);
    const first = scValToNative(allocationToScVal({ recipient: addr(1), amount: 5n })) as { recipient: string; amount: bigint };
    expect(first.recipient).toBe(addr(1));
    expect(first.amount).toBe(5n);
    expect(Address.fromScVal(args[1]!).toString()).toBe(addr(9));
  });
  it("rejects bad job references", () => {
    expect(() => buildPlan({ jobRef: "abc", payer: addr(1), total: 1n, allocations: [] })).toThrow(/64/);
  });
});
