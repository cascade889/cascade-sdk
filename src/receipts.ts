import { scValToNative, xdr } from "@stellar/stellar-sdk";
import { CascadeError } from "./errors.js";
import { planFingerprint, type Plan } from "./plan.js";

export interface OnChainAllocation {
  recipient: string;
  amount: bigint;
  claimed: boolean;
}

export interface OnChainPlan {
  payer: string;
  total: bigint;
  claimed: bigint;
  allocations: OnChainAllocation[];
}

/** Decode the contract's `get_plan` return value. */
export function decodePlan(val: xdr.ScVal): OnChainPlan {
  const n = scValToNative(val) as {
    payer: string;
    total: bigint;
    claimed: bigint;
    allocations: { recipient: string; amount: bigint; claimed: boolean }[];
  };
  return {
    payer: n.payer,
    total: BigInt(n.total),
    claimed: BigInt(n.claimed),
    allocations: n.allocations.map((a) => ({ recipient: a.recipient, amount: BigInt(a.amount), claimed: a.claimed })),
  };
}

export type CascadeEvent =
  | { kind: "funded"; planId: string; version: number; payer: string; total: bigint; recipients: number }
  | { kind: "claimed"; planId: string; recipient: string; version: number; amount: bigint };

/** Decode a contract event (topics + data ScVals). Returns null for unrelated events. */
export function decodeEvent(topics: xdr.ScVal[], data: xdr.ScVal): CascadeEvent | null {
  const name = topics[0] ? safeNative(topics[0]) : undefined;
  if (name !== "cascade_funded" && name !== "cascade_claimed") return null;
  const planId = Buffer.from(safeNative(topics[1]!) as Uint8Array).toString("hex");
  const d = scValToNative(data) as Record<string, unknown>;
  if (name === "cascade_funded") {
    return {
      kind: "funded",
      planId,
      version: Number(d.version),
      payer: String(d.payer),
      total: BigInt(d.total as bigint),
      recipients: Number(d.recipients),
    };
  }
  return {
    kind: "claimed",
    planId,
    recipient: String(safeNative(topics[2]!)),
    version: Number(d.version),
    amount: BigInt(d.amount as bigint),
  };
}

function safeNative(v: xdr.ScVal): unknown {
  return scValToNative(v);
}

/** A Cascade event with where it was recorded. */
export type CascadeReceipt = CascadeEvent & {
  /** RPC event id. Unique, and ordered within the ledger. */
  id: string;
  ledger: number;
  closedAt: string;
  txHash: string;
};

/** Event schema version this SDK decodes. */
export const SUPPORTED_EVENT_VERSION = 1;

/** True when confirmed on-chain state is exactly the plan the payer signed. */
export function matchesPlan(onChain: OnChainPlan, plan: Plan): boolean {
  if (onChain.payer !== plan.payer || onChain.total !== plan.total) return false;
  if (onChain.allocations.length !== plan.allocations.length) return false;
  return plan.allocations.every((a, i) => {
    const o = onChain.allocations[i]!;
    return o.recipient === a.recipient && o.amount === a.amount;
  });
}

export interface Reconciliation {
  planId: string;
  fingerprint: string;
  funded: boolean;
  claimed: { recipient: string; amount: bigint }[];
  unclaimed: { recipient: string; amount: bigint }[];
}

/** Compare confirmed on-chain state with the signed plan. Throws if a different plan occupies the id. */
export function reconcile(plan: Plan, onChain: OnChainPlan | null): Reconciliation {
  const base = { planId: plan.planId, fingerprint: planFingerprint(plan) };
  if (!onChain) return { ...base, funded: false, claimed: [], unclaimed: [] };
  if (!matchesPlan(onChain, plan)) {
    throw new CascadeError("PLAN_CONFLICT", `Plan ${plan.planId} exists on-chain with different contents`);
  }
  const pick = (c: boolean) =>
    onChain.allocations.filter((a) => a.claimed === c).map(({ recipient, amount }) => ({ recipient, amount }));
  return { ...base, funded: true, claimed: pick(true), unclaimed: pick(false) };
}
