import { InvalidArgumentError } from "../errors.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import type { BitStreamSerializable } from "../bit/codec.js";
import {
  MAX_SAFE_INTEGER_VALUE,
  checkedAddSafe,
  readUnsignedBits,
  requireNonNegativeSafeInteger,
  writeGammaWithRawRemainder
} from "./golomb_util.js";
import { EliasGammaInteger } from "./elias_gamma_integer.js";

/**
 * Exponential-Golomb coded non-negative integer with order k >= 0.
 *
 * Equivalent to Gamma-Golomb coding with parameter 2^k: the quotient value >> k is written
 * using Elias Gamma coding, followed by the low k bits.
 */
export class ExponentialGolombInteger implements BitStreamSerializable<ExponentialGolombInteger> {
  private readonly integralValue: number;
  private readonly parameter: number;

  /** Creates an Exponential-Golomb integer with order k (default 0). */
  constructor(integralValue: number, parameter: number = 0) {
    requireNonNegativeSafeInteger(integralValue);
    ExponentialGolombInteger.validateParameter(parameter);
    this.integralValue = integralValue;
    this.parameter = parameter;
  }

  private static validateParameter(parameter: number): void {
    if (typeof parameter !== "number" || parameter !== parameter
        || Math.floor(parameter) !== parameter || parameter < 0 || parameter > 63) {
      throw new InvalidArgumentError(
          "Exponential-Golomb order k must be in range 0-63. k: " + parameter);
    }
  }

  private static quotientFor(value: number, parameter: number): number {
    if (parameter >= 53) return 0;
    return Math.floor(value / Math.pow(2, parameter));
  }

  /** Returns the encoded length of value with the given order. */
  public static sizeInBitsForValue(value: number, parameter: number): number {
    requireNonNegativeSafeInteger(value);
    ExponentialGolombInteger.validateParameter(parameter);
    const quotient = ExponentialGolombInteger.quotientFor(value, parameter);
    const gammaSize = EliasGammaInteger.sizeInBitsForValue(quotient);
    return checkedAddSafe(gammaSize, parameter, "Encoded size exceeds safe integer range.");
  }

  /** Returns the integral value. */
  public value(): number {
    return this.integralValue;
  }

  /** Returns the Exponential-Golomb order k. */
  public getParameter(): number {
    return this.parameter;
  }

  /** Returns the encoded length in bits. */
  public getSizeInBits(): number {
    return ExponentialGolombInteger.sizeInBitsForValue(this.integralValue, this.parameter);
  }

  /** Reads an Exponential-Golomb-coded value from the input stream. */
  public readFrom(bitInputStream: BitInputStream): ExponentialGolombInteger {
    const quotient = new EliasGammaInteger().readFrom(bitInputStream).value();
    if (this.parameter === 0) {
      return new ExponentialGolombInteger(quotient, this.parameter);
    }
    const remainder = readUnsignedBits(bitInputStream, this.parameter);
    if (this.parameter >= 53) {
      if (quotient !== 0) {
        throw new InvalidArgumentError("Exponential-Golomb decoded value out of range.");
      }
      return new ExponentialGolombInteger(remainder, this.parameter);
    }
    const scale = Math.pow(2, this.parameter);
    if (quotient > Math.floor(MAX_SAFE_INTEGER_VALUE / scale)) {
      throw new InvalidArgumentError("Exponential-Golomb decoded value out of range.");
    }
    const decodedValue = quotient * scale + remainder;
    if (decodedValue > MAX_SAFE_INTEGER_VALUE) {
      throw new InvalidArgumentError("Exponential-Golomb decoded value out of range.");
    }
    return new ExponentialGolombInteger(decodedValue, this.parameter);
  }

  /** Writes the Exponential-Golomb code to the output stream. */
  public writeTo(bitOutputStream: BitOutputStream): void {
    writeGammaWithRawRemainder(bitOutputStream, this.integralValue, this.parameter);
  }

  /** Compares this value with another ExponentialGolombInteger or number. */
  public equals(other: unknown): boolean {
    if (this === other) return true;
    if (other === null || other === undefined) return false;
    if (other instanceof ExponentialGolombInteger) return other.value() === this.value();
    if (typeof other === "number") return this.value() === other;
    return false;
  }

  /** Returns the decimal string representation of the value. */
  toString(): string {
    return String(this.integralValue);
  }
}
