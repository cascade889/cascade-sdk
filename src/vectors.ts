/**
 * Shared test vectors for canonical allocation. Other implementations (and the contract's
 * tests) can reuse these. Recipients are ed25519 public keys derived from fixed seeds in
 * the SDK tests; here we only describe weights and expected amounts by index.
 */
export interface WeightVector {
  name: string;
  total: string;
  /** weights per recipient index, in input order; repeated index means a repeated recipient */
  shares: { index: number; weightBps: number }[];
  /** expected amount by recipient index */
  expected: Record<number, string>;
}

export const weightVectors: WeightVector[] = [
  { name: "even three-way split with leftover", total: "100", shares: [{ index: 0, weightBps: 3334 }, { index: 1, weightBps: 3333 }, { index: 2, weightBps: 3333 }], expected: { 0: "34", 1: "33", 2: "33" } },
  { name: "repeated recipient is merged before rounding", total: "10", shares: [{ index: 0, weightBps: 2500 }, { index: 1, weightBps: 5000 }, { index: 0, weightBps: 2500 }], expected: { 0: "5", 1: "5" } },
  { name: "exact basis points", total: "1000000", shares: [{ index: 0, weightBps: 7000 }, { index: 1, weightBps: 2000 }, { index: 2, weightBps: 1000 }], expected: { 0: "700000", 1: "200000", 2: "100000" } },
];

/**
 * Plan id vector shared with the contract tests (`tests/funding.rs`, `plan_id_matches_sdk_vector`):
 * `sha256(payer ScVal XDR || jobRef)`. The payer is the key pair from `Buffer.alloc(32, 10)`
 * as an ed25519 seed. Test key only; it has never been used on any network.
 */
export const planIdVector = {
  payer: "GBB2OLTRIQAXMLPWNNUME3P334TIFKXMT4SHJ3FEME7EESQPXL6TZAU6",
  jobRef: "026ab639c21df8aa80e5789370a9db1b8b524b776fd8a0c2ba71efb377ecc7d9",
  planId: "8516ca937f7e37a1b972d1112befbb25ee0246560df2d5819314ad53fb044b6a",
} as const;

/** Four addresses in canonical order (ascending ScAddress XDR bytes), reused by the contract's ordering test. */
export const orderVector: readonly string[] = [
  "GBXHUHG5FGYLPD6RHL2MKWMP572O6KUXCZXDZJXS4T57ZTMAKBN7DWXN",
  "GCATS5YOVB6ROX2WUNKGNQ2MP3GMXDMKSG2O4N5CLX3A6W4PZGZZI55U",
  "GDFJHLAXAUMHA4OWPOB4P7YO72AQR2HMIUYFOXLXE2DZGM633K7HZDQP",
  "GDWUSKGGFDI4FRXK5EBTRECZSVQSSWJHHJOGH6JWG3AUMFFMQ435DIAG",
];
