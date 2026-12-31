import { InvalidArgumentError } from "dcp-js";

/** Shared reconstruction quality metrics used by runnable coding examples. */
export class ExampleMetrics {
  private constructor() {}

  /** Returns the peak signal-to-noise ratio of two 8-bit image arrays. */
  public static psnr(
    original: ArrayLike<number> | null | undefined,
    reconstructed: ArrayLike<number> | null | undefined
  ): number {
    if (original === null || original === undefined || reconstructed === null || reconstructed === undefined) {
      throw new InvalidArgumentError("Image arrays must not be null.");
    }
    if (original.length !== reconstructed.length) {
      throw new InvalidArgumentError("Image sizes must match.");
    }
    let error = 0.0;
    for (let index = 0; index < original.length; index++) {
      const difference = original[index] - reconstructed[index];
      error += difference * difference;
    }
    const meanSquaredError = error / original.length;
    return meanSquaredError === 0.0
      ? Infinity
      : 10.0 * Math.log10((255.0 * 255.0) / meanSquaredError);
  }

  /** Returns the signal-to-noise ratio in decibels of two audio arrays. */
  public static snr(
    original: ArrayLike<number> | null | undefined,
    reconstructed: ArrayLike<number> | null | undefined
  ): number {
    if (original === null || original === undefined || reconstructed === null || reconstructed === undefined) {
      throw new InvalidArgumentError("Audio arrays must not be null.");
    }
    if (original.length !== reconstructed.length) {
      throw new InvalidArgumentError("Audio sizes must match.");
    }
    let signal = 0.0;
    let noise = 0.0;
    for (let index = 0; index < original.length; index++) {
      const originalValue = original[index];
      const difference = originalValue - reconstructed[index];
      signal += originalValue * originalValue;
      noise += difference * difference;
    }
    return noise === 0.0 ? Infinity : 10.0 * Math.log10(signal / noise);
  }

  /** Returns the L2 relative error between two vectors. */
  public static relativeError(
    expected: ArrayLike<number> | null | undefined,
    actual: ArrayLike<number> | null | undefined
  ): number {
    if (expected === null || expected === undefined || actual === null || actual === undefined) {
      throw new InvalidArgumentError("Vector arrays must not be null.");
    }
    if (expected.length !== actual.length) {
      throw new InvalidArgumentError("Vector sizes must match.");
    }
    let errorSquared = 0.0;
    let signalSquared = 0.0;
    for (let axis = 0; axis < expected.length; axis++) {
      const expectedValue = expected[axis];
      const difference = expectedValue - actual[axis];
      errorSquared += difference * difference;
      signalSquared += expectedValue * expectedValue;
    }
    return signalSquared === 0.0 ? 0.0 : Math.sqrt(errorSquared / signalSquared);
  }
}

export function psnr(
  original: ArrayLike<number> | null | undefined,
  reconstructed: ArrayLike<number> | null | undefined
): number {
  return ExampleMetrics.psnr(original, reconstructed);
}

export function snr(
  original: ArrayLike<number> | null | undefined,
  reconstructed: ArrayLike<number> | null | undefined
): number {
  return ExampleMetrics.snr(original, reconstructed);
}

export function relativeError(
  expected: ArrayLike<number> | null | undefined,
  actual: ArrayLike<number> | null | undefined
): number {
  return ExampleMetrics.relativeError(expected, actual);
}

export default ExampleMetrics;
