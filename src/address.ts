import { Address, StrKey, MuxedAccount } from "@stellar/stellar-sdk";
import { CascadeError } from "./errors.js";

/** Largest value the contract's i128 amounts can hold. */
export const I128_MAX = (1n << 127n) - 1n;

/** Validate a G... or C... address and return its canonical strkey form. */
export function normalizeAddress(input: string): string {
  const s = input.trim().toUpperCase();
  if (StrKey.isValidMuxedContract(s)) {
    throw new CascadeError(
      "INVALID_ADDRESS",
      `Muxed contract addresses (W..., CAP-0084) are not supported, use the C... contract address: ${input}`,
    );
  }
  if (StrKey.isValidMed25519PublicKey(s)) {
    throw new CascadeError(
      "INVALID_ADDRESS",
      `Muxed accounts (M...) cannot be a payee or plan payer, use the G... account: ${input}`,
    );
  }
  if (!StrKey.isValidEd25519PublicKey(s) && !StrKey.isValidContract(s)) {
    throw new CascadeError("INVALID_ADDRESS", `Not a valid G or C address: ${input}`);
  }
  return s;
}

/**
 * Resolve the account that pays a transaction's fee. An M... address resolves to its
 * underlying G... account: Soroban transactions cannot carry a muxed source, and the
 * sequence number and the fee belong to the G... account either way.
 */
export function resolveSource(input: string): string {
  const s = input.trim().toUpperCase();
  if (StrKey.isValidMed25519PublicKey(s)) return MuxedAccount.fromAddress(s, "0").baseAccount().accountId();
  if (StrKey.isValidEd25519PublicKey(s)) return s;
  throw new CascadeError("INVALID_ADDRESS", `A transaction source must be a G... or M... account: ${input}`);
}

/** XDR bytes of an address, the basis of canonical ordering (matches the host's ordering). */
export function addressBytes(address: string): Buffer {
  return Buffer.from(Address.fromString(address).toScVal().toXDR());
}

/** Canonical comparison: lexicographic on the ScAddress XDR bytes. */
export function compareAddresses(a: string, b: string): number {
  return Buffer.compare(addressBytes(a), addressBytes(b));
}

export function assertI128(amount: bigint, what = "amount"): void {
  if (amount < 0n || amount > I128_MAX) {
    throw new CascadeError("INVALID_AMOUNT", `${what} is outside the contract's i128 range`);
  }
}
