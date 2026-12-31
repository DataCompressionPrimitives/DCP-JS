import { InvalidArgumentError } from "../errors.js";
import {
  doubleToRawWords,
  floatToRaw32,
  normalizeFloat
} from "../codec/int64.js";
import {
  GAMMA,
  LongBits,
  addLongBits,
  boundedInt,
  mix,
  shiftLeftLongBits,
  toLongBits,
  xorLongBits
} from "../util/mix64_util.js";

const ZERO_BITS: LongBits = { hi: 0, lo: 0 };

function doubleBits(value: number): LongBits {
  return value === 0.0 ? ZERO_BITS : doubleToRawWords(value);
}

function floatBits(value: number): LongBits {
  if (value === 0.0) return ZERO_BITS;
  const raw = floatToRaw32(value);
  const hi = (raw & 0x80000000) !== 0 ? 0xffffffff : 0;
  return { hi: hi, lo: raw >>> 0 };
}

function validateDimension(dimensions: number, nonzerosPerCoordinate: number): void {
  if (dimensions <= 0) {
    throw new InvalidArgumentError("Sketch dimensions must be positive: " + dimensions);
  }
  if (nonzerosPerCoordinate <= 0) {
    throw new InvalidArgumentError(
      "Nonzeros per coordinate must be positive: " + nonzerosPerCoordinate
    );
  }
}

function resolveSeed(seed: LongBits | number | undefined): LongBits {
  return seed === undefined ? GAMMA : toLongBits(seed);
}

function sketchDouble(
  vector: ArrayLike<number>,
  dimensions: number,
  nonzerosPerCoordinate: number,
  seed: LongBits | number | undefined
): number[] {
  validateDimension(dimensions, nonzerosPerCoordinate);
  const result: number[] = [];
  for (let index = 0; index < dimensions; index++) result.push(0.0);
  const scale = 1.0 / Math.sqrt(nonzerosPerCoordinate);
  const seedBits = resolveSeed(seed);
  for (let index = 0; index < vector.length; index++) {
    const value = vector[index];
    const bits = doubleBits(value);
    const indexShifted = shiftLeftLongBits(toLongBits(index), 32);
    let state = mix(xorLongBits(seedBits, mix(xorLongBits(indexShifted, bits))));
    for (let nonzero = 0; nonzero < nonzerosPerCoordinate; nonzero++) {
      state = mix(addLongBits(addLongBits(state, GAMMA), toLongBits(nonzero)));
      const bucket = boundedInt(state, dimensions);
      const sign = ((state.hi >>> 31) & 1) === 0 ? 1.0 : -1.0;
      result[bucket] += value * sign * scale;
    }
  }
  return result;
}

function sketchFloat(
  vector: ArrayLike<number>,
  dimensions: number,
  nonzerosPerCoordinate: number,
  seed: LongBits | number | undefined
): number[] {
  validateDimension(dimensions, nonzerosPerCoordinate);
  const result: number[] = [];
  for (let index = 0; index < dimensions; index++) result.push(0.0);
  const scale = normalizeFloat(1.0 / Math.sqrt(nonzerosPerCoordinate));
  const seedBits = resolveSeed(seed);
  for (let index = 0; index < vector.length; index++) {
    const value = normalizeFloat(vector[index]);
    const bits = floatBits(value);
    const indexShifted = shiftLeftLongBits(toLongBits(index), 32);
    let state = mix(xorLongBits(seedBits, mix(xorLongBits(indexShifted, bits))));
    for (let nonzero = 0; nonzero < nonzerosPerCoordinate; nonzero++) {
      state = mix(addLongBits(addLongBits(state, GAMMA), toLongBits(nonzero)));
      const bucket = boundedInt(state, dimensions);
      const sign = ((state.hi >>> 31) & 1) === 0 ? 1.0 : -1.0;
      const signed = normalizeFloat(value * sign);
      const term = normalizeFloat(signed * scale);
      result[bucket] = normalizeFloat(result[bucket] + term);
    }
  }
  return result;
}

/**
 * Seeded sparse-sign Johnson-Lindenstrauss sketching for dimensionality reduction.
 *
 * Plain arrays use double-precision hashing, matching the Java double[] overload. A Float32Array
 * selects the float[] overload; sketchFloats and sketchDoubles allow the precision to be chosen
 * explicitly.
 */
export class JohnsonLindenstraussSketch {
  private constructor() {}

  /** Sketches a double-precision vector with the default two nonzeros and GAMMA seed. */
  public static sketch(vector: ArrayLike<number>, dimensions: number): number[];
  /** Sketches with the default GAMMA seed. */
  public static sketch(
    vector: ArrayLike<number>,
    dimensions: number,
    nonzerosPerCoordinate: number
  ): number[];
  /** Sketches with an explicit nonzero count and seed. */
  public static sketch(
    vector: ArrayLike<number>,
    dimensions: number,
    nonzerosPerCoordinate: number,
    seed: LongBits | number
  ): number[];
  public static sketch(
    vector: ArrayLike<number> | null | undefined,
    dimensions: number,
    nonzerosPerCoordinate?: number,
    seed?: LongBits | number
  ): number[] {
    if (vector === null || vector === undefined) {
      throw new InvalidArgumentError("Vector must not be null.");
    }
    const nonzeros = nonzerosPerCoordinate === undefined ? 2 : nonzerosPerCoordinate;
    if (vector instanceof Float32Array) {
      return sketchFloat(vector, dimensions, nonzeros, seed);
    }
    return sketchDouble(vector, dimensions, nonzeros, seed);
  }

  /** Always applies single-precision float[] sketching semantics. */
  public static sketchFloats(
    vector: ArrayLike<number> | null | undefined,
    dimensions: number,
    nonzerosPerCoordinate?: number,
    seed?: LongBits | number
  ): number[] {
    if (vector === null || vector === undefined) {
      throw new InvalidArgumentError("Vector must not be null.");
    }
    const nonzeros = nonzerosPerCoordinate === undefined ? 2 : nonzerosPerCoordinate;
    return sketchFloat(vector, dimensions, nonzeros, seed);
  }

  /** Always applies double-precision double[] sketching semantics. */
  public static sketchDoubles(
    vector: ArrayLike<number> | null | undefined,
    dimensions: number,
    nonzerosPerCoordinate?: number,
    seed?: LongBits | number
  ): number[] {
    if (vector === null || vector === undefined) {
      throw new InvalidArgumentError("Vector must not be null.");
    }
    const nonzeros = nonzerosPerCoordinate === undefined ? 2 : nonzerosPerCoordinate;
    return sketchDouble(vector, dimensions, nonzeros, seed);
  }
}

export default JohnsonLindenstraussSketch;
