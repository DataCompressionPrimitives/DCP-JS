import { InvalidArgumentError } from "../errors.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import type { BitStreamSerializable } from "../bit/codec.js";
import {
  MAX_SAFE_INTEGER_VALUE,
  checkedAddSafe,
  readUnsignedBits,
  requireNonNegativeSafeInteger,
  writeUnsignedBits
} from "./golomb_util.js";
import { UnaryInteger } from "./unary_integer.js";

/**
 * Rice coded non-negative integer with parameter k >= 0.
 *
 * Equivalent to Golomb coding with parameter 2^k. The quotient is written unary and the low k
 * bits are written in binary.
 */
export class RiceInteger implements BitStreamSerializable<RiceInteger> {
  private readonly integralValue: number;
  private readonly parameter: number;

  /** Creates a Rice integer with parameter k (default 0). */
  constructor(integralValue: number, parameter: number = 0) {
    requireNonNegativeSafeInteger(integralValue);
    RiceInteger.validateParameter(parameter);
    this.integralValue = integralValue;
    this.parameter = parameter;
  }

  private static validateParameter(parameter: number): void {
    if (typeof parameter !== "number" || parameter !== parameter
        || Math.floor(parameter) !== parameter || parameter < 0 || parameter > 63) {
      throw new InvalidArgumentError(
          "Rice parameter k must be in range 0-63. k: " + parameter);
    }
  }

  private static quotientFor(value: number, parameter: number): number {
    if (parameter >= 53) return 0;
    return Math.floor(value / Math.pow(2, parameter));
  }

  /** Returns the encoded length of value with the given parameter. */
  public static sizeInBitsForValue(value: number, parameter: number): number {
    requireNonNegativeSafeInteger(value);
    RiceInteger.validateParameter(parameter);
    const quotient = RiceInteger.quotientFor(value, parameter);
    const unarySize = checkedAddSafe(quotient, 1, "Encoded size exceeds safe integer range.");
    return checkedAddSafe(unarySize, parameter, "Encoded size exceeds safe integer range.");
  }

  /** Returns the integral value. */
  public value(): number {
    return this.integralValue;
  }

  /** Returns the Rice parameter k. */
  public getParameter(): number {
    return this.parameter;
  }

  /** Returns the encoded length in bits. */
  public getSizeInBits(): number {
    return RiceInteger.sizeInBitsForValue(this.integralValue, this.parameter);
  }

  /** Reads a Rice-coded value from the input stream. */
  public readFrom(bitInputStream: BitInputStream): RiceInteger {
    const quotient = new UnaryInteger().readFrom(bitInputStream).value();
    if (this.parameter === 0) {
      return new RiceInteger(quotient, this.parameter);
    }
    const remainder = readUnsignedBits(bitInputStream, this.parameter);
    if (this.parameter >= 53) {
      if (quotient !== 0) {
        throw new InvalidArgumentError("Rice decoded value out of range.");
      }
      return new RiceInteger(remainder, this.parameter);
    }
    const scale = Math.pow(2, this.parameter);
    if (quotient > Math.floor(MAX_SAFE_INTEGER_VALUE / scale)) {
      throw new InvalidArgumentError("Rice decoded value out of range.");
    }
    const decodedValue = quotient * scale + remainder;
    if (decodedValue > MAX_SAFE_INTEGER_VALUE) {
      throw new InvalidArgumentError("Rice decoded value out of range.");
    }
    return new RiceInteger(decodedValue, this.parameter);
  }

  /** Writes the Rice code to the output stream. */
  public writeTo(bitOutputStream: BitOutputStream): void {
    if (this.parameter === 0) {
      new UnaryInteger(this.integralValue).writeTo(bitOutputStream);
      return;
    }
    const quotient = RiceInteger.quotientFor(this.integralValue, this.parameter);
    new UnaryInteger(quotient).writeTo(bitOutputStream);
    writeUnsignedBits(bitOutputStream, this.integralValue, this.parameter);
  }

  /** Compares this value with another RiceInteger or number. */
  public equals(other: unknown): boolean {
    if (this === other) return true;
    if (other === null || other === undefined) return false;
    if (other instanceof RiceInteger) return other.value() === this.value();
    if (typeof other === "number") return this.value() === other;
    return false;
  }

  /** Returns the decimal string representation of the value. */
  toString(): string {
    return String(this.integralValue);
  }
}
