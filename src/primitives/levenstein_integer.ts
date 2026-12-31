import { InvalidArgumentError } from "../errors.js";
import { Bit } from "../bit/bit.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import type { BitStreamSerializable } from "../bit/codec.js";
import {
  MAX_SAFE_INTEGER_VALUE,
  bitLengthPositive,
  readUnsignedBits,
  requireNonNegativeSafeInteger,
  writeUnsignedBits
} from "./golomb_util.js";

/**
 * Levenstein (Levenshtein) coded non-negative integer.
 *
 * Value 0 is encoded as 0. Positive values are preceded by a unary count of the number of
 * binary groups that follow.
 */
export class LevensteinInteger implements BitStreamSerializable<LevensteinInteger> {
  private readonly integralValue: number;

  /** Creates a Levenstein integer (default 0). */
  constructor(integralValue: number = 0) {
    requireNonNegativeSafeInteger(integralValue);
    this.integralValue = integralValue;
  }

  private static floorLog2(value: number): number {
    return bitLengthPositive(value) - 1;
  }

  private static encodeLevels(value: number): Array<{ value: number; width: number }> {
    const levels: Array<{ value: number; width: number }> = [];
    let currentValue = value;
    while (currentValue > 1) {
      const width = LevensteinInteger.floorLog2(currentValue);
      levels.push({ value: currentValue, width: width });
      currentValue = width;
    }
    return levels;
  }

  /** Returns the encoded length of value in bits. */
  public static sizeInBitsForValue(value: number): number {
    requireNonNegativeSafeInteger(value);
    if (value === 0) return 1;
    const levels = LevensteinInteger.encodeLevels(value);
    let totalBits = levels.length + 2;
    for (let index = 0; index < levels.length; index++) {
      totalBits += levels[index].width;
    }
    return totalBits;
  }

  /** Returns the integral value. */
  public value(): number {
    return this.integralValue;
  }

  /** Returns the encoded length in bits. */
  public getSizeInBits(): number {
    return LevensteinInteger.sizeInBitsForValue(this.integralValue);
  }

  /** Reads a Levenstein-coded value from the input stream. */
  public readFrom(bitInputStream: BitInputStream): LevensteinInteger {
    let groupCount = 0;
    while (bitInputStream.readBit().value()) {
      groupCount++;
      if (groupCount > 64) {
        throw new InvalidArgumentError("Levenstein value out of range.");
      }
    }
    if (groupCount === 0) {
      return new LevensteinInteger(0);
    }
    let state = 1;
    for (let groupIter = 1; groupIter < groupCount; groupIter++) {
      if (state > 52) {
        throw new InvalidArgumentError("Levenstein value out of range.");
      }
      const nextBits = readUnsignedBits(bitInputStream, state);
      state = Math.pow(2, state) + nextBits;
      if (state > MAX_SAFE_INTEGER_VALUE) {
        throw new InvalidArgumentError("Levenstein value out of range.");
      }
    }
    return new LevensteinInteger(state);
  }

  /** Writes the Levenstein code to the output stream. */
  public writeTo(bitOutputStream: BitOutputStream): void {
    if (this.integralValue === 0) {
      bitOutputStream.writeBit(Bit.FALSE);
      return;
    }
    const levels = LevensteinInteger.encodeLevels(this.integralValue);
    const groupCount = levels.length + 1;
    for (let countIter = 0; countIter < groupCount; countIter++) {
      bitOutputStream.writeBit(Bit.TRUE);
    }
    bitOutputStream.writeBit(Bit.FALSE);
    for (let levelIter = levels.length - 1; levelIter >= 0; levelIter--) {
      const level = levels[levelIter];
      writeUnsignedBits(bitOutputStream, level.value, level.width);
    }
  }

  /** Compares this value with another LevensteinInteger or number. */
  public equals(other: unknown): boolean {
    if (this === other) return true;
    if (other === null || other === undefined) return false;
    if (other instanceof LevensteinInteger) return other.value() === this.value();
    if (typeof other === "number") return this.value() === other;
    return false;
  }

  /** Returns the decimal string representation of the value. */
  toString(): string {
    return String(this.integralValue);
  }
}
