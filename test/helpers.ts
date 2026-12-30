import { Keypair } from "@stellar/stellar-sdk";

/** Deterministic throwaway keypairs for tests. Never used on any network. */
export function kp(i: number): Keypair {
  const seed = Buffer.alloc(32, i + 1);
  return Keypair.fromRawEd25519Seed(seed);
}
export const addr = (i: number) => kp(i).publicKey();
