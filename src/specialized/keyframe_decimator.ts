import { InvalidArgumentError } from "../errors.js";

type NumericRows = ArrayLike<ArrayLike<number> | null | undefined> | null | undefined;

/** Error-bounded keyframe decimation for scalar or vector animation samples. */
export class KeyframeDecimator {
  private constructor() {}

  /** Selects greedy farthest keyframes whose linear interpolation stays within maxError. */
  public static selectKeyframes(
    times: ArrayLike<number> | null | undefined,
    values: NumericRows,
    maxError: number
  ): number[] {
    KeyframeDecimator.validate(times, values, maxError);
    const timeValues = times as ArrayLike<number>;
    const sampleValues = values as ArrayLike<ArrayLike<number>>;
    if (timeValues.length === 0) return [];
    const kept: number[] = [0];
    let anchor = 0;
    while (anchor < timeValues.length - 1) {
      let farthest = anchor + 1;
      for (let candidate = anchor + 2; candidate < timeValues.length; candidate++) {
        if (KeyframeDecimator.withinError(timeValues, sampleValues, anchor, candidate, maxError)) {
          farthest = candidate;
        } else {
          break;
        }
      }
      kept.push(farthest);
      anchor = farthest;
    }
    return kept;
  }

  /** Linearly reconstructs all sample rows from the selected keyframes. */
  public static reconstruct(
    times: ArrayLike<number> | null | undefined,
    values: NumericRows,
    keyframes: ArrayLike<number> | null | undefined
  ): number[][] {
    if (times === null || times === undefined || values === null || values === undefined ||
        keyframes === null || keyframes === undefined) {
      throw new InvalidArgumentError("Times, values and keyframes must not be null.");
    }
    KeyframeDecimator.validate(times, values, 0.0);
    const timeValues = times as ArrayLike<number>;
    const sampleValues = values as ArrayLike<ArrayLike<number>>;
    const indices = keyframes as ArrayLike<number>;
    if (indices.length === 0) {
      if (timeValues.length !== 0) {
        throw new InvalidArgumentError("Keyframes must not be empty.");
      }
      return [];
    }
    for (let index = 0; index < indices.length; index++) {
      if (indices[index] < 0 || indices[index] >= timeValues.length ||
          (index > 0 && indices[index] <= indices[index - 1])) {
        throw new InvalidArgumentError("Keyframe indices must be increasing and valid.");
      }
    }
    const result: number[][] = [];
    let segment = 0;
    for (let sample = 0; sample < timeValues.length; sample++) {
      while (segment + 2 < indices.length && indices[segment + 1] < sample) {
        segment++;
      }
      const left = indices[segment];
      const right = indices[Math.min(segment + 1, indices.length - 1)];
      if (left === right || sample === left) {
        result.push(KeyframeDecimator.copyRow(sampleValues[left]));
      } else if (sample === right) {
        result.push(KeyframeDecimator.copyRow(sampleValues[right]));
      } else {
        const alpha =
          (timeValues[sample] - timeValues[left]) / (timeValues[right] - timeValues[left]);
        const row: number[] = [];
        for (let dimension = 0; dimension < sampleValues[left].length; dimension++) {
          row.push(
            sampleValues[left][dimension] +
            alpha * (sampleValues[right][dimension] - sampleValues[left][dimension])
          );
        }
        result.push(row);
      }
    }
    return result;
  }

  private static copyRow(row: ArrayLike<number>): number[] {
    const copy: number[] = [];
    for (let index = 0; index < row.length; index++) copy.push(row[index]);
    return copy;
  }

  private static withinError(
    times: ArrayLike<number>,
    values: ArrayLike<ArrayLike<number>>,
    left: number,
    right: number,
    maxError: number
  ): boolean {
    const duration = times[right] - times[left];
    for (let sample = left + 1; sample < right; sample++) {
      const alpha = (times[sample] - times[left]) / duration;
      let squared = 0.0;
      for (let dimension = 0; dimension < values[left].length; dimension++) {
        const interpolated =
          values[left][dimension] +
          alpha * (values[right][dimension] - values[left][dimension]);
        const error = values[sample][dimension] - interpolated;
        squared += error * error;
      }
      if (Math.sqrt(squared) > maxError) return false;
    }
    return true;
  }

  private static validate(times: ArrayLike<number> | null | undefined, values: NumericRows,
    maxError: number): void {
    if (times === null || times === undefined || values === null || values === undefined) {
      throw new InvalidArgumentError("Times and values must not be null.");
    }
    if (times.length !== values.length) {
      throw new InvalidArgumentError("Times and values must have equal lengths.");
    }
    if (!(maxError >= 0.0) || !isFinite(maxError)) {
      throw new InvalidArgumentError("Max error must be non-negative and finite.");
    }
    if (values.length === 0) return;
    if (values[0] === null || values[0] === undefined) {
      throw new InvalidArgumentError("Value rows must not be null.");
    }
    const dimensions = (values[0] as ArrayLike<number>).length;
    for (let index = 0; index < times.length; index++) {
      if (index > 0 && !(times[index] > times[index - 1])) {
        throw new InvalidArgumentError("Times must be strictly increasing.");
      }
      const row = values[index];
      if (row === null || row === undefined || row.length !== dimensions) {
        throw new InvalidArgumentError("Value rows must have equal dimensions.");
      }
    }
  }
}

export default KeyframeDecimator;
