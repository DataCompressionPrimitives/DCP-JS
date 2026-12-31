import { InvalidArgumentError } from "../errors.js";

/** Finds the dominant background byte and optional foreground positions in a frame. */
export class BackgroundValueFinder {
  private constructor() {}

  /** Returns the most frequent byte value, breaking ties toward the smaller value. */
  public static findBackgroundValue(data: ArrayLike<number> | null | undefined): number {
    if (data === null || data === undefined || data.length === 0) {
      throw new InvalidArgumentError("Data must not be empty.");
    }
    const counts: number[] = [];
    for (let symbol = 0; symbol < 256; symbol++) counts.push(0);
    for (let index = 0; index < data.length; index++) {
      counts[data[index] & 0xff]++;
    }
    let bestValue = 0;
    for (let symbol = 1; symbol < 256; symbol++) {
      if (counts[symbol] > counts[bestValue]) {
        bestValue = symbol;
      }
    }
    return bestValue;
  }

  /** Counts bytes equal to the supplied background byte. */
  public static countBackground(
    data: ArrayLike<number> | null | undefined,
    background: number
  ): number {
    if (data === null || data === undefined) {
      throw new InvalidArgumentError("Data must not be null.");
    }
    let count = 0;
    const target = background & 0xff;
    for (let index = 0; index < data.length; index++) {
      if ((data[index] & 0xff) === target) count++;
    }
    return count;
  }

  /** Returns the positions whose byte differs from the supplied background byte. */
  public static findForegroundIndices(
    data: ArrayLike<number> | null | undefined,
    background: number
  ): number[] {
    if (data === null || data === undefined) {
      throw new InvalidArgumentError("Data must not be null.");
    }
    const target = background & 0xff;
    const indices: number[] = [];
    for (let index = 0; index < data.length; index++) {
      if ((data[index] & 0xff) !== target) {
        indices.push(index);
      }
    }
    return indices;
  }
}

export default BackgroundValueFinder;
