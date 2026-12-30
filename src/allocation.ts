import { CascadeError } from "./errors.js";
import { assertI128, compareAddresses, normalizeAddress } from "./address.js";

/** Proposed MVP cap; mirrors the contract's MAX_RECIPIENTS. */
export const MAX_RECIPIENTS = 16;
export const TOTAL_BPS = 10_000n;

export interface Allocation {
  recipient: string;
  amount: bigint;
}

export interface WeightedShare {
  recipient: string;
  /** Non-negative basis points; all shares must total 10,000. */
  weightBps: bigint;
}

function finish(entries: Allocation[], total: bigint): Allocation[] {
  if (entries.length === 0) throw new CascadeError("INVALID_AMOUNT", "Plan has no recipients");
  if (entries.length > MAX_RECIPIENTS) {
    throw new CascadeError("TOO_MANY_RECIPIENTS", `At most ${MAX_RECIPIENTS} recipients, got ${entries.length}`);
  }
  let sum = 0n;
  for (const e of entries) {
    if (e.amount === 0n) {
      throw new CascadeError(
        "ZERO_PAYOUT",
        `Recipient ${e.recipient} would receive 0. Raise the total, raise its weight, or drop it from the plan.`,
      );
    }
    sum += e.amount;
  }
  if (sum !== total) throw new CascadeError("SUM_MISMATCH", `Allocations sum to ${sum}, expected ${total}`);
  return entries.sort((a, b) => compareAddresses(a.recipient, b.recipient));
}

/** Allocate exact minor-unit amounts. Repeated recipients are merged, output is canonically sorted. */
export function allocateExact(total: bigint, items: Allocation[]): Allocation[] {
  assertI128(total, "total");
  if (total <= 0n) throw new CascadeError("INVALID_AMOUNT", "total must be positive");
  const merged = new Map<string, bigint>();
  for (const it of items) {
    if (it.amount < 0n) throw new CascadeError("INVALID_AMOUNT", "amounts must not be negative");
    const r = normalizeAddress(it.recipient);
    merged.set(r, (merged.get(r) ?? 0n) + it.amount);
  }
  const entries = [...merged].map(([recipient, amount]) => ({ recipient, amount }));
  for (const e of entries) assertI128(e.amount);
  return finish(entries, total);
}

/**
 * Allocate by basis-point weights. Weights of repeated recipients are merged first, each
 * payout is floored, and leftover units go to the largest remainders (ties broken by
 * canonical address order). Equivalent plans therefore always produce the same result.
 */
export function allocateWeights(total: bigint, shares: WeightedShare[]): Allocation[] {
  assertI128(total, "total");
  if (total <= 0n) throw new CascadeError("INVALID_AMOUNT", "total must be positive");
  const merged = new Map<string, bigint>();
  let weightSum = 0n;
  for (const s of shares) {
    if (s.weightBps < 0n) throw new CascadeError("INVALID_WEIGHTS", "weights must not be negative");
    const r = normalizeAddress(s.recipient);
    merged.set(r, (merged.get(r) ?? 0n) + s.weightBps);
    weightSum += s.weightBps;
  }
  if (weightSum !== TOTAL_BPS) {
    throw new CascadeError("INVALID_WEIGHTS", `weights total ${weightSum} bps, expected ${TOTAL_BPS}`);
  }
  const rows = [...merged]
    .filter(([, w]) => w > 0n)
    .map(([recipient, w]) => ({
      recipient,
      amount: (total * w) / TOTAL_BPS,
      rem: (total * w) % TOTAL_BPS,
    }));
  let leftover = total - rows.reduce((a, r) => a + r.amount, 0n);
  const byRemainder = [...rows].sort((a, b) =>
    a.rem === b.rem ? compareAddresses(a.recipient, b.recipient) : a.rem > b.rem ? -1 : 1,
  );
  for (const r of byRemainder) {
    if (leftover === 0n) break;
    r.amount += 1n;
    leftover -= 1n;
  }
  return finish(
    rows.map(({ recipient, amount }) => ({ recipient, amount })),
    total,
  );
}
