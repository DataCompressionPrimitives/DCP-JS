import { InvalidArgumentError } from "../errors.js";
import { Bit } from "../bit/bit.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import type { BitStreamSerializable } from "../bit/codec.js";
import {
  bitLengthPositive,
  readUnsignedBits,
  requireNonNegativeSafeInteger,
  writeUnsignedBits
} from "./golomb_util.js";

/**
 * Even-Rodeh coded non-negative integer.
 *
 * Values 0..3 are written as 3-bit binary values. Larger values prepend a chain of bit lengths
 * terminated by a zero bit.
 */
export class EvenRodehInteger implements BitStreamSerializable<EvenRodehInteger> {
  private readonly integralValue: number;

  /** Creates an Even-Rodeh integer (default 0). */
  constructor(integralValue: number = 0) {
    requireNonNegativeSafeInteger(integralValue);
    this.integralValue = integralValue;
  }

  private static encodeChain(value: number): number[] {
    const chain: number[] = [];
    let currentValue = value;
    while (currentValue > 3) {
      chain.push(currentValue);
      currentValue = bitLengthPositive(currentValue);
    }
    return chain;
  }

  /** Returns the encoded length of value in bits. */
  public static sizeInBitsForValue(value: number): number {
    requireNonNegativeSafeInteger(value);
    if (value <= 3) return 3;
    const chain = EvenRodehInteger.encodeChain(value);
    let totalBits = 4;
    for (let chainIter = 0; chainIter < chain.length - 1; chainIter++) {
      totalBits += bitLengthPositive(chain[chainIter]);
    }
    return totalBits;
  }

  /** Returns the integral value. */
  public value(): number {
    return this.integralValue;
  }

  /** Returns the encoded length in bits. */
  public getSizeInBits(): number {
    return EvenRodehInteger.sizeInBitsForValue(this.integralValue);
  }

  /** Reads an Even-Rodeh value from the input stream. */
  public readFrom(bitInputStream: BitInputStream): EvenRodehInteger {
    let value = readUnsignedBits(bitInputStream, 3);
    if (value > 3) {
      while (true) {
        const continuationBit = bitInputStream.readBit();
        if (!continuationBit.value()) {
          break;
        }
        if (value > 63) {
          throw new InvalidArgumentError("Even-Rodeh value out of range.");
        }
        const bitsToRead = value - 1;
        if (bitsToRead > 52) {
          throw new InvalidArgumentError("Even-Rodeh value out of range.");
        }
        const nextBits = readUnsignedBits(bitInputStream, bitsToRead);
        value = Math.pow(2, bitsToRead) + nextBits;
      }
    }
    return new EvenRodehInteger(value);
  }

  /** Writes the Even-Rodeh code to the output stream. */
  public writeTo(bitOutputStream: BitOutputStream): void {
    if (this.integralValue <= 3) {
      writeUnsignedBits(bitOutputStream, this.integralValue, 3);
      return;
    }
    const chain = EvenRodehInteger.encodeChain(this.integralValue);
    const innerValue = chain.pop() as number;
    writeUnsignedBits(bitOutputStream, innerValue, 3);
    for (let chainIter = chain.length - 1; chainIter >= 0; chainIter--) {
      const currentValue = chain[chainIter];
      const bitsToWrite = bitLengthPositive(currentValue) - 1;
      bitOutputStream.writeBit(Bit.TRUE);
      writeUnsignedBits(bitOutputStream, currentValue, bitsToWrite);
    }
    bitOutputStream.writeBit(Bit.FALSE);
  }

  /** Compares this value with another EvenRodehInteger or number. */
  public equals(other: unknown): boolean {
    if (this === other) return true;
    if (other === null || other === undefined) return false;
    if (other instanceof EvenRodehInteger) return other.value() === this.value();
    if (typeof other === "number") return this.value() === other;
    return false;
  }

  /** Returns the decimal string representation of the value. */
  toString(): string {
    return String(this.integralValue);
  }
}
