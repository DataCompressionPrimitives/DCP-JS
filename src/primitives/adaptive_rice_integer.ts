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
 * Adaptive Rice coded non-negative integer.
 *
 * Each value is encoded as an Elias Gamma coded quotient followed by k remainder bits. The
 * parameter k is adjusted after each value: it decreases when the quotient is zero and
 * increases when the quotient is at least 7. The next parameter is exposed by getNextParameter().
 */
export class AdaptiveRiceInteger implements BitStreamSerializable<AdaptiveRiceInteger> {
  private static readonly QUOTIENT_LOW = 0;
  private static readonly QUOTIENT_HIGH = 7;
  private static readonly MAXIMUM_K = 60;

  private readonly integralValue: number;
  private readonly parameter: number;
  private readonly nextParameter: number;

  /**
   * Creates an adaptive Rice integer. With one argument, creates value 0 with that parameter.
   * @param valueOrParameter integral value, or parameter k when parameter is omitted
   * @param parameter parameter k in range 0-63
   */
  constructor(valueOrParameter: number, parameter?: number) {
    let integralValue: number;
    let k: number;
    if (parameter === undefined) {
      integralValue = 0;
      k = valueOrParameter;
    } else {
      integralValue = valueOrParameter;
      k = parameter;
    }
    requireNonNegativeSafeInteger(integralValue);
    AdaptiveRiceInteger.validateParameter(k);
    this.integralValue = integralValue;
    this.parameter = k;
    const quotient = AdaptiveRiceInteger.quotientFor(integralValue, k);
    this.nextParameter = AdaptiveRiceInteger.adjustParameter(k, quotient);
  }

  private static validateParameter(parameter: number): void {
    if (typeof parameter !== "number" || parameter !== parameter
        || Math.floor(parameter) !== parameter || parameter < 0 || parameter > 63) {
      throw new InvalidArgumentError(
          "Adaptive Rice parameter k must be in range 0-63. k: " + parameter);
    }
  }

  private static quotientFor(value: number, parameter: number): number {
    if (parameter >= 53) return 0;
    return Math.floor(value / Math.pow(2, parameter));
  }

  private static adjustParameter(parameter: number, quotient: number): number {
    if (quotient <= AdaptiveRiceInteger.QUOTIENT_LOW && parameter > 0) {
      return parameter - 1;
    }
    if (quotient >= AdaptiveRiceInteger.QUOTIENT_HIGH
        && parameter < AdaptiveRiceInteger.MAXIMUM_K) {
      return parameter + 1;
    }
    return parameter;
  }

  /** Returns the integral value. */
  public value(): number {
    return this.integralValue;
  }

  /** Returns the parameter used to encode this value. */
  public getParameter(): number {
    return this.parameter;
  }

  /** Returns the adjusted parameter for the next value. */
  public getNextParameter(): number {
    return this.nextParameter;
  }

  /** Returns the encoded length in bits. */
  public getSizeInBits(): number {
    const quotient = AdaptiveRiceInteger.quotientFor(this.integralValue, this.parameter);
    const gammaSize = EliasGammaInteger.sizeInBitsForValue(quotient);
    return checkedAddSafe(gammaSize, this.parameter, "Encoded size exceeds safe integer range.");
  }

  /** Reads an adaptive Rice value from the input stream. */
  public readFrom(bitInputStream: BitInputStream): AdaptiveRiceInteger {
    const parameterUsed = this.parameter;
    const quotient = new EliasGammaInteger().readFrom(bitInputStream).value();
    let decodedValue: number;
    if (parameterUsed === 0) {
      decodedValue = quotient;
    } else {
      const remainder = readUnsignedBits(bitInputStream, parameterUsed);
      if (parameterUsed >= 53) {
        if (quotient !== 0) {
          throw new InvalidArgumentError("Adaptive Rice decoded value out of range.");
        }
        decodedValue = remainder;
      } else {
        const scale = Math.pow(2, parameterUsed);
        if (quotient > Math.floor(MAX_SAFE_INTEGER_VALUE / scale)) {
          throw new InvalidArgumentError("Adaptive Rice decoded value out of range.");
        }
        decodedValue = quotient * scale + remainder;
        if (decodedValue > MAX_SAFE_INTEGER_VALUE) {
          throw new InvalidArgumentError("Adaptive Rice decoded value out of range.");
        }
      }
    }
    return new AdaptiveRiceInteger(decodedValue, parameterUsed);
  }

  /** Writes the adaptive Rice code to the output stream. */
  public writeTo(bitOutputStream: BitOutputStream): void {
    writeGammaWithRawRemainder(bitOutputStream, this.integralValue, this.parameter);
  }

  /** Compares this value with another AdaptiveRiceInteger or number. */
  public equals(other: unknown): boolean {
    if (this === other) return true;
    if (other === null || other === undefined) return false;
    if (other instanceof AdaptiveRiceInteger) return other.value() === this.value();
    if (typeof other === "number") return this.value() === other;
    return false;
  }

  /** Returns the decimal string representation of the value. */
  toString(): string {
    return String(this.integralValue);
  }
}
