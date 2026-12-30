import { describe, expect, it } from "vitest";
import { allocateExact, buildPlan, deriveJobRef, claimWithReconciliation, fundWithReconciliation, reconcile, type OnChainPlan, type Plan, type PlanChain } from "../src/index.js";
import { addr } from "./helpers.js";

const plan: Plan = buildPlan({
  jobRef: deriveJobRef("job-r"),
  payer: addr(9),
  total: 100n,
  allocations: allocateExact(100n, [{ recipient: addr(1), amount: 50n }, { recipient: addr(2), amount: 30n }, { recipient: addr(3), amount: 20n }]),
});

/** Fake ledger: applies funding exactly once, can lose the response. */
function fakeChain(opts: { loseResponses: number }) {
  let state: OnChainPlan | null = null;
  let applied = 0;
  let lost = opts.loseResponses;
  const chain: PlanChain = {
    getPlan: async () => state,
    submitFund: async (p) => {
      if (state) throw new Error("PlanExists"); // contract rejects duplicates
      state = { payer: p.payer, total: p.total, claimed: 0n, allocations: p.allocations.map((a) => ({ ...a, claimed: false })) };
      applied++;
      if (lost-- > 0) throw new Error("RPC response lost");
    },
  };
  return { chain, applied: () => applied };
}

describe("fundWithReconciliation", () => {
  it("funds once on the happy path", async () => {
    const f = fakeChain({ loseResponses: 0 });
    const r = await fundWithReconciliation(f.chain, plan);
    expect(r.funded).toBe(true);
    expect(f.applied()).toBe(1);
  });
  it("a lost RPC response yields one funded plan and one result per recipient", async () => {
    const f = fakeChain({ loseResponses: 2 });
    const r = await fundWithReconciliation(f.chain, plan);
    expect(f.applied()).toBe(1);
    expect(r.funded).toBe(true);
    expect(r.unclaimed.map((u) => u.recipient).sort()).toEqual(plan.allocations.map((a) => a.recipient).sort());
    expect(r.claimed).toHaveLength(0);
  });
  it("throws PLAN_CONFLICT if a different plan holds the id", async () => {
    const chain: PlanChain = {
      getPlan: async () => ({ payer: plan.payer, total: 99n, claimed: 0n, allocations: [] }),
      submitFund: async () => {},
    };
    await expect(fundWithReconciliation(chain, plan)).rejects.toMatchObject({ code: "PLAN_CONFLICT" });
  });
  it("gives up with NOT_CONFIRMED when funding never lands", async () => {
    const chain: PlanChain = { getPlan: async () => null, submitFund: async () => { throw new Error("down"); } };
    await expect(fundWithReconciliation(chain, plan, { maxAttempts: 2 })).rejects.toMatchObject({ code: "NOT_CONFIRMED" });
  });
  it("reconcile reports claimed and unclaimed", () => {
    const onChain: OnChainPlan = { payer: plan.payer, total: 100n, claimed: 50n, allocations: plan.allocations.map((a, i) => ({ ...a, claimed: i === 0 })) };
    const r = reconcile(plan, onChain);
    expect(r.claimed).toHaveLength(1);
    expect(r.unclaimed).toHaveLength(2);
  });
});

describe("claimWithReconciliation", () => {
  it("submits once when the response is lost", async () => {
    const state: OnChainPlan = { payer: plan.payer, total: plan.total, claimed: 0n, allocations: plan.allocations.map((a) => ({ ...a, claimed: false })) };
    let submissions = 0;
    const target = state.allocations[0]!;
    const result = await claimWithReconciliation(
      {
        getPlan: async () => state,
        submitClaim: async () => {
          submissions++;
          target.claimed = true;
          throw new Error("RPC response lost");
        },
      },
      plan.planId,
      target.recipient,
    );
    expect(submissions).toBe(1);
    expect(result.amount).toBe(target.amount);
  });
  it("rejects unfunded plans and strangers", async () => {
    const none = { getPlan: async () => null, submitClaim: async () => {} };
    await expect(claimWithReconciliation(none, plan.planId, addr(1))).rejects.toMatchObject({ code: "NOT_CONFIRMED" });
    const funded = { getPlan: async () => ({ payer: plan.payer, total: plan.total, claimed: 0n, allocations: [] }), submitClaim: async () => {} };
    await expect(claimWithReconciliation(funded, plan.planId, addr(1))).rejects.toMatchObject({ code: "INVALID_ADDRESS" });
  });
});
