import { InvalidArgumentError } from "../errors.js";
import { Bit } from "../bit/bit.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import type { BitStreamSerializable } from "../bit/codec.js";
import {
  MAX_SAFE_INTEGER_VALUE,
  MAX_SAFE_PLUS_ONE,
  readUnsignedBits,
  requireNonNegativeSafeInteger,
  writeUnsignedBits
} from "./golomb_util.js";

/**
 * Start-Stop (start-step-stop) coded non-negative integer.
 *
 * The parameters are increments to the cumulative width of each stage. Each non-final stage is
 * preceded by a unary prefix of its zero-based stage index followed by a one; the final stage is
 * preceded by zeros only. The data field uses the cumulative width of the selected stage.
 */
export class StartStopInteger implements BitStreamSerializable<StartStopInteger> {
  private readonly integralValue: number;
  private readonly stepBits: number[];
  private readonly stageWidths: number[];
  private readonly stageMinimums: number[];
  private readonly stageMaximums: number[];

  /**
   * Creates a start-stop integer, or zero with the given steps when passed an array of steps.
   * @param valueOrSteps integral value, or step widths array (size-only overload)
   * @param stepBits step width increments (varargs or a single array)
   */
  constructor(valueOrSteps: number | number[], ...stepBits: Array<number | number[]>) {
    let integralValue: number;
    let rawSteps: Array<number | number[]>;
    if (Array.isArray(valueOrSteps)) {
      integralValue = 0;
      rawSteps = [];
      rawSteps.push(valueOrSteps as number[]);
      for (let index = 0; index < stepBits.length; index++) {
        rawSteps.push(stepBits[index]);
      }
    } else {
      integralValue = valueOrSteps;
      rawSteps = stepBits;
    }
    requireNonNegativeSafeInteger(integralValue);
    const copiedSteps = StartStopInteger.normalizeSteps(rawSteps);
    const widths: number[] = [];
    const minimums: number[] = [];
    const maximums: number[] = [];
    let cumulativeWidth = 0;
    let cumulativeOffset = 0;
    for (let stageIter = 0; stageIter < copiedSteps.length; stageIter++) {
      const step = copiedSteps[stageIter];
      if (step < 0) {
        throw new InvalidArgumentError(
            "Step width cannot be negative. Step: " + step);
      }
      if (cumulativeWidth + step > 63) {
        throw new InvalidArgumentError(
            "Cumulative width cannot exceed 63. Width: " + (cumulativeWidth + step));
      }
      cumulativeWidth += step;
      widths.push(cumulativeWidth);
      minimums.push(cumulativeOffset);
      const lastStage = stageIter === copiedSteps.length - 1;
      let maxForStage: number;
      if (cumulativeWidth === 63) {
        if (!lastStage) {
          throw new InvalidArgumentError(
              "A non-final Start-Stop stage cannot have width 63.");
        }
        maxForStage = MAX_SAFE_INTEGER_VALUE;
      } else {
        const rangeSize = Math.pow(2, cumulativeWidth);
        if (!lastStage) {
          if (cumulativeOffset > MAX_SAFE_INTEGER_VALUE - rangeSize) {
            cumulativeOffset = MAX_SAFE_PLUS_ONE;
          } else {
            cumulativeOffset = cumulativeOffset + rangeSize;
          }
        }
        if (minimums[stageIter] > MAX_SAFE_INTEGER_VALUE
            || rangeSize > MAX_SAFE_INTEGER_VALUE - minimums[stageIter]) {
          maxForStage = MAX_SAFE_INTEGER_VALUE;
        } else {
          maxForStage = minimums[stageIter] + rangeSize - 1;
        }
      }
      maximums.push(maxForStage);
    }
    this.stepBits = copiedSteps;
    this.stageWidths = widths;
    this.stageMinimums = minimums;
    this.stageMaximums = maximums;
    if (integralValue > maximums[maximums.length - 1]) {
      throw new InvalidArgumentError(
          "Value does not fit in Start-Stop stages. Value: " + integralValue
          + " Maximum: " + maximums[maximums.length - 1]);
    }
    this.integralValue = integralValue;
  }

  private static normalizeSteps(
      stepBits: Array<number | number[]> | null | undefined): number[] {
    if (stepBits === null || stepBits === undefined || stepBits.length === 0) {
      throw new InvalidArgumentError("At least one step width is required.");
    }
    let source: Array<number | number[]>;
    if (stepBits.length === 1 && Array.isArray(stepBits[0])) {
      source = stepBits[0] as number[];
      if (source.length === 0) {
        throw new InvalidArgumentError("At least one step width is required.");
      }
    } else {
      source = stepBits;
    }
    const result: number[] = [];
    for (let index = 0; index < source.length; index++) {
      const step = source[index] as number;
      if (typeof step !== "number" || step !== step || Math.floor(step) !== step) {
        throw new InvalidArgumentError("Step width must be an integer. Step: " + step);
      }
      if (step < 0) {
        throw new InvalidArgumentError("Step width cannot be negative. Step: " + step);
      }
      result.push(step);
    }
    return result;
  }

  private findStage(value: number): number {
    for (let stageIter = 0; stageIter < this.stageMaximums.length; stageIter++) {
      if (value <= this.stageMaximums[stageIter]) {
        return stageIter;
      }
    }
    throw new InvalidArgumentError("Value does not fit in Start-Stop stages.");
  }

  private static prefixLength(stageIter: number, stageCount: number): number {
    if (stageIter === stageCount - 1) {
      return stageCount - 1;
    }
    return stageIter + 1;
  }

  /** Returns the encoded length of value with the given step widths. */
  public static sizeInBitsForValue(
      value: number, ...stepBits: Array<number | number[]>): number {
    const steps = StartStopInteger.normalizeSteps(stepBits);
    requireNonNegativeSafeInteger(value);
    const probe = new StartStopInteger(value, steps);
    const stageIter = probe.findStage(value);
    return StartStopInteger.prefixLength(stageIter, probe.stepBits.length)
        + probe.stageWidths[stageIter];
  }

  /** Returns the integral value. */
  public value(): number {
    return this.integralValue;
  }

  /** Returns the encoded length in bits. */
  public getSizeInBits(): number {
    const stageIter = this.findStage(this.integralValue);
    return StartStopInteger.prefixLength(stageIter, this.stepBits.length)
        + this.stageWidths[stageIter];
  }

  /** Reads a start-stop-coded value from the input stream. */
  public readFrom(bitInputStream: BitInputStream): StartStopInteger {
    const stageCount = this.stepBits.length;
    let stageIter: number;
    if (stageCount === 1) {
      stageIter = 0;
    } else {
      let zeroCount = 0;
      let foundOne = false;
      while (zeroCount < stageCount - 1) {
        if (bitInputStream.readBit().value()) {
          foundOne = true;
          break;
        }
        zeroCount++;
      }
      if (foundOne) {
        if (zeroCount >= stageCount - 1) {
          throw new InvalidArgumentError("Invalid Start-Stop prefix.");
        }
        stageIter = zeroCount;
      } else {
        stageIter = stageCount - 1;
      }
    }
    const dataValue = readUnsignedBits(bitInputStream, this.stageWidths[stageIter]);
    const minimum = this.stageMinimums[stageIter];
    if (minimum > MAX_SAFE_INTEGER_VALUE
        || dataValue > MAX_SAFE_INTEGER_VALUE - minimum) {
      throw new InvalidArgumentError("Start-Stop decoded value out of range.");
    }
    const decodedValue = minimum + dataValue;
    if (decodedValue < 0 || decodedValue > this.stageMaximums[stageIter]) {
      throw new InvalidArgumentError("Start-Stop decoded value out of range.");
    }
    return new StartStopInteger(decodedValue, this.stepBits);
  }

  /** Writes the start-stop code to the output stream. */
  public writeTo(bitOutputStream: BitOutputStream): void {
    const stageIter = this.findStage(this.integralValue);
    const stageCount = this.stepBits.length;
    const prefixLength = StartStopInteger.prefixLength(stageIter, stageCount);
    if (stageIter === stageCount - 1) {
      for (let prefixIter = 0; prefixIter < prefixLength; prefixIter++) {
        bitOutputStream.writeBit(Bit.FALSE);
      }
    } else {
      for (let prefixIter = 0; prefixIter < prefixLength - 1; prefixIter++) {
        bitOutputStream.writeBit(Bit.FALSE);
      }
      bitOutputStream.writeBit(Bit.TRUE);
    }
    const dataValue = this.integralValue - this.stageMinimums[stageIter];
    writeUnsignedBits(bitOutputStream, dataValue, this.stageWidths[stageIter]);
  }

  /** Compares this value with another StartStopInteger or number. */
  public equals(other: unknown): boolean {
    if (this === other) return true;
    if (other === null || other === undefined) return false;
    if (other instanceof StartStopInteger) return other.value() === this.value();
    if (typeof other === "number") return this.value() === other;
    return false;
  }

  /** Returns the decimal string representation of the value. */
  toString(): string {
    return String(this.integralValue);
  }
}
