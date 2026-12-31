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
  writeAllOnesBits,
  writeUnsignedBits
} from "./golomb_util.js";

/**
 * Comma coded non-negative integer using fixed chunkSizeInBits-bit chunks.
 *
 * The all-ones chunk is the comma terminator. Digits are written in base 2^k - 1.
 */
export class CommaInteger implements BitStreamSerializable<CommaInteger> {
  private readonly integralValue: number;
  private readonly chunkSizeInBits: number;

  /**
   * Creates a comma-coded integer.
   * @param integralValue non-negative value (default 0)
   * @param chunkSizeInBits chunk width in bits, 1-63 (default 2)
   */
  constructor(integralValue: number = 0, chunkSizeInBits: number = 2) {
    requireNonNegativeSafeInteger(integralValue);
    if (typeof chunkSizeInBits !== "number" || chunkSizeInBits !== chunkSizeInBits
        || Math.floor(chunkSizeInBits) !== chunkSizeInBits
        || chunkSizeInBits < 1 || chunkSizeInBits > 63) {
      throw new InvalidArgumentError(
          "Chunk size must be in range 1-63. ChunkSize: " + chunkSizeInBits);
    }
    this.integralValue = integralValue;
    this.chunkSizeInBits = chunkSizeInBits;
  }

  private commaValue(): number {
    return Math.pow(2, this.chunkSizeInBits) - 1;
  }

  private baseValue(): number {
    return this.commaValue();
  }

  private numberOfDigits(value: number): number {
    const base = this.baseValue();
    let digits = 0;
    let remaining = value;
    while (remaining > 0) {
      remaining = Math.floor(remaining / base);
      digits++;
    }
    return digits;
  }

  /** Computes the encoded length of value with the given chunk width. */
  public static sizeInBitsForValue(value: number, chunkSizeInBits: number): number {
    requireNonNegativeSafeInteger(value);
    if (typeof chunkSizeInBits !== "number" || chunkSizeInBits !== chunkSizeInBits
        || Math.floor(chunkSizeInBits) !== chunkSizeInBits
        || chunkSizeInBits < 1 || chunkSizeInBits > 63) {
      throw new InvalidArgumentError(
          "Chunk size must be in range 1-63. ChunkSize: " + chunkSizeInBits);
    }
    if (chunkSizeInBits === 1) {
      if (value >= MAX_SAFE_INTEGER_VALUE) {
        throw new InvalidArgumentError("Comma decoded value out of range.");
      }
      return value + 1;
    }
    const base = Math.pow(2, chunkSizeInBits) - 1;
    let digits = 0;
    let remaining = value;
    while (remaining > 0) {
      remaining = Math.floor(remaining / base);
      digits++;
    }
    const total = (digits + 1) * chunkSizeInBits;
    if (total > MAX_SAFE_INTEGER_VALUE) {
      throw new InvalidArgumentError("Comma decoded value out of range.");
    }
    return total;
  }

  /** Returns the integral value. */
  public value(): number {
    return this.integralValue;
  }

  /** Returns the chunk width in bits. */
  public getChunkSizeInBits(): number {
    return this.chunkSizeInBits;
  }

  /** Returns the encoded length in bits. */
  public getSizeInBits(): number {
    return CommaInteger.sizeInBitsForValue(this.integralValue, this.chunkSizeInBits);
  }

  /** Reads a comma-coded value from the input stream. */
  public readFrom(bitInputStream: BitInputStream): CommaInteger {
    if (this.chunkSizeInBits === 1) {
      let count = 0;
      while (!bitInputStream.readBit().value()) {
        count++;
        if (count > MAX_SAFE_INTEGER_VALUE) {
          throw new InvalidArgumentError("Comma decoded value out of range.");
        }
      }
      return new CommaInteger(count, this.chunkSizeInBits);
    }
    const comma = this.commaValue();
    const base = this.baseValue();
    let value = 0;
    while (true) {
      let chunk: number;
      if (this.chunkSizeInBits <= 53) {
        chunk = readUnsignedBits(bitInputStream, this.chunkSizeInBits);
        if (chunk === comma) break;
      } else {
        let allOnes = true;
        const chunkBits: boolean[] = [];
        for (let bitIter = 0; bitIter < this.chunkSizeInBits; bitIter++) {
          const bit = bitInputStream.readBit().value();
          chunkBits.push(bit);
          if (!bit) allOnes = false;
        }
        if (allOnes) break;
        chunk = 0;
        for (let bitIter = 0; bitIter < chunkBits.length; bitIter++) {
          const bit = chunkBits[bitIter] ? 1 : 0;
          if (chunk > 4503599627370496) {
            throw new InvalidArgumentError("Comma decoded value out of range.");
          }
          if (chunk === 4503599627370496) {
            if (bit !== 0) {
              throw new InvalidArgumentError("Comma decoded value out of range.");
            }
            chunk = MAX_SAFE_PLUS_ONE;
          } else {
            chunk = chunk * 2 + bit;
          }
        }
        if (chunk > MAX_SAFE_INTEGER_VALUE) {
          throw new InvalidArgumentError("Comma decoded value out of range.");
        }
      }
      if (value > Math.floor((MAX_SAFE_INTEGER_VALUE - chunk) / base)) {
        throw new InvalidArgumentError("Comma decoded value out of range.");
      }
      value = value * base + chunk;
    }
    return new CommaInteger(value, this.chunkSizeInBits);
  }

  /** Writes the comma-coded value to the output stream. */
  public writeTo(bitOutputStream: BitOutputStream): void {
    if (this.chunkSizeInBits === 1) {
      for (let count = 0; count < this.integralValue; count++) {
        bitOutputStream.writeBit(Bit.FALSE);
      }
      bitOutputStream.writeBit(Bit.TRUE);
      return;
    }
    if (this.integralValue === 0) {
      writeAllOnesBits(bitOutputStream, this.chunkSizeInBits);
      return;
    }
    const base = this.baseValue();
    let remaining = this.integralValue;
    const digitCount = this.numberOfDigits(this.integralValue);
    const digits: number[] = [];
    for (let digitIter = 0; digitIter < digitCount; digitIter++) {
      const remainder = remaining % base;
      digits.push(remainder);
      remaining = (remaining - remainder) / base;
    }
    for (let digitIter = digits.length - 1; digitIter >= 0; digitIter--) {
      writeUnsignedBits(bitOutputStream, digits[digitIter], this.chunkSizeInBits);
    }
    writeAllOnesBits(bitOutputStream, this.chunkSizeInBits);
  }

  /** Compares this value with another CommaInteger or number. */
  public equals(other: unknown): boolean {
    if (this === other) return true;
    if (other === null || other === undefined) return false;
    if (other instanceof CommaInteger) return other.value() === this.value();
    if (typeof other === "number") return this.value() === other;
    return false;
  }

  /** Returns the decimal string representation of the value. */
  toString(): string {
    return String(this.integralValue);
  }
}
