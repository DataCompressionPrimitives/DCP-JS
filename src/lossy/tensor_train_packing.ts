import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { IndexOutOfBoundsError, InvalidArgumentError } from "../errors.js";
import {
  readDouble,
  writeDouble
} from "../bit/bit_stream_codec_support.js";
import {
  copyNumbers,
  isFiniteNumber,
  readInt32,
  requireInput,
  requireOutput,
  requireValue,
  writeInt32
} from "./lossy_support.js";

/** Immutable rank-3 MPS core in row-major order [left, physical, right]. */
export class TensorTrainPackingCore {
  public readonly leftRankValue: number;
  public readonly physicalSizeValue: number;
  public readonly rightRankValue: number;
  public readonly valuesValue: number[];

  /** Creates a validated immutable tensor-train core. */
  constructor(
    leftRank: number,
    physicalSize: number,
    rightRank: number,
    values: ArrayLike<number> | null | undefined
  ) {
    if (leftRank <= 0 || physicalSize <= 0 || rightRank <= 0) {
      throw new InvalidArgumentError("Core dimensions must be positive.");
    }
    if (
      values === null ||
      values === undefined ||
      values.length !== leftRank * physicalSize * rightRank
    ) {
      throw new InvalidArgumentError("Core value count does not match dimensions.");
    }
    this.leftRankValue = leftRank;
    this.physicalSizeValue = physicalSize;
    this.rightRankValue = rightRank;
    this.valuesValue = copyNumbers(values);
  }

  /** Returns the left rank. */
  public leftRank(): number {
    return this.leftRankValue;
  }

  /** Returns the physical dimension size. */
  public physicalSize(): number {
    return this.physicalSizeValue;
  }

  /** Returns the right rank. */
  public rightRank(): number {
    return this.rightRankValue;
  }

  /** Returns a defensive copy of all core values. */
  public values(): number[] {
    return copyNumbers(this.valuesValue);
  }

  /** Returns one core element with bounds validation. */
  public value(left: number, physical: number, right: number): number {
    if (
      left < 0 ||
      left >= this.leftRankValue ||
      physical < 0 ||
      physical >= this.physicalSizeValue ||
      right < 0 ||
      right >= this.rightRankValue
    ) {
      throw new IndexOutOfBoundsError("Core index out of bounds.");
    }
    return this.rawValue(left, physical, right);
  }

  /** Returns one core element without repeated bounds checks. */
  public rawValue(left: number, physical: number, right: number): number {
    return this.valuesValue[
      (left * this.physicalSizeValue + physical) * this.rightRankValue + right
    ];
  }
}

export { TensorTrainPackingCore as Core };

/** Matrix-product-state (tensor-train) core packing and contraction. */
export class TensorTrainPacking {
  /** Core type alias mirroring the Java nested class. */
  public static readonly Core = TensorTrainPackingCore;

  private constructor() {}

  /** Serializes tensor-train cores with 32-bit counts and double values. */
  public static pack(
    output: BitOutputStream | null | undefined,
    cores: ArrayLike<TensorTrainPackingCore> | null | undefined
  ): void {
    const out = requireOutput(output);
    const source = requireValue(cores, "Cores must not be null.");
    writeInt32(out, source.length);
    for (let index = 0; index < source.length; index++) {
      const core = source[index];
      if (core === null || core === undefined) {
        throw new InvalidArgumentError("Core must not be null.");
      }
      writeInt32(out, core.leftRankValue);
      writeInt32(out, core.physicalSizeValue);
      writeInt32(out, core.rightRankValue);
      for (let valueIndex = 0; valueIndex < core.valuesValue.length; valueIndex++) {
        writeDouble(out, core.valuesValue[valueIndex]);
      }
    }
  }

  /** Restores tensor-train cores from a bit stream. */
  public static unpack(
    input: BitInputStream | null | undefined
  ): TensorTrainPackingCore[] {
    const source = requireInput(input);
    const coreCount = readInt32(source);
    if (coreCount < 0) {
      throw new InvalidArgumentError("Negative tensor-train core count.");
    }
    const cores: TensorTrainPackingCore[] = [];
    for (let coreIndex = 0; coreIndex < coreCount; coreIndex++) {
      const leftRank = readInt32(source);
      const physicalSize = readInt32(source);
      const rightRank = readInt32(source);
      if (leftRank <= 0 || physicalSize <= 0 || rightRank <= 0) {
        throw new InvalidArgumentError("Invalid tensor-train core dimensions.");
      }
      const valueCount = leftRank * physicalSize * rightRank;
      if (!isFiniteNumber(valueCount) || valueCount > 2147483647) {
        throw new InvalidArgumentError("Tensor-train core is too large.");
      }
      const values: number[] = [];
      for (let index = 0; index < valueCount; index++) {
        values.push(readDouble(source));
      }
      cores.push(new TensorTrainPackingCore(leftRank, physicalSize, rightRank, values));
    }
    return cores;
  }

  /** Contracts a chain of cores into its dense vector. */
  public static contract(
    cores: ArrayLike<TensorTrainPackingCore> | null | undefined
  ): number[] {
    const source = requireValue(cores, "Cores must not be null.");
    if (source.length === 0) return [];
    TensorTrainPacking.validateCores(source);
    return TensorTrainPacking.contractGeneral(source);
  }

  /**
   * Evaluates one tensor element at fixed physical coordinates. Coordinates may be passed as
   * varargs (contractAt(cores, x, y, z)) or as one numeric array (contractAt(cores, [x, y, z])).
   */
  public static contractAt(
    cores: ArrayLike<TensorTrainPackingCore> | null | undefined,
    ...coordinateArgs: Array<number | ArrayLike<number> | null | undefined>
  ): number {
    if (cores === null || cores === undefined) {
      throw new InvalidArgumentError("Cores must not be null.");
    }
    let coordinates: ArrayLike<number>;
    if (coordinateArgs.length === 1) {
      const only = coordinateArgs[0];
      if (only === null || only === undefined) {
        throw new InvalidArgumentError("Coordinates must not be null.");
      }
      if (typeof only === "object") {
        coordinates = only as ArrayLike<number>;
      } else {
        coordinates = [only as number];
      }
    } else {
      const parsed: number[] = [];
      for (let index = 0; index < coordinateArgs.length; index++) {
        const coordinate = coordinateArgs[index];
        if (typeof coordinate !== "number") {
          throw new InvalidArgumentError("Coordinates must be integers.");
        }
        parsed.push(coordinate);
      }
      coordinates = parsed;
    }
    if (cores.length === 0 || coordinates.length !== cores.length) {
      throw new InvalidArgumentError("One coordinate per core is required.");
    }
    TensorTrainPacking.validateCores(cores);
    let state: number[] = [1.0];
    let currentRank = 1;
    for (let coreIndex = 0; coreIndex < cores.length; coreIndex++) {
      const core = cores[coreIndex];
      const physical = coordinates[coreIndex];
      if (
        typeof physical !== "number" ||
        !isFiniteNumber(physical) ||
        Math.floor(physical) !== physical ||
        physical < 0 ||
        physical >= core.physicalSizeValue
      ) {
        throw new IndexOutOfBoundsError(
          "Tensor-train coordinate out of range at core " + coreIndex + ": " + physical
        );
      }
      const next: number[] = [];
      for (let right = 0; right < core.rightRankValue; right++) next.push(0.0);
      for (let left = 0; left < currentRank; left++) {
        const stateValue = state[left];
        if (stateValue === 0.0) continue;
        for (let right = 0; right < core.rightRankValue; right++) {
          next[right] += stateValue * core.rawValue(left, physical, right);
        }
      }
      state = next;
      currentRank = core.rightRankValue;
    }
    return state[0];
  }

  private static validateCores(cores: ArrayLike<TensorTrainPackingCore>): void {
    for (let index = 0; index < cores.length; index++) {
      const core = cores[index];
      if (core === null || core === undefined) {
        throw new InvalidArgumentError("Core must not be null.");
      }
      if (index === 0 && core.leftRankValue !== 1) {
        throw new InvalidArgumentError("First MPS core left rank must be 1.");
      }
      if (index > 0 && core.leftRankValue !== cores[index - 1].rightRankValue) {
        throw new InvalidArgumentError("Adjacent MPS core ranks do not match.");
      }
    }
    if (cores[cores.length - 1].rightRankValue !== 1) {
      throw new InvalidArgumentError("Last MPS core right rank must be 1.");
    }
  }

  private static contractGeneral(cores: ArrayLike<TensorTrainPackingCore>): number[] {
    let maximumStateSize = 1;
    let accumulatedDimensions = 1;
    for (let index = 0; index < cores.length; index++) {
      const core = cores[index];
      const nextDimensions = accumulatedDimensions * core.physicalSizeValue;
      const nextStateSize = nextDimensions * core.rightRankValue;
      if (nextDimensions > 2147483647 || nextStateSize > 2147483647) {
        throw new InvalidArgumentError("Tensor-train contraction state is too large.");
      }
      accumulatedDimensions = nextDimensions;
      maximumStateSize = Math.max(maximumStateSize, nextStateSize);
    }
    let state: number[] = [];
    for (let index = 0; index < maximumStateSize; index++) state.push(0.0);
    let next: number[] = [];
    for (let index = 0; index < maximumStateSize; index++) next.push(0.0);
    state[0] = 1.0;
    accumulatedDimensions = 1;
    let currentRank = 1;
    let currentStateSize = 1;
    for (let coreIndex = 0; coreIndex < cores.length; coreIndex++) {
      const core = cores[coreIndex];
      const physical = core.physicalSizeValue;
      const nextStateSize =
        accumulatedDimensions * physical * core.rightRankValue;
      for (let index = 0; index < nextStateSize; index++) next[index] = 0.0;
      for (let prefix = 0; prefix < accumulatedDimensions; prefix++) {
        for (let physicalValue = 0; physicalValue < physical; physicalValue++) {
          for (let left = 0; left < currentRank; left++) {
            const stateValue = state[prefix * currentRank + left];
            if (stateValue === 0.0) continue;
            const base =
              (prefix * physical + physicalValue) * core.rightRankValue;
            for (let right = 0; right < core.rightRankValue; right++) {
              next[base + right] +=
                stateValue * core.rawValue(left, physicalValue, right);
            }
          }
        }
      }
      accumulatedDimensions *= physical;
      currentRank = core.rightRankValue;
      currentStateSize = nextStateSize;
      const swap = state;
      state = next;
      next = swap;
    }
    return copyNumbers(state).slice(0, currentStateSize);
  }
}

export default TensorTrainPacking;
