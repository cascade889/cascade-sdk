import { describe, expect, it } from "vitest";
import {
  MemoryIntentStore,
  allocateExact,
  buildPlan,
  claimDurably,
  deriveJobRef,
  fundDurably,
  type DurableChain,
  type OnChainPlan,
  type SignedTransaction,
  type TransactionOutcome,
} from "../src/index.js";
import { addr } from "./helpers.js";

const plan = buildPlan({
  jobRef: deriveJobRef("job-durable"),
  payer: addr(9),
  total: 100n,
  allocations: allocateExact(100n, [
    { recipient: addr(1), amount: 60n },
    { recipient: addr(2), amount: 40n },
  ]),
});
const LIFETIME = 60;

/**
 * Fake ledger. Time moves only when the code under test sleeps. `onSend` decides what
 * happens to each transaction: applied now, applied after some seconds, or dropped.
 */
class Ledger implements DurableChain {
  clock = 1000;
  state: OnChainPlan | null = null;
  signed = 0;
  sent: string[] = [];
  applied = 0;
  lookups = 0;
  lookupFails = false;
  onSend: (n: number) => { applyAfter?: number; fail?: boolean; throws?: string } = () => ({ applyAfter: 0 });
  private readonly effects = new Map<string, () => void>();
  private readonly pending: { at: number; hash: string; fail: boolean }[] = [];
  private readonly outcomes = new Map<string, TransactionOutcome>();

  private settle() {
    for (const p of this.pending.splice(0)) {
      if (p.at > this.clock) this.pending.push(p);
      else if (p.fail) this.outcomes.set(p.hash, "FAILED");
      else {
        this.effects.get(p.hash)!();
        this.applied++;
        this.outcomes.set(p.hash, "SUCCESS");
      }
    }
  }
  private sign(effect: () => void): SignedTransaction {
    const hash = `tx${++this.signed}`;
    this.effects.set(hash, effect);
    return { hash, xdr: "", expiresAt: this.clock + LIFETIME };
  }
  async getPlan() {
    this.settle();
    return this.state && structuredClone(this.state);
  }
  async signFund() {
    return this.sign(() => {
      if (this.state) throw new Error("PlanExists");
      this.state = { payer: plan.payer, total: plan.total, claimed: 0n, allocations: plan.allocations.map((a) => ({ ...a, claimed: false })) };
    });
  }
  async signClaim(_planId: string, recipient: string) {
    return this.sign(() => {
      const share = this.state!.allocations.find((a) => a.recipient === recipient)!;
      if (share.claimed) throw new Error("AlreadyClaimed");
      share.claimed = true;
      this.state!.claimed += share.amount;
    });
  }
  async send(tx: SignedTransaction) {
    this.sent.push(tx.hash);
    const { applyAfter, fail = false, throws } = this.onSend(this.sent.length);
    if (applyAfter !== undefined) this.pending.push({ at: this.clock + applyAfter, hash: tx.hash, fail });
    if (throws) throw new Error(throws);
  }
  async lookup(hash: string): Promise<TransactionOutcome> {
    this.lookups++;
    if (this.lookupFails) throw new Error("node down");
    this.settle();
    return this.outcomes.get(hash) ?? "NOT_FOUND";
  }
  opts = { now: () => this.clock, sleep: async (ms: number) => void (this.clock += ms / 1000) };
}

/** A store that stops the process at a chosen write, before or after it reaches the disk. */
class CrashingStore extends MemoryIntentStore {
  crash: "before" | "after" | null = null;
  override async put(intent: Parameters<MemoryIntentStore["put"]>[0]) {
    if (this.crash === "before") throw new Error("crash");
    await super.put(intent);
    if (this.crash === "after") throw new Error("crash");
  }
}
const KEY = `fund-${plan.planId}`;

describe("fundDurably", () => {
  it("funds once and records the confirmed intent", async () => {
    const ledger = new Ledger();
    const store = new MemoryIntentStore();
    const r = await fundDurably(ledger, store, plan, ledger.opts);
    expect(r.unclaimed).toHaveLength(2);
    expect(await store.get(KEY)).toMatchObject({ status: "confirmed", attempts: 1, hash: "tx1" });
    await fundDurably(ledger, store, plan, ledger.opts);
    expect(ledger.signed).toBe(1);
  });

  it("writes the hash down before sending", async () => {
    const ledger = new Ledger();
    const store = new MemoryIntentStore();
    let recorded: string | undefined;
    const send = ledger.send.bind(ledger);
    ledger.send = async (tx) => {
      recorded = (await store.get(KEY))?.hash;
      return send(tx);
    };
    await fundDurably(ledger, store, plan, ledger.opts);
    expect(recorded).toBe("tx1");
  });

  it("does not sign again while a transaction with a lost response can still land", async () => {
    const ledger = new Ledger();
    ledger.onSend = () => ({ applyAfter: 45, throws: "socket closed" });
    await fundDurably(ledger, new MemoryIntentStore(), plan, ledger.opts);
    expect(ledger).toMatchObject({ signed: 1, applied: 1 });
  });

  it("after a crash between sending and the answer, finds the sent transaction", async () => {
    const ledger = new Ledger();
    const store = new MemoryIntentStore();
    ledger.onSend = () => ({ applyAfter: 30 });
    ledger.lookup = async () => { throw new Error("unused"); };
    const dying = { now: ledger.opts.now, sleep: async () => { throw new Error("crash"); } };
    await expect(fundDurably(ledger, store, plan, dying)).rejects.toThrow("crash");

    delete (ledger as Partial<Ledger>).lookup; // the restarted process reaches the node again
    const r = await fundDurably(ledger, store, plan, ledger.opts);
    expect(r.funded).toBe(true);
    expect(ledger).toMatchObject({ signed: 1, applied: 1 });
  });

  it("after a crash between recording and sending, waits for expiry and signs one more", async () => {
    const ledger = new Ledger();
    const store = new CrashingStore();
    store.crash = "after";
    await expect(fundDurably(ledger, store, plan, ledger.opts)).rejects.toThrow("crash");
    expect(ledger.sent).toEqual([]);

    store.crash = null;
    const start = ledger.clock;
    await fundDurably(ledger, store, plan, ledger.opts);
    expect(ledger.clock - start).toBeGreaterThan(LIFETIME);
    expect(ledger.sent).toEqual(["tx2"]);
    expect(ledger.applied).toBe(1);
  });

  it("never sends when the record could not be written", async () => {
    const ledger = new Ledger();
    const store = new CrashingStore();
    store.crash = "before";
    await expect(fundDurably(ledger, store, plan, ledger.opts)).rejects.toThrow("crash");
    expect(ledger.sent).toEqual([]);
  });

  it("does not sign another transaction when the node cannot answer", async () => {
    const ledger = new Ledger();
    ledger.onSend = () => ({});
    ledger.lookupFails = true;
    await expect(fundDurably(ledger, new MemoryIntentStore(), plan, ledger.opts)).rejects.toMatchObject({ code: "NOT_CONFIRMED" });
    expect(ledger.signed).toBe(1);
  });

  it("counts attempts across restarts and then gives up", async () => {
    const ledger = new Ledger();
    const store = new MemoryIntentStore();
    ledger.onSend = () => ({});
    const opts = { ...ledger.opts, maxAttempts: 2 };
    await expect(fundDurably(ledger, store, plan, opts)).rejects.toMatchObject({ code: "NOT_CONFIRMED" });
    await expect(fundDurably(ledger, store, plan, opts)).rejects.toMatchObject({ code: "NOT_CONFIRMED" });
    expect(ledger.signed).toBe(2);
  });

  it("retries right away after a failed transaction", async () => {
    const ledger = new Ledger();
    ledger.onSend = (n) => ({ applyAfter: 0, fail: n === 1 });
    await fundDurably(ledger, new MemoryIntentStore(), plan, ledger.opts);
    expect(ledger).toMatchObject({ signed: 2, applied: 1, clock: 1000 });
  });

  it("refuses a store record made for different plan contents", async () => {
    const ledger = new Ledger();
    const store = new MemoryIntentStore();
    await store.put({ key: KEY, kind: "fund", planId: plan.planId, fingerprint: "00", status: "pending", attempts: 1 });
    await expect(fundDurably(ledger, store, plan, ledger.opts)).rejects.toMatchObject({ code: "PLAN_CONFLICT" });
    expect(ledger.signed).toBe(0);
  });
});

describe("claimDurably", () => {
  it("pays once when the response is lost and the process restarts", async () => {
    const ledger = new Ledger();
    const store = new MemoryIntentStore();
    await fundDurably(ledger, store, plan, ledger.opts);
    ledger.onSend = () => ({ applyAfter: 20, throws: "socket closed" });
    const dying = { now: ledger.opts.now, sleep: async () => { throw new Error("crash"); } };
    await expect(claimDurably(ledger, store, plan.planId, addr(1), dying)).rejects.toThrow("crash");
    expect(await claimDurably(ledger, store, plan.planId, addr(1), ledger.opts)).toEqual({ recipient: addr(1), amount: 60n });
    expect(ledger).toMatchObject({ signed: 2, applied: 2 });
    expect(ledger.state!.claimed).toBe(60n);
  });

  it("rejects an unfunded plan and a stranger without signing", async () => {
    const ledger = new Ledger();
    const store = new MemoryIntentStore();
    await expect(claimDurably(ledger, store, plan.planId, addr(1), ledger.opts)).rejects.toMatchObject({ code: "NOT_CONFIRMED" });
    await fundDurably(ledger, store, plan, ledger.opts);
    await expect(claimDurably(ledger, store, plan.planId, addr(7), ledger.opts)).rejects.toMatchObject({ code: "INVALID_ADDRESS" });
    expect(ledger.signed).toBe(1);
  });
});
