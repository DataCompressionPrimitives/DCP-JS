import { InvalidArgumentError } from "../errors.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import {
  readFixedWidth,
  readFixedWidthValues,
  readUnsigned,
  writeFixedWidth,
  writeFixedWidthValues,
  writeUnsigned
} from "../bit/bit_stream_codec_support.js";
import {
  longBitsToNumber,
  longFromSafeInteger,
  readLongBits,
  writeLongBits
} from "./int64.js";
import { bitLengthOfNonNegative } from "./codec_support.js";

const MAXIMUM_LONG_RESIDUAL_BITS = 63;

function isSafeIntegerValue(value: number): boolean {
  return typeof value === "number" && isFinite(value) &&
    Math.floor(value) === value && Math.abs(value) <= 9007199254740991;
}

/** Frame-of-Reference encoding with minimum-width bit packing, optionally in independent blocks. */
export class FrameOfReference {
  private constructor() {}

  /** Writes signed 32-bit integers with per-block reference and minimum-width residuals. */
  public static writeInts(
    output: BitOutputStream | null | undefined,
    values: ArrayLike<number> | null | undefined,
    blockSize: number
  ): void {
    if (output === null || output === undefined || values === null || values === undefined) {
      throw new InvalidArgumentError("Output and values must not be null.");
    }
    FrameOfReference.validateBlockSize(blockSize);
    writeUnsigned(output, values.length, 32);
    writeUnsigned(output, Math.max(0, blockSize), 32);
    if (values.length === 0) return;
    const actualBlockSize = blockSize <= 0 ? values.length : blockSize;
    const residuals: number[] = [];
    const residualCapacity = Math.min(actualBlockSize, values.length);
    for (let index = 0; index < residualCapacity; index++) residuals.push(0);
    for (let start = 0; start < values.length; start += actualBlockSize) {
      const length = Math.min(actualBlockSize, values.length - start);
      let reference = values[start] | 0;
      let maximum = reference;
      for (let index = 1; index < length; index++) {
        const value = values[start + index] | 0;
        if (value < reference) reference = value;
        if (value > maximum) maximum = value;
      }
      const maximumResidual = maximum - reference;
      const width = maximumResidual === 0 ? 0 : bitLengthOfNonNegative(maximumResidual);
      writeFixedWidth(output, reference >>> 0, 32);
      writeUnsigned(output, width, 8);
      for (let index = 0; index < length; index++) {
        residuals[index] = (values[start + index] | 0) - reference;
      }
      writeFixedWidthValues(output, residuals, 0, length, width);
    }
  }

  /** Reads signed 32-bit integers written by writeInts. */
  public static readInts(input: BitInputStream | null | undefined): number[] {
    if (input === null || input === undefined) {
      throw new InvalidArgumentError("Input must not be null.");
    }
    const count = readUnsigned(input, 32) | 0;
    const blockSize = readUnsigned(input, 32) | 0;
    if (count < 0 || blockSize < 0) {
      throw new InvalidArgumentError("Invalid frame-of-reference header.");
    }
    const values: number[] = [];
    if (count === 0) return values;
    const actualBlockSize = blockSize === 0 ? count : blockSize;
    for (let start = 0; start < count; start += actualBlockSize) {
      const length = Math.min(actualBlockSize, count - start);
      const reference = readFixedWidth(input, 32) | 0;
      const width = readUnsigned(input, 8);
      if (width > 32) {
        throw new InvalidArgumentError("Invalid FOR bit width: " + width);
      }
      const residuals = readFixedWidthValues(input, length, width);
      for (let index = 0; index < length; index++) {
        values.push((reference + residuals[index]) | 0);
      }
    }
    return values;
  }

  /** Writes signed 64-bit integers with per-block reference and minimum-width residuals. */
  public static writeLongs(
    output: BitOutputStream | null | undefined,
    values: ArrayLike<number> | null | undefined,
    blockSize: number
  ): void {
    if (output === null || output === undefined || values === null || values === undefined) {
      throw new InvalidArgumentError("Output and values must not be null.");
    }
    for (let index = 0; index < values.length; index++) {
      if (!isSafeIntegerValue(values[index])) {
        throw new InvalidArgumentError("Values must be safe integers. Value: " + values[index]);
      }
    }
    FrameOfReference.validateBlockSize(blockSize);
    writeUnsigned(output, values.length, 32);
    writeUnsigned(output, Math.max(0, blockSize), 32);
    if (values.length === 0) return;
    const actualBlockSize = blockSize <= 0 ? values.length : blockSize;
    const residuals: number[] = [];
    const residualCapacity = Math.min(actualBlockSize, values.length);
    for (let index = 0; index < residualCapacity; index++) residuals.push(0);
    for (let start = 0; start < values.length; start += actualBlockSize) {
      const length = Math.min(actualBlockSize, values.length - start);
      let reference = values[start];
      let maximum = reference;
      for (let index = 1; index < length; index++) {
        const value = values[start + index];
        if (value < reference) reference = value;
        if (value > maximum) maximum = value;
      }
      const maximumResidual = maximum - reference;
      if (!isSafeIntegerValue(maximumResidual)) {
        throw new InvalidArgumentError(
          "FOR residual exceeds " + MAXIMUM_LONG_RESIDUAL_BITS + " bits.");
      }
      const width = maximumResidual === 0 ? 0 : bitLengthOfNonNegative(maximumResidual);
      if (width > MAXIMUM_LONG_RESIDUAL_BITS) {
        throw new InvalidArgumentError(
          "FOR residual exceeds " + MAXIMUM_LONG_RESIDUAL_BITS + " bits.");
      }
      writeLongBits(output, longFromSafeInteger(reference));
      writeUnsigned(output, width, 8);
      for (let index = 0; index < length; index++) {
        const residual = values[start + index] - reference;
        if (!isSafeIntegerValue(residual)) {
          throw new InvalidArgumentError(
            "FOR residual exceeds " + MAXIMUM_LONG_RESIDUAL_BITS + " bits.");
        }
        residuals[index] = residual;
      }
      writeFixedWidthValues(output, residuals, 0, length, width);
    }
  }

  /** Reads signed 64-bit integers written by writeLongs. */
  public static readLongs(input: BitInputStream | null | undefined): number[] {
    if (input === null || input === undefined) {
      throw new InvalidArgumentError("Input must not be null.");
    }
    const count = readUnsigned(input, 32) | 0;
    const blockSize = readUnsigned(input, 32) | 0;
    if (count < 0 || blockSize < 0) {
      throw new InvalidArgumentError("Invalid frame-of-reference header.");
    }
    const values: number[] = [];
    if (count === 0) return values;
    const actualBlockSize = blockSize === 0 ? count : blockSize;
    for (let start = 0; start < count; start += actualBlockSize) {
      const length = Math.min(actualBlockSize, count - start);
      const referenceBits = readLongBits(input);
      const reference = longBitsToNumber(referenceBits);
      const width = readUnsigned(input, 8);
      if (width > MAXIMUM_LONG_RESIDUAL_BITS) {
        throw new InvalidArgumentError("Invalid FOR bit width: " + width);
      }
      const residuals = readFixedWidthValues(input, length, width);
      for (let index = 0; index < length; index++) {
        const value = reference + residuals[index];
        if (!isSafeIntegerValue(value)) {
          throw new InvalidArgumentError("FOR decoded value out of range.");
        }
        values.push(value);
      }
    }
    return values;
  }

  private static validateBlockSize(blockSize: number): void {
    if (typeof blockSize !== "number" || !isFinite(blockSize) ||
      Math.floor(blockSize) !== blockSize ||
      blockSize < -2147483648 || blockSize > 2147483647) {
      throw new InvalidArgumentError("Invalid frame-of-reference block size: " + blockSize);
    }
  }
}

export default FrameOfReference;
