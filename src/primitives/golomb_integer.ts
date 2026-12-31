import { InvalidArgumentError } from "../errors.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import type { BitStreamSerializable } from "../bit/codec.js";
import {
  MAX_SAFE_INTEGER_VALUE,
  checkedAddSafe,
  checkedCombine,
  divModSafe,
  readTruncatedBinary,
  requireNonNegativeSafeInteger,
  truncatedBinarySizeInBits,
  writeTruncatedBinary
} from "./golomb_util.js";
import { UnaryInteger } from "./unary_integer.js";

/**
 * Golomb coded non-negative integer with parameter m >= 1.
 *
 * The quotient value / m is written using unary coding (ones followed by a zero), and the
 * remainder is written using truncated binary coding.
 */
export class GolombInteger implements BitStreamSerializable<GolombInteger> {
  private readonly integralValue: number;
  private readonly parameter: number;

  /** Creates a Golomb integer with parameter m (default 1). */
  constructor(integralValue: number, parameter: number = 1) {
    requireNonNegativeSafeInteger(integralValue);
    GolombInteger.validateParameter(parameter);
    this.integralValue = integralValue;
    this.parameter = parameter;
  }

  private static validateParameter(parameter: number): void {
    if (typeof parameter !== "number" || parameter !== parameter
        || Math.floor(parameter) !== parameter || parameter < 1) {
      throw new InvalidArgumentError("Golomb parameter m must be >= 1. m: " + parameter);
    }
    if (parameter > MAX_SAFE_INTEGER_VALUE) {
      throw new InvalidArgumentError("Golomb parameter m exceeds safe integer range. m: " + parameter);
    }
  }

  /** Returns the encoded length of value with the given parameter. */
  public static sizeInBitsForValue(value: number, parameter: number): number {
    requireNonNegativeSafeInteger(value);
    GolombInteger.validateParameter(parameter);
    const parts = divModSafe(value, parameter);
    const quotient = parts[0];
    const remainder = parts[1];
    const unarySize = checkedAddSafe(quotient, 1, "Encoded size exceeds safe integer range.");
    if (parameter === 1) {
      return unarySize;
    }
    return checkedAddSafe(
        unarySize, truncatedBinarySizeInBits(remainder, parameter),
        "Encoded size exceeds safe integer range.");
  }

  /** Returns the integral value. */
  public value(): number {
    return this.integralValue;
  }

  /** Returns the Golomb parameter m. */
  public getParameter(): number {
    return this.parameter;
  }

  /** Returns the encoded length in bits. */
  public getSizeInBits(): number {
    return GolombInteger.sizeInBitsForValue(this.integralValue, this.parameter);
  }

  /** Reads a Golomb-coded value from the input stream. */
  public readFrom(bitInputStream: BitInputStream): GolombInteger {
    const quotient = new UnaryInteger().readFrom(bitInputStream).value();
    if (this.parameter === 1) {
      return new GolombInteger(quotient, this.parameter);
    }
    const remainder = readTruncatedBinary(bitInputStream, this.parameter);
    return new GolombInteger(
        checkedCombine(quotient, this.parameter, remainder), this.parameter);
  }

  /** Writes the Golomb code to the output stream. */
  public writeTo(bitOutputStream: BitOutputStream): void {
    const parts = divModSafe(this.integralValue, this.parameter);
    const quotient = parts[0];
    const remainder = parts[1];
    new UnaryInteger(quotient).writeTo(bitOutputStream);
    if (this.parameter === 1) return;
    writeTruncatedBinary(bitOutputStream, remainder, this.parameter);
  }

  /** Compares this value with another GolombInteger or number. */
  public equals(other: unknown): boolean {
    if (this === other) return true;
    if (other === null || other === undefined) return false;
    if (other instanceof GolombInteger) return other.value() === this.value();
    if (typeof other === "number") return this.value() === other;
    return false;
  }

  /** Returns the decimal string representation of the value. */
  toString(): string {
    return String(this.integralValue);
  }
}
