export type CascadeErrorCode =
  | "CYCLE"
  | "DUPLICATE_EDGE"
  | "UNKNOWN_SERVICE"
  | "UNKNOWN_NODE"
  | "INVALID_ADDRESS"
  | "INVALID_PLAN"
  | "INVALID_AMOUNT"
  | "INVALID_WEIGHTS"
  | "TOO_MANY_RECIPIENTS"
  | "ZERO_PAYOUT"
  | "SUM_MISMATCH"
  | "NETWORK_MISMATCH"
  | "PLAN_CONFLICT"
  | "NOT_CONFIRMED"
  | "SIMULATION_FAILED"
  | "INVALID_POLICY"
  | "BELOW_MINIMUM"
  | "STORE_ERROR";

export class CascadeError extends Error {
  constructor(
    public readonly code: CascadeErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "CascadeError";
  }
}
