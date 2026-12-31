import { InvalidArgumentError } from "../errors.js";
import { Bit } from "../bit/bit.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import type { BitStreamSerializable } from "../bit/codec.js";
import {
  MAX_SAFE_INTEGER_VALUE,
  MAX_SAFE_PLUS_ONE,
  bitLengthPositive,
  readUnsignedBits,
  requireNonNegativeSafeInteger,
  writeUnsignedBits
} from "./golomb_util.js";

/**
 * Elias Omega coded non-negative integer.
 *
 * Value v is encoded as omega of v + 1. The chain of floor(log2(n)) values is written from
 * smallest to largest in binary, followed by a zero terminator.
 */
export class EliasOmegaInteger implements BitStreamSerializable<EliasOmegaInteger> {
  private readonly integralValue: number;

  /** Creates an Elias Omega integer (default 0). */
  constructor(integralValue: number = 0) {
    requireNonNegativeSafeInteger(integralValue);
    this.integralValue = integralValue;
  }

  private static encodeGroups(integralValue: number): Array<{ value: number; bitLength: number }> {
    const groups: Array<{ value: number; bitLength: number }> = [];
    let currentValue = integralValue + 1;
    let currentBitLength = bitLengthPositive(currentValue);
    while (currentValue !== 1) {
      groups.push({ value: currentValue, bitLength: currentBitLength });
      const nextValue = currentBitLength - 1;
      currentValue = nextValue;
      currentBitLength = bitLengthPositive(currentValue);
    }
    return groups;
  }

  /** Returns the encoded length of value in bits. */
  public static sizeInBitsForValue(value: number): number {
    requireNonNegativeSafeInteger(value);
    if (value === 0) return 1;
    const groups = EliasOmegaInteger.encodeGroups(value);
    let totalBits = 1;
    for (let index = 0; index < groups.length; index++) {
      totalBits += groups[index].bitLength;
    }
    return totalBits;
  }

  /** Returns the integral value. */
  public value(): number {
    return this.integralValue;
  }

  /** Returns the encoded length in bits. */
  public getSizeInBits(): number {
    return EliasOmegaInteger.sizeInBitsForValue(this.integralValue);
  }

  /** Reads an Elias Omega value from the input stream. */
  public readFrom(bitInputStream: BitInputStream): EliasOmegaInteger {
    let state = 1;
    while (bitInputStream.readBit().value()) {
      if (state < 1 || state > 53) {
        throw new InvalidArgumentError("Elias Omega value out of range.");
      }
      const bitsToRead = state;
      const nextBits = readUnsignedBits(bitInputStream, bitsToRead);
      if (bitsToRead === 53) {
        if (nextBits !== 0) {
          throw new InvalidArgumentError("Elias Omega value out of range.");
        }
        state = MAX_SAFE_PLUS_ONE;
      } else {
        state = Math.pow(2, bitsToRead) + nextBits;
        if (state > MAX_SAFE_INTEGER_VALUE) {
          throw new InvalidArgumentError("Elias Omega value out of range.");
        }
      }
    }
    return new EliasOmegaInteger(state - 1);
  }

  /** Writes the Elias Omega code to the output stream. */
  public writeTo(bitOutputStream: BitOutputStream): void {
    if (this.integralValue === 0) {
      bitOutputStream.writeBit(Bit.FALSE);
      return;
    }
    const groups = EliasOmegaInteger.encodeGroups(this.integralValue);
    for (let groupIter = groups.length - 1; groupIter >= 0; groupIter--) {
      const group = groups[groupIter];
      writeUnsignedBits(bitOutputStream, group.value, group.bitLength);
    }
    bitOutputStream.writeBit(Bit.FALSE);
  }

  /** Compares this value with another EliasOmegaInteger or number. */
  public equals(other: unknown): boolean {
    if (this === other) return true;
    if (other === null || other === undefined) return false;
    if (other instanceof EliasOmegaInteger) return other.value() === this.value();
    if (typeof other === "number") return this.value() === other;
    return false;
  }

  /** Returns the decimal string representation of the value. */
  toString(): string {
    return String(this.integralValue);
  }
}
