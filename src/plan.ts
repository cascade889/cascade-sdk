import { createHash } from "node:crypto";
import { CascadeError } from "./errors.js";
import { addressBytes, assertI128, normalizeAddress } from "./address.js";
import { allocateExact, type Allocation } from "./allocation.js";

export interface Plan {
  /** Payer-chosen 32-byte job reference, hex encoded. Signed and sent to `fund`. */
  jobRef: string;
  /** Id the contract stores the plan under: sha256(payer ScVal XDR || jobRef). */
  planId: string;
  payer: string;
  total: bigint;
  allocations: Allocation[];
}

const HEX32 = /^[0-9a-f]{64}$/;

function assertHex32(value: string, what: string): void {
  if (!HEX32.test(value)) {
    throw new CascadeError("INVALID_PLAN", `${what} must be 64 lowercase hex characters`);
  }
}

/** Derive a stable job reference from an application job id. The input is not published. */
export function deriveJobRef(jobId: string): string {
  return createHash("sha256").update(`cascade:v1:${jobId}`).digest("hex");
}

/** Same derivation as the contract's `plan_id(payer, job_ref)`. */
export function derivePlanId(payer: string, jobRef: string): string {
  assertHex32(jobRef, "jobRef");
  return createHash("sha256")
    .update(addressBytes(normalizeAddress(payer)))
    .update(Buffer.from(jobRef, "hex"))
    .digest("hex");
}

export function buildPlan(input: {
  jobRef: string;
  payer: string;
  total: bigint;
  allocations: Allocation[];
}): Plan {
  assertHex32(input.jobRef, "jobRef");
  assertI128(input.total, "total");
  const payer = normalizeAddress(input.payer);
  return {
    jobRef: input.jobRef,
    planId: derivePlanId(payer, input.jobRef),
    payer,
    total: input.total,
    // Re-run exact allocation so a hand-built plan is merged, sorted and checked.
    allocations: allocateExact(input.total, input.allocations),
  };
}

/** Human-readable summary the payer should see before signing. */
export function summarizePlan(plan: Plan, decimals = 7): string {
  const fmt = (v: bigint) => {
    if (decimals === 0) return v.toString();
    const s = v.toString().padStart(decimals + 1, "0");
    return `${s.slice(0, -decimals)}.${s.slice(-decimals)}`;
  };
  const lines = plan.allocations.map((a) => `  ${a.recipient}  ${fmt(a.amount)}`);
  return [
    `Plan ${plan.planId}`,
    `Payer ${plan.payer}`,
    `Total ${fmt(plan.total)} to ${plan.allocations.length} recipient(s)`,
    ...lines,
  ].join("\n");
}

/** Stable fingerprint of the plan contents, for application-side records. */
export function planFingerprint(plan: Plan): string {
  const body = JSON.stringify([
    plan.jobRef,
    plan.payer,
    plan.total.toString(),
    plan.allocations.map((a) => [a.recipient, a.amount.toString()]),
  ]);
  return createHash("sha256").update(body).digest("hex");
}
