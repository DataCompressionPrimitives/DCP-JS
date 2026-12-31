import { InvalidArgumentError } from "../errors.js";
import { normalizeFloat } from "../codec/int64.js";
import { ScalarQuantizer } from "./scalar_quantizer.js";
import {
  copyNumbers,
  isFiniteNumber,
  requireValue
} from "./lossy_support.js";

function dctForward(input: ArrayLike<number>): number[] {
  const size = input.length;
  const output: number[] = [];
  if (size === 0) return output;
  const zeroScale = Math.sqrt(1.0 / size);
  const scale = Math.sqrt(2.0 / size);
  for (let k = 0; k < size; k++) {
    let sum = 0.0;
    for (let n = 0; n < size; n++) {
      sum += input[n] * Math.cos((Math.PI * (n + 0.5) * k) / size);
    }
    output.push(sum * (k === 0 ? zeroScale : scale));
  }
  return output;
}

function dctInverse(coefficients: ArrayLike<number>): number[] {
  const size = coefficients.length;
  const output: number[] = [];
  if (size === 0) return output;
  const zeroScale = Math.sqrt(1.0 / size);
  const scale = Math.sqrt(2.0 / size);
  for (let n = 0; n < size; n++) {
    let sum = coefficients[0] * zeroScale;
    for (let k = 1; k < size; k++) {
      sum += coefficients[k] * scale * Math.cos((Math.PI * (n + 0.5) * k) / size);
    }
    output.push(sum);
  }
  return output;
}

/** Immutable orthogonal block configuration. */
export class OrthogonalBlockFloatHint {
  private readonly blockSizeValue: number;
  private readonly maxAbsoluteErrorValue: number;

  /** Creates a block hint after validating the block size and error bound. */
  constructor(blockSize: number, maxAbsoluteError: number) {
    if (blockSize <= 0) {
      throw new InvalidArgumentError("Block size must be positive: " + blockSize);
    }
    if (!(maxAbsoluteError > 0.0) || !isFiniteNumber(maxAbsoluteError)) {
      throw new InvalidArgumentError(
        "Max absolute error must be positive and finite."
      );
    }
    this.blockSizeValue = blockSize;
    this.maxAbsoluteErrorValue = maxAbsoluteError;
  }

  /** Returns the block size. */
  public blockSize(): number {
    return this.blockSizeValue;
  }

  /** Returns the maximum absolute error bound. */
  public maxAbsoluteError(): number {
    return this.maxAbsoluteErrorValue;
  }

  /** Returns the coefficient quantization step size. */
  public stepSize(): number {
    return 2.0 * this.maxAbsoluteErrorValue / Math.sqrt(this.blockSizeValue);
  }
}

export { OrthogonalBlockFloatHint as Hint };

/** Immutable quantized DCT coefficient result. */
export class OrthogonalBlockFloatResult {
  public readonly valueCountValue: number;
  public readonly blockSizeValue: number;
  public readonly maxAbsoluteErrorValue: number;
  public readonly stepSizeValue: number;
  public readonly coefficientsValue: number[];

  /** Creates an immutable result with defensive coefficient copy. */
  constructor(
    valueCount: number,
    blockSize: number,
    maxAbsoluteError: number,
    stepSize: number,
    coefficients: ArrayLike<number>
  ) {
    this.valueCountValue = valueCount;
    this.blockSizeValue = blockSize;
    this.maxAbsoluteErrorValue = maxAbsoluteError;
    this.stepSizeValue = stepSize;
    this.coefficientsValue = copyNumbers(coefficients);
  }

  /** Returns the number of original values. */
  public valueCount(): number {
    return this.valueCountValue;
  }

  /** Returns the block size. */
  public blockSize(): number {
    return this.blockSizeValue;
  }

  /** Returns the maximum absolute error bound. */
  public maxAbsoluteError(): number {
    return this.maxAbsoluteErrorValue;
  }

  /** Returns the coefficient step size. */
  public stepSize(): number {
    return this.stepSizeValue;
  }

  /** Returns a defensive copy of quantized coefficients. */
  public coefficients(): number[] {
    return copyNumbers(this.coefficientsValue);
  }

  /** Returns the number of full and partial blocks. */
  public blockCount(): number {
    return Math.floor(this.coefficientsValue.length / this.blockSizeValue);
  }
}

export { OrthogonalBlockFloatResult as Result };

/** Error-bounded orthogonal block float compression using an orthonormal DCT and quantization. */
export class OrthogonalBlockFloatCodec {
  /** Hint type alias mirroring the Java nested class. */
  public static readonly Hint = OrthogonalBlockFloatHint;

  /** Result type alias mirroring the Java nested class. */
  public static readonly Result = OrthogonalBlockFloatResult;

  private constructor() {}

  /** Transforms blocks with an orthonormal DCT and quantizes coefficients. */
  public static compress(
    values: ArrayLike<number> | null | undefined,
    hint: OrthogonalBlockFloatHint | null | undefined
  ): OrthogonalBlockFloatResult {
    const source = requireValue(values, "Values must not be null.");
    if (hint === null || hint === undefined) {
      throw new InvalidArgumentError("Hint must not be null.");
    }
    const blockSize = hint.blockSize();
    const blockCount = source.length === 0
      ? 0
      : Math.floor((source.length + blockSize - 1) / blockSize);
    const inputBlock: number[] = [];
    for (let index = 0; index < blockSize; index++) inputBlock.push(0.0);
    const coefficients: number[] = [];
    for (let index = 0; index < blockCount * blockSize; index++) coefficients.push(0);
    const step = hint.stepSize();
    for (let block = 0; block < blockCount; block++) {
      for (let index = 0; index < blockSize; index++) {
        const sourceIndex = block * blockSize + index;
        inputBlock[index] = sourceIndex < source.length
          ? normalizeFloat(source[sourceIndex])
          : 0.0;
      }
      const transformed = dctForward(inputBlock);
      for (let index = 0; index < blockSize; index++) {
        coefficients[block * blockSize + index] = ScalarQuantizer.quantize(
          transformed[index],
          step
        );
      }
    }
    return new OrthogonalBlockFloatResult(
      source.length,
      blockSize,
      hint.maxAbsoluteError(),
      step,
      coefficients
    );
  }

  /** Dequantizes coefficients and inverts the DCT to restore values. */
  public static decompress(
    result: OrthogonalBlockFloatResult | null | undefined
  ): number[] {
    if (result === null || result === undefined) {
      throw new InvalidArgumentError("Result must not be null.");
    }
    const restored: number[] = [];
    for (let index = 0; index < result.valueCountValue; index++) restored.push(0.0);
    const blockSize = result.blockSizeValue;
    const coefficients: number[] = [];
    for (let index = 0; index < blockSize; index++) coefficients.push(0.0);
    const blockCount = result.blockCount();
    for (let block = 0; block < blockCount; block++) {
      for (let index = 0; index < blockSize; index++) {
        coefficients[index] = ScalarQuantizer.dequantize(
          result.coefficientsValue[block * blockSize + index],
          result.stepSizeValue
        );
      }
      const spatial = dctInverse(coefficients);
      for (let index = 0; index < blockSize; index++) {
        const destination = block * blockSize + index;
        if (destination < restored.length) {
          restored[destination] = normalizeFloat(spatial[index]);
        }
      }
    }
    return restored;
  }
}

export default OrthogonalBlockFloatCodec;
