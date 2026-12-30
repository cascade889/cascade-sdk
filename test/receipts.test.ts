import { describe, expect, it } from "vitest";
import { nativeToScVal, xdr, Address } from "@stellar/stellar-sdk";
import { decodeEvent, decodePlan } from "../src/index.js";
import { addr } from "./helpers.js";

const sym = (s: string) => xdr.ScVal.scvSymbol(s);
const map = (o: Record<string, xdr.ScVal>) =>
  xdr.ScVal.scvMap(Object.keys(o).sort().map((k) => new xdr.ScMapEntry({ key: sym(k), val: o[k]! })));
const i128 = (v: bigint) => nativeToScVal(v, { type: "i128" });
const id = Buffer.alloc(32, 7);
const idScVal = nativeToScVal(id, { type: "bytes" });

describe("receipt decoding", () => {
  it("decodes a funded event fixture", () => {
    const e = decodeEvent(
      [sym("cascade_funded"), idScVal],
      map({ version: nativeToScVal(1, { type: "u32" }), payer: new Address(addr(9)).toScVal(), total: i128(100n), recipients: nativeToScVal(3, { type: "u32" }) }),
    );
    expect(e).toEqual({ kind: "funded", planId: id.toString("hex"), version: 1, payer: addr(9), total: 100n, recipients: 3 });
  });
  it("decodes a claimed event fixture", () => {
    const e = decodeEvent(
      [sym("cascade_claimed"), idScVal, new Address(addr(1)).toScVal()],
      map({ version: nativeToScVal(1, { type: "u32" }), amount: i128(50n) }),
    );
    expect(e).toEqual({ kind: "claimed", planId: id.toString("hex"), recipient: addr(1), version: 1, amount: 50n });
  });
  it("ignores unrelated events", () => {
    expect(decodeEvent([sym("transfer")], xdr.ScVal.scvVoid())).toBeNull();
  });
  it("decodes get_plan", () => {
    const alloc = map({ recipient: new Address(addr(1)).toScVal(), amount: i128(100n), claimed: xdr.ScVal.scvBool(true) });
    const p = decodePlan(map({ payer: new Address(addr(9)).toScVal(), total: i128(100n), claimed: i128(100n), allocations: xdr.ScVal.scvVec([alloc]) }));
    expect(p.allocations[0]).toEqual({ recipient: addr(1), amount: 100n, claimed: true });
  });
});
