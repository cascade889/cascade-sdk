import { Address, StrKey } from "@stellar/stellar-sdk";
import { CascadeError } from "./errors.js";

/** Largest value the contract's i128 amounts can hold. */
export const I128_MAX = (1n << 127n) - 1n;

/** Validate a G... or C... address and return its canonical strkey form. */
export function normalizeAddress(input: string): string {
  const s = input.trim().toUpperCase();
  if (!StrKey.isValidEd25519PublicKey(s) && !StrKey.isValidContract(s)) {
    throw new CascadeError("INVALID_ADDRESS", `Not a valid G or C address: ${input}`);
  }
  return s;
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
