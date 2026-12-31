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
 * Elias Gamma coded non-negative integer.
 *
 * Value v is encoded as gamma of v + 1: floor(log2(v+1)) zero bits, followed by the binary
 * representation of v + 1. Value 0 is encoded as 1.
 */
export class EliasGammaInteger implements BitStreamSerializable<EliasGammaInteger> {
  private readonly integralValue: number;

  /** Creates an Elias Gamma integer (default 0). */
  constructor(integralValue: number = 0) {
    requireNonNegativeSafeInteger(integralValue);
    this.integralValue = integralValue;
  }

  /** Returns the encoded length of value in bits. */
  public static sizeInBitsForValue(value: number): number {
    requireNonNegativeSafeInteger(value);
    const shiftedValue = value + 1;
    const bitLength = bitLengthPositive(shiftedValue);
    const leadingZeroBits = bitLength - 1;
    return leadingZeroBits * 2 + 1;
  }

  /** Returns the integral value. */
  public value(): number {
    return this.integralValue;
  }

  /** Returns the encoded length in bits. */
  public getSizeInBits(): number {
    return EliasGammaInteger.sizeInBitsForValue(this.integralValue);
  }

  /** Reads an Elias Gamma value from the input stream. */
  public readFrom(bitInputStream: BitInputStream): EliasGammaInteger {
    let leadingZeroBits = 0;
    while (!bitInputStream.readBit().value()) {
      leadingZeroBits++;
      if (leadingZeroBits > 53) {
        throw new InvalidArgumentError("Elias Gamma value out of range.");
      }
    }
    if (leadingZeroBits === 53) {
      const remainingBits = readUnsignedBits(bitInputStream, 53);
      if (remainingBits !== 0) {
        throw new InvalidArgumentError("Elias Gamma value out of range.");
      }
      return new EliasGammaInteger(MAX_SAFE_INTEGER_VALUE);
    }
    const remainingBits = readUnsignedBits(bitInputStream, leadingZeroBits);
    const shiftedValue = Math.pow(2, leadingZeroBits) + remainingBits;
    if (shiftedValue > MAX_SAFE_INTEGER_VALUE + 1) {
      throw new InvalidArgumentError("Elias Gamma value out of range.");
    }
    return new EliasGammaInteger(shiftedValue - 1);
  }

  /** Writes the Elias Gamma code to the output stream. */
  public writeTo(bitOutputStream: BitOutputStream): void {
    const shiftedValue = this.integralValue + 1;
    const bitLength = bitLengthPositive(shiftedValue);
    const leadingZeroBits = bitLength - 1;
    for (let bitIter = 0; bitIter < leadingZeroBits; bitIter++) {
      bitOutputStream.writeBit(Bit.FALSE);
    }
    writeUnsignedBits(bitOutputStream, shiftedValue, bitLength);
  }

  /** Compares this value with another EliasGammaInteger or number. */
  public equals(other: unknown): boolean {
    if (this === other) return true;
    if (other === null || other === undefined) return false;
    if (other instanceof EliasGammaInteger) return other.value() === this.value();
    if (typeof other === "number") return this.value() === other;
    return false;
  }

  /** Returns the decimal string representation of the value. */
  toString(): string {
    return String(this.integralValue);
  }
}
