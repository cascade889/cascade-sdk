import { describe, expect, it } from "vitest";
import { Networks } from "@stellar/stellar-sdk";
import { CascadeClient } from "../src/index.js";

describe("network configuration", () => {
  it("rejects an RPC node on a different network", async () => {
    const client = new CascadeClient({ rpcUrl: "http://localhost:1", networkPassphrase: Networks.TESTNET, contractId: "C".padEnd(56, "A"), allowHttp: true });
    client.server.getNetwork = async () => ({ passphrase: Networks.PUBLIC, friendbotUrl: undefined, protocolVersion: 30 }) as never;
    await expect(client.assertNetwork()).rejects.toMatchObject({ code: "NETWORK_MISMATCH" });
  });
});
