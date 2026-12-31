import { InvalidArgumentError } from "../errors.js";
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
import { EliasGammaInteger } from "./elias_gamma_integer.js";

/**
 * Elias Delta coded non-negative integer.
 *
 * Value v is encoded as gamma of floor(log2(v+1)), followed by the low floor(log2(v+1)) bits
 * of v + 1.
 */
export class EliasDeltaInteger implements BitStreamSerializable<EliasDeltaInteger> {
  private readonly integralValue: number;

  /** Creates an Elias Delta integer (default 0). */
  constructor(integralValue: number = 0) {
    requireNonNegativeSafeInteger(integralValue);
    this.integralValue = integralValue;
  }

  private static bitLengthOfShiftedValue(value: number): number {
    return bitLengthPositive(value + 1);
  }

  /** Returns the encoded length of value in bits. */
  public static sizeInBitsForValue(value: number): number {
    requireNonNegativeSafeInteger(value);
    const bitLength = EliasDeltaInteger.bitLengthOfShiftedValue(value);
    const leadingZeroBits = bitLength - 1;
    return EliasGammaInteger.sizeInBitsForValue(leadingZeroBits) + leadingZeroBits;
  }

  /** Returns the integral value. */
  public value(): number {
    return this.integralValue;
  }

  /** Returns the encoded length in bits. */
  public getSizeInBits(): number {
    return EliasDeltaInteger.sizeInBitsForValue(this.integralValue);
  }

  /** Reads an Elias Delta value from the input stream. */
  public readFrom(bitInputStream: BitInputStream): EliasDeltaInteger {
    const leadingZeroBits = new EliasGammaInteger().readFrom(bitInputStream).value();
    if (leadingZeroBits > 53) {
      throw new InvalidArgumentError("Elias Delta value out of range.");
    }
    if (leadingZeroBits === 53) {
      const remainingBits = readUnsignedBits(bitInputStream, 53);
      if (remainingBits !== 0) {
        throw new InvalidArgumentError("Elias Delta value out of range.");
      }
      return new EliasDeltaInteger(MAX_SAFE_INTEGER_VALUE);
    }
    const remainingBits = readUnsignedBits(bitInputStream, leadingZeroBits);
    const shiftedValue = Math.pow(2, leadingZeroBits) + remainingBits;
    if (shiftedValue > MAX_SAFE_INTEGER_VALUE) {
      throw new InvalidArgumentError("Elias Delta value out of range.");
    }
    return new EliasDeltaInteger(shiftedValue - 1);
  }

  /** Writes the Elias Delta code to the output stream. */
  public writeTo(bitOutputStream: BitOutputStream): void {
    const shiftedValue = this.integralValue + 1;
    const bitLength = bitLengthPositive(shiftedValue);
    const leadingZeroBits = bitLength - 1;
    new EliasGammaInteger(leadingZeroBits).writeTo(bitOutputStream);
    writeUnsignedBits(bitOutputStream, shiftedValue, leadingZeroBits);
  }

  /** Compares this value with another EliasDeltaInteger or number. */
  public equals(other: unknown): boolean {
    if (this === other) return true;
    if (other === null || other === undefined) return false;
    if (other instanceof EliasDeltaInteger) return other.value() === this.value();
    if (typeof other === "number") return this.value() === other;
    return false;
  }

  /** Returns the decimal string representation of the value. */
  toString(): string {
    return String(this.integralValue);
  }
}
