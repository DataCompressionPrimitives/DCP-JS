import { InvalidArgumentError } from "../errors.js";

/** XOR rollback-state deltas for fixed-size game state snapshots. */
export class XorRollbackDelta {
  private constructor() {}

  /** Computes the bytewise XOR delta between base and current state arrays. */
  public static delta(
    base: ArrayLike<number> | null | undefined,
    current: ArrayLike<number> | null | undefined
  ): Uint8Array {
    XorRollbackDelta.validate(base, current);
    const first = base as ArrayLike<number>;
    const second = current as ArrayLike<number>;
    const delta = new Uint8Array(first.length);
    for (let index = 0; index < first.length; index++) {
      delta[index] = (first[index] ^ second[index]) & 0xff;
    }
    return delta;
  }

  /** Applies an XOR delta to a base state array. */
  public static apply(
    base: ArrayLike<number> | null | undefined,
    delta: ArrayLike<number> | null | undefined
  ): Uint8Array {
    return XorRollbackDelta.delta(base, delta);
  }

  private static validate(
    base: ArrayLike<number> | null | undefined,
    other: ArrayLike<number> | null | undefined
  ): void {
    if (base === null || base === undefined || other === null || other === undefined) {
      throw new InvalidArgumentError("State arrays must not be null.");
    }
    if (base.length !== other.length) {
      throw new InvalidArgumentError("Rollback state arrays must have equal lengths.");
    }
  }
}

export default XorRollbackDelta;
