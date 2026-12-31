import { InvalidArgumentError } from "../errors.js";

/** XOR mip-level deltas for virtual-texture pages. */
export class VirtualTextureMipDelta {
  private constructor() {}

  private static validate(
    first: ArrayLike<number> | null | undefined,
    second: ArrayLike<number> | null | undefined
  ): void {
    if (first === null || first === undefined || second === null || second === undefined) {
      throw new InvalidArgumentError("Mip arrays must not be null.");
    }
    if (first.length !== second.length) {
      throw new InvalidArgumentError("Mip arrays must have equal lengths.");
    }
  }

  /** Computes the XOR delta between parent and child mip byte arrays. */
  public static delta(
    parentMip: ArrayLike<number> | null | undefined,
    childMip: ArrayLike<number> | null | undefined
  ): Uint8Array {
    VirtualTextureMipDelta.validate(parentMip, childMip);
    const first = parentMip as ArrayLike<number>;
    const second = childMip as ArrayLike<number>;
    const result = new Uint8Array(first.length);
    for (let index = 0; index < first.length; index++) {
      result[index] = (first[index] ^ second[index]) & 0xff;
    }
    return result;
  }

  /** Applies an XOR delta to a parent mip array, restoring the child array. */
  public static apply(
    parentMip: ArrayLike<number> | null | undefined,
    delta: ArrayLike<number> | null | undefined
  ): Uint8Array {
    return VirtualTextureMipDelta.delta(parentMip, delta);
  }
}

export default VirtualTextureMipDelta;
