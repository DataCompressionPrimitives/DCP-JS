import { InvalidArgumentError } from "../errors.js";

/** Bins shape sizes or scalar measurements into fixed-width histogram bins. */
export class ShapeBinner {
  private constructor() {}

  /** Counts values into the requested number of uniform bins over [minimum, maximum]. */
  public static bin(
    values: ArrayLike<number> | null | undefined,
    minimum: number,
    maximum: number,
    binCount: number
  ): number[] {
    if (values === null || values === undefined) {
      throw new InvalidArgumentError("Values must not be null.");
    }
    if (binCount < 1) {
      throw new InvalidArgumentError("Bin count must be >= 1: " + binCount);
    }
    if (maximum < minimum) {
      throw new InvalidArgumentError("Maximum must be >= minimum.");
    }
    const range = maximum - minimum + 1;
    const histogram: number[] = [];
    for (let index = 0; index < binCount; index++) histogram.push(0);
    for (let index = 0; index < values.length; index++) {
      const clamped = Math.max(minimum, Math.min(maximum, values[index]));
      let binIndex = Math.floor(((clamped - minimum) * binCount) / range);
      if (binIndex >= binCount) binIndex = binCount - 1;
      histogram[binIndex]++;
    }
    return histogram;
  }
}

export default ShapeBinner;
