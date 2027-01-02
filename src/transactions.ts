import {
  Address,
  BASE_FEE,
  Contract,
  FeeBumpTransaction,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { CascadeError } from "./errors.js";
import { resolveSource } from "./address.js";
import {
  SUPPORTED_EVENT_VERSION,
  decodeEvent,
  decodePlan,
  reconcile,
  type CascadeReceipt,
  type OnChainPlan,
  type Reconciliation,
} from "./receipts.js";
import type { Plan } from "./plan.js";

export interface Signer {
  publicKey: string;
  /** Sign a transaction envelope (base64 XDR) for the given network passphrase. */
  signTransaction(xdrB64: string, networkPassphrase: string): Promise<string>;
}

export interface CascadeConfig {
  rpcUrl: string;
  networkPassphrase: string;
  /** Deployed cascade contract id (C...). */
  contractId: string;
  allowHttp?: boolean;
}

/** A signed envelope that has not necessarily been sent yet. */
export interface SignedTransaction {
  /** Transaction hash, hex. Fixed by the signed content, so it is known before sending. */
  hash: string;
  /** Signed envelope, base64 XDR. */
  xdr: string;
  /** Unix seconds after which the network can no longer include the transaction. */
  expiresAt: number;
}

/** Cost of a funding transaction, from simulation. Fees are in stroops. */
export interface FundPreview {
  minResourceFee: bigint;
  /** Resource fee plus the base inclusion fee: what `prepareFund` bids. */
  totalFee: bigint;
  /** CPU instructions the transaction declares. */
  instructions: number;
}

/** How many times `send` offers a transaction to a node that answers TRY_AGAIN_LATER. */
const SEND_ATTEMPTS = 5;
const EVENT_PAGE_SIZE = 100;
/** Ledger of an RPC event cursor `<toid>-<index>`: the upper 32 bits of the TOID. */
const cursorLedger = (cursor: string) => Number(BigInt(cursor.split("-")[0] || "0") >> 32n);
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const bytes32 = (hex: string) => nativeToScVal(Buffer.from(hex, "hex"), { type: "bytes" });
const addr = (a: string) => new Address(a).toScVal();
const i128 = (v: bigint) => nativeToScVal(v, { type: "i128" });
const sym = (s: string) => xdr.ScVal.scvSymbol(s);

/** Encode the contract's `Allocation { recipient, amount }` struct (map keys sorted). */
export function allocationToScVal(a: { recipient: string; amount: bigint }): xdr.ScVal {
  return xdr.ScVal.scvMap([
    new xdr.ScMapEntry({ key: sym("amount"), val: i128(a.amount) }),
    new xdr.ScMapEntry({ key: sym("recipient"), val: addr(a.recipient) }),
  ]);
}

/** Arguments for `fund(job_ref, payer, total, allocations)`. */
export function fundArgs(plan: Plan): xdr.ScVal[] {
  return [
    bytes32(plan.jobRef),
    addr(plan.payer),
    i128(plan.total),
    xdr.ScVal.scvVec(plan.allocations.map(allocationToScVal)),
  ];
}

export function claimArgs(planId: string, recipient: string): xdr.ScVal[] {
  return [bytes32(planId), addr(recipient)];
}

export class CascadeClient {
  readonly server: rpc.Server;
  constructor(readonly config: CascadeConfig) {
    this.server = new rpc.Server(config.rpcUrl, { allowHttp: config.allowHttp ?? false });
  }

  /** Fail early if the RPC node is on a different network than configured. */
  async assertNetwork(): Promise<void> {
    const net = await this.server.getNetwork();
    if (net.passphrase !== this.config.networkPassphrase) {
      throw new CascadeError(
        "NETWORK_MISMATCH",
        `RPC reports "${net.passphrase}" but config expects "${this.config.networkPassphrase}"`,
      );
    }
  }

  private async build(source: string, method: string, args: xdr.ScVal[]) {
    const account = await this.server.getAccount(resolveSource(source));
    return new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: this.config.networkPassphrase })
      .addOperation(new Contract(this.config.contractId).call(method, ...args))
      .setTimeout(60)
      .build();
  }

  private async buildFund(plan: Plan) {
    if (plan.allocations.some((a) => a.recipient === this.config.contractId)) {
      throw new CascadeError("INVALID_ADDRESS", "The Cascade contract cannot be a recipient");
    }
    await this.assertNetwork();
    return this.build(plan.payer, "fund", fundArgs(plan));
  }

  /** Simulate and assemble a funding transaction. The payer must be the transaction source. */
  async prepareFund(plan: Plan) {
    return this.server.prepareTransaction(await this.buildFund(plan));
  }

  /** Simulate funding without assembling or signing, so the payer sees the cost first. */
  async previewFund(plan: Plan): Promise<FundPreview> {
    const sim = await this.server.simulateTransaction(await this.buildFund(plan));
    if (rpc.Api.isSimulationError(sim)) {
      throw new CascadeError("SIMULATION_FAILED", `fund simulation failed: ${sim.error}`);
    }
    const minResourceFee = BigInt(sim.minResourceFee);
    return {
      minResourceFee,
      totalFee: minResourceFee + BigInt(BASE_FEE),
      instructions: sim.transactionData.build().resources.instructions,
    };
  }

  /** Prepare a claim. `source` (G... or M...) pays the fee and may be a relayer; funds go to the stored recipient. */
  async prepareClaim(planId: string, recipient: string, source: string) {
    await this.assertNetwork();
    return this.server.prepareTransaction(await this.build(source, "claim", claimArgs(planId, recipient)));
  }

  /** Read confirmed plan state by simulation. Returns null when the plan does not exist. */
  async getPlan(planId: string, source: string): Promise<OnChainPlan | null> {
    const tx = await this.build(source, "get_plan", [bytes32(planId)]);
    const sim = await this.server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) {
      if (/Error\(Contract, #2\)/.test(sim.error)) return null;
      throw new CascadeError("NOT_CONFIRMED", `get_plan simulation failed: ${sim.error}`);
    }
    if (!sim.result) return null;
    return decodePlan(sim.result.retval);
  }

  /**
   * Read the funded and claimed events of one plan, oldest first. RPC nodes keep events for
   * a limited time, so `startLedger` must be inside the node's retention window. Events with
   * a schema version this SDK does not know are skipped.
   */
  async getReceipts(planId: string, opts: { startLedger: number }): Promise<CascadeReceipt[]> {
    const id = bytes32(planId).toXDR("base64");
    const filters = [
      {
        type: "contract" as const,
        contractIds: [this.config.contractId],
        topics: [
          [sym("cascade_funded").toXDR("base64"), id],
          [sym("cascade_claimed").toXDR("base64"), id, "*"],
        ],
      },
    ];
    const receipts = new Map<string, CascadeReceipt>();
    let page = await this.server.getEvents({ filters, startLedger: opts.startLedger, limit: EVENT_PAGE_SIZE });
    const lastLedger = page.latestLedger;
    for (;;) {
      for (const e of page.events) {
        const receipt = decodeReceipt(e);
        if (receipt) receipts.set(e.id, receipt);
      }
      // A node scans a bounded number of ledgers per call, so a short or empty page does
      // not mean the end. The cursor says how far the scan got.
      const { cursor } = page;
      if (!cursor || (page.events.length < EVENT_PAGE_SIZE && cursorLedger(cursor) >= lastLedger)) break;
      page = await this.server.getEvents({ filters, cursor, limit: EVENT_PAGE_SIZE });
      if (page.events.length === 0 && page.cursor === cursor) break;
    }
    return [...receipts.values()].sort((a, b) => a.ledger - b.ledger || (a.id < b.id ? -1 : 1));
  }

  /** Sign a prepared transaction without sending it. */
  async sign(tx: { toXDR(): string }, signer: Signer): Promise<SignedTransaction> {
    const signedXdr = await signer.signTransaction(tx.toXDR(), this.config.networkPassphrase);
    const signed = TransactionBuilder.fromXDR(signedXdr, this.config.networkPassphrase);
    const inner = signed instanceof FeeBumpTransaction ? signed.innerTransaction : signed;
    const expiresAt = Number(inner.timeBounds?.maxTime ?? 0);
    if (expiresAt === 0) {
      throw new CascadeError("NOT_CONFIRMED", "The signed transaction has no expiry, so its outcome could stay unknown forever");
    }
    return { hash: Buffer.from(signed.hash()).toString("hex"), xdr: signedXdr, expiresAt };
  }

  /** Send a signed transaction, offering it again while the node answers TRY_AGAIN_LATER. */
  async send(tx: SignedTransaction, retryDelayMs = 1000): Promise<void> {
    const signed = TransactionBuilder.fromXDR(tx.xdr, this.config.networkPassphrase);
    for (let attempt = 1; ; attempt++) {
      const sent = await this.server.sendTransaction(signed);
      if (sent.status === "PENDING" || sent.status === "DUPLICATE") return;
      if (sent.status === "ERROR") {
        const reason = sent.errorResult ? `: ${sent.errorResult.toXDR("base64")}` : "";
        throw new CascadeError("NOT_CONFIRMED", `Submission rejected${reason}`);
      }
      if (attempt === SEND_ATTEMPTS) {
        throw new CascadeError("NOT_CONFIRMED", `The RPC node did not accept the transaction after ${attempt} tries`);
      }
      await sleep(retryDelayMs);
    }
  }

  /** Sign and submit, then poll until the transaction is confirmed or fails. */
  async signAndSubmit(tx: { toXDR(): string }, signer: Signer, timeoutMs = 60_000) {
    const signed = await this.sign(tx, signer);
    await this.send(signed);
    const res = await this.server.pollTransaction(signed.hash, { attempts: Math.ceil(timeoutMs / 1000), sleepStrategy: () => 1000 });
    if (res.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
      throw new CascadeError("NOT_CONFIRMED", `Transaction ${signed.hash} ended as ${res.status}`);
    }
    return res;
  }
}

function decodeReceipt(e: rpc.Api.EventResponse): CascadeReceipt | null {
  // Read the version before the rest: a newer layout must be skipped, not misread.
  const data = scValToNative(e.value) as { version?: unknown } | null;
  if (Number(data?.version) !== SUPPORTED_EVENT_VERSION) return null;
  const event = decodeEvent(e.topic, e.value);
  return event && { ...event, id: e.id, ledger: e.ledger, closedAt: e.ledgerClosedAt, txHash: e.txHash };
}

/** Minimal chain surface used by reconciliation; implemented by CascadeClient adapters or fakes. */
export interface PlanChain {
  getPlan(planId: string): Promise<OnChainPlan | null>;
  /** Submit a funding transaction. May throw after the ledger applied it (lost response). */
  submitFund(plan: Plan): Promise<void>;
}

/** Adapter turning a CascadeClient and signer into a PlanChain. */
export function rpcChain(client: CascadeClient, signer: Signer): PlanChain {
  return {
    getPlan: (id) => client.getPlan(id, signer.publicKey),
    submitFund: async (plan) => {
      const tx = await client.prepareFund(plan);
      await client.signAndSubmit(tx, signer);
    },
  };
}

/**
 * Fund a plan safely under uncertainty. State is checked before every attempt, so a lost
 * RPC response never produces a second funding: if the plan is already on-chain and matches,
 * it is returned as funded; if a different plan holds the id, PLAN_CONFLICT is thrown.
 */
export async function fundWithReconciliation(
  chain: PlanChain,
  plan: Plan,
  opts: { maxAttempts?: number } = {},
): Promise<Reconciliation> {
  const max = opts.maxAttempts ?? 3;
  let lastError: unknown;
  for (let attempt = 0; attempt < max; attempt++) {
    const existing = reconcile(plan, await chain.getPlan(plan.planId));
    if (existing.funded) return existing;
    try {
      await chain.submitFund(plan);
    } catch (e) {
      lastError = e;
    }
  }
  const final = reconcile(plan, await chain.getPlan(plan.planId));
  if (final.funded) return final;
  throw new CascadeError("NOT_CONFIRMED", `Plan not confirmed after ${max} attempts: ${String(lastError)}`);
}

/** Chain surface needed to settle one claim. */
export interface ClaimChain {
  getPlan(planId: string): Promise<OnChainPlan | null>;
  submitClaim(planId: string, recipient: string): Promise<void>;
}

/** Adapter turning a CascadeClient and a fee-paying signer (recipient or relayer) into a ClaimChain. */
export function rpcClaimChain(client: CascadeClient, signer: Signer): ClaimChain {
  return {
    getPlan: (id) => client.getPlan(id, signer.publicKey),
    submitClaim: async (planId, recipient) => {
      const tx = await client.prepareClaim(planId, recipient, signer.publicKey);
      await client.signAndSubmit(tx, signer);
    },
  };
}

/**
 * Claim safely under uncertainty. Confirmed state is checked before every submission, so a
 * share that is already paid is reported as paid and not submitted again.
 */
export async function claimWithReconciliation(
  chain: ClaimChain,
  planId: string,
  recipient: string,
  opts: { maxAttempts?: number } = {},
): Promise<{ recipient: string; amount: bigint }> {
  const max = opts.maxAttempts ?? 3;
  let lastError: unknown;
  for (let attempt = 0; attempt <= max; attempt++) {
    const plan = await chain.getPlan(planId);
    if (!plan) throw new CascadeError("NOT_CONFIRMED", `Plan ${planId} is not funded`);
    const share = plan.allocations.find((a) => a.recipient === recipient);
    if (!share) throw new CascadeError("INVALID_ADDRESS", `${recipient} is not a recipient of plan ${planId}`);
    if (share.claimed) return { recipient, amount: share.amount };
    if (attempt === max) break;
    try {
      await chain.submitClaim(planId, recipient);
    } catch (e) {
      lastError = e;
    }
  }
  throw new CascadeError("NOT_CONFIRMED", `Claim not confirmed after ${max} attempts: ${String(lastError)}`);
}
