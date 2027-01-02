import { describe, expect, it } from "vitest";
import {
  Account,
  MuxedAccount,
  Networks,
  SorobanDataBuilder,
  StrKey,
  TransactionBuilder,
  nativeToScVal,
  xdr,
} from "@stellar/stellar-sdk";
import { CascadeClient, allocateExact, buildPlan, deriveJobRef, normalizeAddress, type Signer } from "../src/index.js";
import { addr, kp } from "./helpers.js";

const contractId = StrKey.encodeContract(Buffer.alloc(32, 7));
const muxed = new MuxedAccount(new Account(addr(9), "0"), "42").accountId();
const muxedContract = StrKey.encodeMuxedContract(Buffer.alloc(40, 7));
const plan = buildPlan({
  jobRef: deriveJobRef("job-client"),
  payer: addr(9),
  total: 100n,
  allocations: allocateExact(100n, [{ recipient: addr(1), amount: 100n }]),
});
const signer: Signer = {
  publicKey: addr(9),
  async signTransaction(envelope, passphrase) {
    const tx = TransactionBuilder.fromXDR(envelope, passphrase);
    tx.sign(kp(9));
    return tx.toXDR();
  },
};

type Server = CascadeClient["server"];
/** A client whose RPC server is replaced method by method. */
function clientWith(server: Partial<Record<keyof Server, unknown>>) {
  const client = new CascadeClient({ rpcUrl: "https://rpc.invalid", networkPassphrase: Networks.TESTNET, contractId });
  const requested: string[] = [];
  Object.assign(client.server, {
    getNetwork: async () => ({ passphrase: Networks.TESTNET }),
    getAccount: async (id: string) => (requested.push(id), new Account(id, "5")),
    prepareTransaction: async (tx: unknown) => tx,
    ...server,
  });
  return { client, requested };
}

describe("transaction source", () => {
  it("resolves a muxed source to its base account", async () => {
    const { client, requested } = clientWith({});
    const tx = await client.prepareClaim(plan.planId, addr(1), muxed);
    expect(requested).toEqual([addr(9)]);
    const sent = TransactionBuilder.fromXDR(tx.toXDR(), Networks.TESTNET);
    expect(sent).toMatchObject({ source: addr(9), sequence: "6" });
  });

  it("keeps a plain G source as it is", async () => {
    const { client } = clientWith({});
    expect(await client.prepareClaim(plan.planId, addr(1), addr(9))).toMatchObject({ source: addr(9), sequence: "6" });
  });

  it("rejects a contract as source, and muxed addresses as recipients", async () => {
    const { client } = clientWith({});
    await expect(client.prepareClaim(plan.planId, addr(1), contractId)).rejects.toMatchObject({ code: "INVALID_ADDRESS" });
    expect(() => normalizeAddress(muxedContract)).toThrowError(/CAP-0084/);
    expect(() => normalizeAddress(muxed)).toThrowError(/use the G\.\.\. account/);
  });
});

describe("previewFund", () => {
  it("returns the simulated cost without assembling a transaction", async () => {
    const { client } = clientWith({
      prepareTransaction: async () => { throw new Error("must not assemble"); },
      simulateTransaction: async () => ({
        transactionData: new SorobanDataBuilder().setResources(1_209_230, 0, 0),
        minResourceFee: "41029671",
      }),
    });
    expect(await client.previewFund(plan)).toEqual({ minResourceFee: 41_029_671n, totalFee: 41_029_771n, instructions: 1_209_230 });
  });

  it("turns a simulation error into a CascadeError", async () => {
    const { client } = clientWith({ simulateTransaction: async () => ({ error: "Error(Contract, #1)" }) });
    await expect(client.previewFund(plan)).rejects.toMatchObject({
      code: "SIMULATION_FAILED",
      message: expect.stringContaining("Error(Contract, #1)") as string,
    });
  });
});

describe("sign and send", () => {
  it("knows the hash and expiry before sending", async () => {
    const { client } = clientWith({});
    const tx = await client.prepareFund(plan);
    const signed = await client.sign(tx, signer);
    expect(signed.hash).toBe(Buffer.from(tx.hash()).toString("hex"));
    expect(signed.expiresAt).toBeGreaterThan(Date.now() / 1000);
  });

  it("offers the same transaction again on TRY_AGAIN_LATER and accepts DUPLICATE", async () => {
    const answers = ["TRY_AGAIN_LATER", "TRY_AGAIN_LATER", "DUPLICATE"];
    const { client } = clientWith({ sendTransaction: async () => ({ status: answers.shift() }) });
    const signed = await client.sign(await client.prepareFund(plan), signer);
    await client.send(signed, 0);
    expect(answers).toEqual([]);
  });

  it("stops on ERROR, and after five refusals", async () => {
    let calls = 0;
    let status = "ERROR";
    const { client } = clientWith({ sendTransaction: async () => (calls++, { status }) });
    const signed = await client.sign(await client.prepareFund(plan), signer);
    await expect(client.send(signed, 0)).rejects.toMatchObject({ code: "NOT_CONFIRMED" });
    expect(calls).toBe(1);
    calls = 0;
    status = "TRY_AGAIN_LATER";
    await expect(client.send(signed, 0)).rejects.toThrowError(/after 5 tries/);
    expect(calls).toBe(5);
  });
});

describe("getReceipts", () => {
  const topic = (name: string, recipient?: string) => [
    nativeToScVal(name, { type: "symbol" }),
    xdr.ScVal.scvBytes(Buffer.from(plan.planId, "hex")),
    ...(recipient ? [nativeToScVal(recipient, { type: "address" })] : []),
  ];
  const cursorAt = (ledger: number) => `${(BigInt(ledger) << 32n).toString()}-0000000000`;
  const event = (ledger: number, n: number, name: string, data: object, recipient?: string) => ({
    id: `${(BigInt(ledger) << 32n).toString().padStart(19, "0")}-${String(n).padStart(10, "0")}`,
    ledger,
    ledgerClosedAt: "2026-12-30T00:00:00Z",
    txHash: `hash${ledger}`,
    topic: topic(name, recipient),
    value: nativeToScVal(data),
  });
  const funded = event(10, 1, "cascade_funded", { version: 1, payer: addr(9), total: 100n, recipients: 2 });
  const first = event(4000, 1, "cascade_claimed", { version: 1, amount: 60n }, addr(1));
  const second = event(4000, 2, "cascade_claimed", { version: 1, amount: 40n }, addr(2));
  const newer = event(4001, 1, "cascade_claimed", { version: 2, shape: "changed" }, addr(2));

  it("follows the cursor through empty and overlapping pages and returns ledger order", async () => {
    const pages = [
      { events: [funded], cursor: cursorAt(1000), latestLedger: 5000 },
      { events: [], cursor: cursorAt(2000), latestLedger: 5001 },
      { events: [second, first], cursor: cursorAt(4500), latestLedger: 5002 },
      { events: [first, newer], cursor: cursorAt(5002), latestLedger: 5002 },
    ];
    const requests: Record<string, unknown>[] = [];
    const { client } = clientWith({ getEvents: async (r: Record<string, unknown>) => (requests.push(r), pages.shift()) });
    const receipts = await client.getReceipts(plan.planId, { startLedger: 5 });
    expect(receipts.map((r) => [r.kind, r.ledger, r.txHash])).toEqual([
      ["funded", 10, "hash10"],
      ["claimed", 4000, "hash4000"],
      ["claimed", 4000, "hash4000"],
    ]);
    expect(receipts[1]).toMatchObject({ recipient: addr(1), amount: 60n });
    expect(pages).toHaveLength(0);
    expect(requests[0]).toMatchObject({ startLedger: 5 });
    expect(requests.slice(1).every((r) => r.startLedger === undefined)).toBe(true);
  });

  it("filters by contract and plan id", async () => {
    let request: { filters: { contractIds: string[]; topics: string[][] }[] } | undefined;
    const { client } = clientWith({
      getEvents: async (r: typeof request) => ((request = r), { events: [], cursor: cursorAt(9), latestLedger: 9 }),
    });
    expect(await client.getReceipts(plan.planId, { startLedger: 5 })).toEqual([]);
    const filter = request!.filters[0]!;
    expect(filter.contractIds).toEqual([contractId]);
    expect(filter.topics.map((t) => t.length)).toEqual([2, 3]);
    for (const t of filter.topics) expect(t[1]).toBe(topic("x")[1]!.toXDR("base64"));
  });

  it("ends when the cursor stops moving", async () => {
    let calls = 0;
    const { client } = clientWith({ getEvents: async () => (calls++, { events: [], cursor: cursorAt(3), latestLedger: 100 }) });
    expect(await client.getReceipts(plan.planId, { startLedger: 1 })).toEqual([]);
    expect(calls).toBe(2);
  });
});
