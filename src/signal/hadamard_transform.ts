import { InvalidArgumentError } from "../errors.js";

/** Orthonormal Walsh-Hadamard transform for power-of-two length signals. */
export class HadamardTransform {
  private constructor() {}

  /** Computes the orthonormal Walsh-Hadamard transform. */
  public static forward(input: ArrayLike<number> | null | undefined): number[] {
    return HadamardTransform.transform(input);
  }

  /** Computes the inverse transform (identical to the forward transform). */
  public static inverse(input: ArrayLike<number> | null | undefined): number[] {
    return HadamardTransform.transform(input);
  }

  private static transform(input: ArrayLike<number> | null | undefined): number[] {
    if (input === null || input === undefined) {
      throw new InvalidArgumentError("Input must not be null.");
    }
    const length = input.length;
    if (length === 0) return [];
    if ((length & (length - 1)) !== 0) {
      throw new InvalidArgumentError("Hadamard length must be a power of two: " + length);
    }
    const result: number[] = [];
    for (let index = 0; index < length; index++) result.push(input[index]);
    for (let span = 1; span < length; span = span * 2) {
      for (let offset = 0; offset < length; offset += span * 2) {
        for (let index = 0; index < span; index++) {
          const first = result[offset + index];
          const second = result[offset + index + span];
          result[offset + index] = first + second;
          result[offset + index + span] = first - second;
        }
      }
    }
    const normalization = Math.sqrt(1.0 / length);
    for (let index = 0; index < length; index++) {
      result[index] *= normalization;
    }
    return result;
  }
}

export default HadamardTransform;
