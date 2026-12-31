import { InvalidArgumentError } from "../errors.js";
import { copyFloats, copyNumbers } from "./lossy_support.js";

/** Immutable sparse update plus dense residual. */
export class TopKSparseDeltaResult {
  private readonly lengthValue: number;
  private readonly indicesValue: number[];
  private readonly valuesValue: number[];
  private readonly residualValue: number[];

  /** Creates an immutable top-k sparse delta result. */
  constructor(
    length: number,
    indices: ArrayLike<number>,
    values: ArrayLike<number>,
    residual: ArrayLike<number>
  ) {
    this.lengthValue = length;
    this.indicesValue = copyNumbers(indices);
    this.valuesValue = copyNumbers(values);
    this.residualValue = copyNumbers(residual);
  }

  /** Returns the dense length. */
  public length(): number {
    return this.lengthValue;
  }

  /** Returns a defensive copy of selected indices. */
  public indices(): number[] {
    return copyNumbers(this.indicesValue);
  }

  /** Returns a defensive copy of selected values. */
  public values(): number[] {
    return copyNumbers(this.valuesValue);
  }

  /** Returns a defensive copy of the dense error feedback residual. */
  public residual(): number[] {
    return copyNumbers(this.residualValue);
  }
}

export { TopKSparseDeltaResult as Result };

/** Top-k sparse delta encoding with error feedback residual. */
export class TopKSparseDeltaCodec {
  /** Result type alias mirroring the Java nested class. */
  public static readonly Result = TopKSparseDeltaResult;

  private constructor() {}

  /** Selects the k largest-magnitude entries and returns sparse values plus dense residual. */
  public static encode(
    gradient: ArrayLike<number> | null | undefined,
    topK: number
  ): TopKSparseDeltaResult {
    if (gradient === null || gradient === undefined) {
      throw new InvalidArgumentError("Gradient must not be null.");
    }
    if (topK < 0 || topK > gradient.length) {
      throw new InvalidArgumentError(
        "Top-k out of range. k: " + topK + " Size: " + gradient.length
      );
    }
    const source = copyFloats(gradient);
    const residual = copyNumbers(source);
    const indices: number[] = [];
    const values: number[] = [];
    for (let slot = 0; slot < topK; slot++) {
      indices.push(0);
      values.push(0.0);
    }
    const selected: boolean[] = [];
    for (let index = 0; index < source.length; index++) selected.push(false);
    for (let slot = 0; slot < topK; slot++) {
      let best = -1;
      let bestAbs = 0.0;
      for (let index = 0; index < source.length; index++) {
        if (selected[index]) continue;
        const magnitude = Math.abs(source[index]);
        if (best < 0 || magnitude > bestAbs) {
          bestAbs = magnitude;
          best = index;
        }
      }
      if (best < 0) {
        throw new InvalidArgumentError("Top-k selection could not find an entry.");
      }
      selected[best] = true;
      indices[slot] = best;
      values[slot] = source[best];
      residual[best] = 0.0;
    }
    return new TopKSparseDeltaResult(source.length, indices, values, residual);
  }

  /** Reconstructs the dense sparse update vector. */
  public static decode(
    result: TopKSparseDeltaResult | null | undefined
  ): number[] {
    if (result === null || result === undefined) {
      throw new InvalidArgumentError("Result must not be null.");
    }
    const length = result.length();
    const indices = result.indices();
    const values = result.values();
    const dense: number[] = [];
    for (let index = 0; index < length; index++) dense.push(0.0);
    for (let slot = 0; slot < indices.length; slot++) {
      dense[indices[slot]] = values[slot];
    }
    return dense;
  }
}

export default TopKSparseDeltaCodec;
