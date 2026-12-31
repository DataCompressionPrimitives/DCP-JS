import { InvalidArgumentError } from "../errors.js";
import { Bit } from "../bit/bit.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import type { BitStreamSerializable } from "../bit/codec.js";
import { EliasGammaInteger } from "./elias_gamma_integer.js";
import {
  MAX_SAFE_INTEGER_VALUE,
  bitLengthPositive,
  readUnsignedBits,
  requireNonNegativeSafeInteger,
  writeUnsignedBits
} from "./golomb_util.js";

/**
 * Boldi-Vigna Zeta coded non-negative integer with parameter {@code 1 <= k <= 15}.
 *
 * Zeta-1 is equivalent to Elias Gamma coding. For k > 1, a unary prefix h (zeros followed by a
 * one) is written, followed by the minimal binary representation of the remaining value.
 *
 * Values are limited to JavaScript safe integers (up to 53 bits) rather than Java's signed
 * 64-bit long range.
 */
export class BoldiVignaInteger implements BitStreamSerializable<BoldiVignaInteger> {
  private readonly integralValue: number;
  private readonly parameter: number;

  /** Creates a Boldi-Vigna integer with parameter k (default 1). */
  constructor(integralValue: number, parameter: number = 1) {
    requireNonNegativeSafeInteger(integralValue);
    BoldiVignaInteger.validateParameter(parameter);
    this.integralValue = integralValue;
    this.parameter = parameter;
  }

  private static validateParameter(parameter: number): void {
    if (typeof parameter !== "number" || parameter !== parameter
        || Math.floor(parameter) !== parameter || parameter < 1 || parameter > 15) {
      throw new InvalidArgumentError(
          "Boldi-Vigna parameter k must be in range 1-15. k: " + parameter);
    }
  }

  private static floorLog2OfShifted(value: number): number {
    return bitLengthPositive(value + 1) - 1;
  }

  /** Returns the encoded length of value with parameter k in bits. */
  public static sizeInBitsForValue(value: number, parameter: number): number {
    requireNonNegativeSafeInteger(value);
    BoldiVignaInteger.validateParameter(parameter);
    if (parameter === 1) {
      return EliasGammaInteger.sizeInBitsForValue(value);
    }
    const floorLog2 = BoldiVignaInteger.floorLog2OfShifted(value);
    const h = Math.floor(floorLog2 / parameter);
    const hk = h * parameter;
    const bitCount = hk + parameter;
    const shiftedValue = value + 1;
    const threshold = Math.pow(2, hk);
    const remainder = shiftedValue - threshold;
    const remainderBits = remainder < threshold ? bitCount - 1 : bitCount;
    return h + 1 + remainderBits;
  }

  /** Returns the integral value. */
  public value(): number {
    return this.integralValue;
  }

  /** Returns the Boldi-Vigna parameter k. */
  public getParameter(): number {
    return this.parameter;
  }

  /** Returns the encoded length in bits. */
  public getSizeInBits(): number {
    return BoldiVignaInteger.sizeInBitsForValue(this.integralValue, this.parameter);
  }

  /** Reads a Boldi-Vigna coded value from the input stream. */
  public readFrom(bitInputStream: BitInputStream): BoldiVignaInteger {
    if (this.parameter === 1) {
      const decodedValue = new EliasGammaInteger().readFrom(bitInputStream).value();
      return new BoldiVignaInteger(decodedValue, 1);
    }
    let h = 0;
    while (!bitInputStream.readBit().value()) {
      h++;
      if (h > 64) {
        throw new InvalidArgumentError("Boldi-Vigna value out of range.");
      }
    }
    const hk = h * this.parameter;
    // Java permits hk up to 63 for 64-bit longs; JavaScript safe integers stop at 53 bits.
    if (hk > 53) {
      throw new InvalidArgumentError("Boldi-Vigna value out of range.");
    }
    const threshold = Math.pow(2, hk);
    const bitCount = hk + this.parameter;
    const firstBits = readUnsignedBits(bitInputStream, bitCount - 1, true);
    let remainder: number;
    if (firstBits < threshold) {
      remainder = firstBits;
    } else {
      const extraBit = bitInputStream.readBit().intValue();
      remainder = firstBits * 2 + extraBit - threshold;
    }
    const decodedValue = threshold + remainder - 1;
    if (typeof decodedValue !== "number" || decodedValue !== decodedValue
        || Math.floor(decodedValue) !== decodedValue || decodedValue < 0
        || decodedValue > MAX_SAFE_INTEGER_VALUE) {
      throw new InvalidArgumentError("Boldi-Vigna value out of range.");
    }
    return new BoldiVignaInteger(decodedValue, this.parameter);
  }

  /** Writes the Boldi-Vigna code to the output stream. */
  public writeTo(bitOutputStream: BitOutputStream): void {
    if (this.parameter === 1) {
      new EliasGammaInteger(this.integralValue).writeTo(bitOutputStream);
      return;
    }
    const floorLog2 = BoldiVignaInteger.floorLog2OfShifted(this.integralValue);
    const h = Math.floor(floorLog2 / this.parameter);
    const hk = h * this.parameter;
    const bitCount = hk + this.parameter;
    const shiftedValue = this.integralValue + 1;
    const threshold = Math.pow(2, hk);
    const remainder = shiftedValue - threshold;
    for (let prefixIter = 0; prefixIter < h; prefixIter++) {
      bitOutputStream.writeBit(Bit.FALSE);
    }
    bitOutputStream.writeBit(Bit.TRUE);
    if (remainder < threshold) {
      writeUnsignedBits(bitOutputStream, remainder, bitCount - 1);
    } else {
      writeUnsignedBits(bitOutputStream, shiftedValue, bitCount);
    }
  }

  /** Compares this value with another BoldiVignaInteger or number. */
  public equals(other: unknown): boolean {
    if (this === other) return true;
    if (other === null || other === undefined) return false;
    if (other instanceof BoldiVignaInteger) return other.value() === this.value();
    if (typeof other === "number") return this.value() === other;
    return false;
  }

  /** Returns the decimal string representation of the value. */
  toString(): string {
    return String(this.integralValue);
  }
}

export default BoldiVignaInteger;
