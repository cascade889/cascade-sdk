import { describe, expect, it } from "vitest";
import { allocateExact, allocateWeights, compareAddresses, I128_MAX, weightVectors, MAX_RECIPIENTS } from "../src/index.js";
import { addr } from "./helpers.js";

const sum = (xs: { amount: bigint }[]) => xs.reduce((a, x) => a + x.amount, 0n);

describe("allocateWeights", () => {
  for (const v of weightVectors) {
    it(`vector: ${v.name}`, () => {
      const out = allocateWeights(BigInt(v.total), v.shares.map((s) => ({ recipient: addr(s.index), weightBps: BigInt(s.weightBps) })));
      expect(sum(out)).toBe(BigInt(v.total));
      // the extra leftover units depend on canonical order, so compare as multisets by index
      const byIndex = new Map(out.map((o) => [o.recipient, o.amount]));
      const got = Object.keys(v.expected).map((i) => byIndex.get(addr(Number(i)))!).sort();
      const want = Object.values(v.expected).map(BigInt).sort();
      expect(got).toEqual(want);
    });
  }
  it("output is canonically sorted", () => {
    const out = allocateWeights(100n, [0, 1, 2, 3].map((i) => ({ recipient: addr(i), weightBps: 2500n })));
    for (let i = 1; i < out.length; i++) expect(compareAddresses(out[i - 1]!.recipient, out[i]!.recipient)).toBeLessThan(0);
  });
  it("ties go to the canonical-first address and input order does not matter", () => {
    const a = [0, 1, 2].map((i) => ({ recipient: addr(i), weightBps: i === 0 ? 3334n : 3333n }));
    const x = allocateWeights(100n, a);
    const y = allocateWeights(100n, [...a].reverse());
    expect(x).toEqual(y);
    // 3 units over two equal weights: the canonical-first address gets the odd unit.
    const t = allocateWeights(3n, [{ recipient: addr(0), weightBps: 5000n }, { recipient: addr(1), weightBps: 5000n }]);
    expect(t.map((e) => e.amount)).toEqual([2n, 1n]);
  });
  it("rejects a final zero payout with guidance", () => {
    expect(() => allocateWeights(10n, [{ recipient: addr(0), weightBps: 9999n }, { recipient: addr(1), weightBps: 1n }])).toThrow(/receive 0/);
  });
  it("rejects weights not totalling 10000 and negative weights", () => {
    expect(() => allocateWeights(10n, [{ recipient: addr(0), weightBps: 9000n }])).toThrow(/10000/);
    expect(() => allocateWeights(10n, [{ recipient: addr(0), weightBps: -1n }, { recipient: addr(1), weightBps: 10001n }])).toThrow(/negative/);
  });
  it("handles totals up to i128 max exactly", () => {
    const out = allocateWeights(I128_MAX, [{ recipient: addr(0), weightBps: 5000n }, { recipient: addr(1), weightBps: 5000n }]);
    expect(sum(out)).toBe(I128_MAX);
    expect(() => allocateWeights(I128_MAX + 1n, [{ recipient: addr(0), weightBps: 10000n }])).toThrow(/i128/);
  });
  it("enforces the recipient cap", () => {
    const shares = Array.from({ length: MAX_RECIPIENTS + 1 }, (_, i) => ({ recipient: addr(i), weightBps: i === 0 ? 9984n : 1n }));
    expect(() => allocateWeights(1_000_000n, shares)).toThrow(/At most/);
  });
});

describe("allocateExact", () => {
  it("merges duplicates, sorts and checks the sum", () => {
    const out = allocateExact(30n, [{ recipient: addr(2), amount: 10n }, { recipient: addr(1), amount: 5n }, { recipient: addr(1).toLowerCase(), amount: 15n }]);
    expect(out).toHaveLength(2);
    expect(sum(out)).toBe(30n);
  });
  it("rejects zero, negative, and mismatched amounts", () => {
    expect(() => allocateExact(10n, [{ recipient: addr(1), amount: 0n }, { recipient: addr(2), amount: 10n }])).toThrow(/receive 0/);
    expect(() => allocateExact(10n, [{ recipient: addr(1), amount: -1n }])).toThrow(/negative/);
    expect(() => allocateExact(10n, [{ recipient: addr(1), amount: 9n }])).toThrow(/sum/i);
  });
});
