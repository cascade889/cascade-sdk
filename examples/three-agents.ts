/**
 * Three agents, one funding transaction, three claims. Testnet only.
 *
 * Needs a deployed Cascade contract that settles in the native XLM Stellar Asset Contract:
 *   CASCADE_CONTRACT_ID=C... npm run example
 * Throwaway accounts are generated at runtime and funded by Friendbot. No key is written to disk.
 */
import { readFileSync } from "node:fs";
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import {
  CascadeClient,
  allocateWeights,
  assertMinimums,
  buildPlan,
  claimWithReconciliation,
  deriveJobRef,
  fundWithReconciliation,
  loadPolicy,
  rpcChain,
  rpcClaimChain,
  sharesFromPolicy,
  summarizePlan,
  validateCallGraph,
  type Signer,
} from "../src/index.js";

const contractId = process.env.CASCADE_CONTRACT_ID;
if (!contractId) throw new Error("Set CASCADE_CONTRACT_ID to a testnet Cascade contract (see README)");
const rpcUrl = process.env.CASCADE_RPC_URL ?? "https://soroban-testnet.stellar.org";
const horizon = process.env.CASCADE_HORIZON_URL ?? "https://horizon-testnet.stellar.org";

const signerFor = (kp: Keypair): Signer => ({
  publicKey: kp.publicKey(),
  async signTransaction(xdrB64, passphrase) {
    const tx = TransactionBuilder.fromXDR(xdrB64, passphrase);
    tx.sign(kp);
    return tx.toXDR();
  },
});

async function fund(address: string) {
  const res = await fetch(`https://friendbot.stellar.org/?addr=${address}`);
  if (!res.ok) throw new Error(`Friendbot failed for ${address}: ${res.status}`);
}

async function xlm(address: string): Promise<bigint> {
  const acct = (await (await fetch(`${horizon}/accounts/${address}`)).json()) as {
    balances: { asset_type: string; balance: string }[];
  };
  const native = acct.balances.find((b) => b.asset_type === "native")!.balance;
  const [whole, frac = ""] = native.split(".");
  return BigInt(whole!) * 10_000_000n + BigInt(frac.padEnd(7, "0"));
}

const payer = Keypair.random();
const services = { orchestrator: Keypair.random(), scraper: Keypair.random(), summarizer: Keypair.random() };
await Promise.all([payer, ...Object.values(services)].map((k) => fund(k.publicKey())));

// 1. The payer's registry and the call graph an orchestrator reported for this job.
const registry = Object.fromEntries(Object.entries(services).map(([name, kp]) => [name, kp.publicKey()]));
const graph = validateCallGraph(
  {
    root: "orchestrator",
    edges: [
      { caller: "orchestrator", callee: "scraper" },
      { caller: "orchestrator", callee: "summarizer" },
    ],
  },
  registry,
);

// 2. The payer's policy: basis points per service. The graph alone grants nothing.
const total = 10_000_000n; // 1 XLM in stroops
const policy = loadPolicy(
  readFileSync(new URL("../test/fixtures/three-agents.policy.json", import.meta.url), "utf8"),
  { services: Object.keys(registry) },
);
const allocations = allocateWeights(total, sharesFromPolicy(graph, policy.weights));
assertMinimums(graph, allocations, policy.minAmounts);
const plan = buildPlan({ jobRef: deriveJobRef(`demo-${Date.now()}`), payer: payer.publicKey(), total, allocations });
console.log(summarizePlan(plan));

// 3. Fund once. State is checked before every attempt, so a retry never funds twice.
const client = new CascadeClient({ rpcUrl, networkPassphrase: Networks.TESTNET, contractId });
const { totalFee } = await client.previewFund(plan);
console.log(`funding fee: at most ${totalFee} stroops`);
const before = await Promise.all(allocations.map((a) => xlm(a.recipient)));
const funded = await fundWithReconciliation(rpcChain(client, signerFor(payer)), plan);
console.log(`funded plan ${funded.planId}`);

// 4. The payer relays all three claims; each pays only the stored recipient.
const relayer = signerFor(payer);
for (const a of allocations) {
  await claimWithReconciliation(rpcClaimChain(client, relayer), plan.planId, a.recipient);
}
const after = await Promise.all(allocations.map((a) => xlm(a.recipient)));
allocations.forEach((a, i) => {
  const received = after[i]! - before[i]!;
  console.log(`${a.recipient}: expected ${a.amount}, received ${received}`);
  if (received !== a.amount) throw new Error("Balance does not match the signed plan");
});
console.log("All three recipients received exactly their signed share.");
