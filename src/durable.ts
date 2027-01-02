import { CascadeError } from "./errors.js";
import { planFingerprint, type Plan } from "./plan.js";
import { reconcile, type OnChainPlan, type Reconciliation } from "./receipts.js";
import type { Intent, IntentStore } from "./store.js";
import type { CascadeClient, SignedTransaction, Signer } from "./transactions.js";

export type TransactionOutcome = "SUCCESS" | "FAILED" | "NOT_FOUND";

/** Chain surface used by the durable flows; implemented by `rpcDurableChain` or a fake. */
export interface DurableChain {
  getPlan(planId: string): Promise<OnChainPlan | null>;
  /** Build and sign, without sending. */
  signFund(plan: Plan): Promise<SignedTransaction>;
  signClaim(planId: string, recipient: string): Promise<SignedTransaction>;
  /** Hand the transaction to the network. May throw after the network accepted it. */
  send(tx: SignedTransaction): Promise<void>;
  /** Look a transaction up by hash. */
  lookup(hash: string): Promise<TransactionOutcome>;
}

export interface DurableOptions {
  /** Most transactions to sign for one intent, counted across restarts. Default 3. */
  maxAttempts?: number;
  /** Milliseconds between lookups. Default 1000. */
  pollIntervalMs?: number;
  /** Seconds to wait past a transaction's expiry before signing another. Default 10. */
  expiryMarginSeconds?: number;
  /** Clock in Unix seconds and sleep, replaceable in tests. */
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

/** Adapter turning a CascadeClient and signer into a DurableChain. */
export function rpcDurableChain(client: CascadeClient, signer: Signer): DurableChain {
  return {
    getPlan: (id) => client.getPlan(id, signer.publicKey),
    signFund: async (plan) => client.sign(await client.prepareFund(plan), signer),
    signClaim: async (planId, recipient) =>
      client.sign(await client.prepareClaim(planId, recipient, signer.publicKey), signer),
    send: (tx) => client.send(tx),
    lookup: async (hash) => (await client.server.getTransaction(hash)).status,
  };
}

/**
 * Settle one intent. The order is what makes it safe to restart at any point: read
 * confirmed state, finish with any transaction already sent, write the next hash down,
 * and only then send.
 */
async function settle<T>(
  chain: DurableChain,
  store: IntentStore,
  first: Intent,
  confirmed: () => Promise<T | null>,
  sign: () => Promise<SignedTransaction>,
  opts: DurableOptions,
): Promise<T> {
  const maxAttempts = opts.maxAttempts ?? 3;
  const interval = opts.pollIntervalMs ?? 1000;
  const margin = opts.expiryMarginSeconds ?? 10;
  const now = opts.now ?? (() => Math.floor(Date.now() / 1000));
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  let intent = (await store.get(first.key)) ?? first;
  if (intent.fingerprint !== first.fingerprint) {
    throw new CascadeError("PLAN_CONFLICT", `The store holds a different plan under ${first.key}`);
  }
  let lastError: unknown;

  const finish = async (result: T) => {
    if (intent.status !== "confirmed") await store.put({ ...intent, status: "confirmed" });
    return result;
  };

  /** Wait until the recorded transaction has an outcome or can no longer get one. */
  const waitForOutcome = async (hash: string, expiresAt: number): Promise<TransactionOutcome> => {
    for (;;) {
      // Read the clock first, so the last lookup happens after the transaction expired.
      const expired = now() > expiresAt + margin;
      let outcome: TransactionOutcome | undefined;
      try {
        outcome = await chain.lookup(hash);
      } catch (e) {
        lastError = e;
      }
      if (outcome === "SUCCESS" || outcome === "FAILED") return outcome;
      if (expired) {
        // An unanswered lookup proves nothing, so never sign another transaction on it.
        if (outcome === undefined) {
          throw new CascadeError("NOT_CONFIRMED", `Could not look up transaction ${hash}: ${String(lastError)}`);
        }
        return outcome;
      }
      await sleep(interval);
    }
  };

  for (;;) {
    const done = await confirmed();
    if (done !== null) return finish(done);

    if (intent.hash !== undefined && intent.expiresAt !== undefined) {
      const { hash } = intent;
      const outcome = await waitForOutcome(hash, intent.expiresAt);
      const after = await confirmed();
      if (after !== null) return finish(after);
      if (outcome === "SUCCESS") {
        // The node answering reads is behind the one that answered the lookup.
        throw new CascadeError("NOT_CONFIRMED", `Transaction ${hash} succeeded but is not visible in contract state yet; run again`);
      }
      lastError ??= new Error(`transaction ${hash} ended as ${outcome}`);
    }

    if (intent.attempts >= maxAttempts) {
      throw new CascadeError("NOT_CONFIRMED", `${intent.key} not confirmed after ${intent.attempts} attempts: ${String(lastError)}`);
    }
    const tx = await sign();
    intent = { ...intent, status: "pending", attempts: intent.attempts + 1, hash: tx.hash, expiresAt: tx.expiresAt };
    await store.put(intent);
    lastError = undefined;
    try {
      await chain.send(tx);
    } catch (e) {
      lastError = e;
    }
  }
}

/**
 * Fund a plan and survive a crash at any point. Run it again with the same plan and store
 * after a restart: it finds the transaction that was sent and returns its result.
 */
export async function fundDurably(
  chain: DurableChain,
  store: IntentStore,
  plan: Plan,
  opts: DurableOptions = {},
): Promise<Reconciliation> {
  const first: Intent = {
    key: `fund-${plan.planId}`,
    kind: "fund",
    planId: plan.planId,
    fingerprint: planFingerprint(plan),
    status: "pending",
    attempts: 0,
  };
  const confirmed = async () => {
    const r = reconcile(plan, await chain.getPlan(plan.planId));
    return r.funded ? r : null;
  };
  return settle(chain, store, first, confirmed, () => chain.signFund(plan), opts);
}

/** Claim one share and survive a crash at any point. Same rules as `fundDurably`. */
export async function claimDurably(
  chain: DurableChain,
  store: IntentStore,
  planId: string,
  recipient: string,
  opts: DurableOptions = {},
): Promise<{ recipient: string; amount: bigint }> {
  const first: Intent = {
    key: `claim-${planId}-${recipient}`,
    kind: "claim",
    planId,
    recipient,
    status: "pending",
    attempts: 0,
  };
  const confirmed = async () => {
    const plan = await chain.getPlan(planId);
    if (!plan) throw new CascadeError("NOT_CONFIRMED", `Plan ${planId} is not funded`);
    const share = plan.allocations.find((a) => a.recipient === recipient);
    if (!share) throw new CascadeError("INVALID_ADDRESS", `${recipient} is not a recipient of plan ${planId}`);
    return share.claimed ? { recipient, amount: share.amount } : null;
  };
  return settle(chain, store, first, confirmed, () => chain.signClaim(planId, recipient), opts);
}
