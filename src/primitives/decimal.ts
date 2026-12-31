import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { InvalidArgumentError } from "../errors.js";
import { Boolean as DCPBoolean } from "./boolean.js";
import { UnsignedInteger } from "./unsigned_integer.js";
import { BigUnsignedInteger } from "./big_unsigned_integer.js";
import type { BitStreamSerializable } from "../bit/codec.js";

/** IEEE-style floating point format descriptors. */
export class DecimalFormat {
  public readonly name: string;
  public readonly signBits: number;
  public readonly exponentBits: number;
  public readonly mantissaBits: number;
  public readonly exponentBias: number;

  constructor(name: string, signBits: number, exponentBits: number, mantissaBits: number) {
    this.name = name;
    this.signBits = signBits;
    this.exponentBits = exponentBits;
    this.mantissaBits = mantissaBits;
    this.exponentBias = Math.pow(2, exponentBits - 1) - 1;
  }

  public static readonly IEEE_754_HALF_16 = new DecimalFormat("IEEE_754_HALF_16", 1, 5, 10);
  public static readonly BFLOAT_16 = new DecimalFormat("BFLOAT_16", 1, 8, 7);
  public static readonly IEEE_754_FLOAT_32 = new DecimalFormat("IEEE_754_FLOAT_32", 1, 8, 23);
  public static readonly IEEE_754_DOUBLE_64 = new DecimalFormat("IEEE_754_DOUBLE_64", 1, 11, 52);
  public static readonly IEEE_754_QUADRUPLE_128 = new DecimalFormat("IEEE_754_QUADRUPLE_128", 1, 15, 112);
  public static readonly IEEE_754_OCTUPLE_256 = new DecimalFormat("IEEE_754_OCTUPLE_256", 1, 19, 236);

  toString(): string {
    return this.name + " SignBits: " + this.signBits + " ExponentBits: " + this.exponentBits +
      ", MantissaBits: " + this.mantissaBits;
  }
}

const buffer = new ArrayBuffer(8);
const view = new DataView(buffer);

/** Raw sign/exponent/mantissa representation of a decimal format. */
export class DecimalIntegral {
  public readonly isNegative: boolean;
  public readonly exponentValue: number;
  public readonly mantissaValue: number | string;
  public readonly format: DecimalFormat;

  constructor();
  constructor(doubleValue: number);
  constructor(isNegative: boolean, exponentValue: number, mantissaValue: number | string, format: DecimalFormat);
  constructor(isNegativeOrValue?: boolean | number, exponentValue?: number, mantissaValue?: number | string, format?: DecimalFormat) {
    if (typeof isNegativeOrValue === "boolean") {
      this.isNegative = isNegativeOrValue;
      this.exponentValue = exponentValue === undefined ? 0 : exponentValue;
      this.mantissaValue = mantissaValue === undefined ? 0 : mantissaValue;
      this.format = format === undefined ? DecimalFormat.IEEE_754_DOUBLE_64 : format;
      return;
    }
    const value = isNegativeOrValue === undefined ? 0 : isNegativeOrValue;
    view.setFloat64(0, value);
    const hi = view.getUint32(0);
    const lo = view.getUint32(4);
    this.isNegative = ((hi >>> 31) & 1) === 1;
    this.exponentValue = (hi >>> 20) & 0x7ff;
    this.mantissaValue = (hi & 0xfffff) * 4294967296 + lo;
    this.format = DecimalFormat.IEEE_754_DOUBLE_64;
  }

  public static fromFloat32(value: number): DecimalIntegral {
    view.setFloat32(0, value);
    const raw = view.getUint32(0);
    return new DecimalIntegral(((raw >>> 31) & 1) === 1, (raw >>> 23) & 0xff, raw & 0x7fffff, DecimalFormat.IEEE_754_FLOAT_32);
  }

  public static fromRawLong(raw: number, format: DecimalFormat): DecimalIntegral {
    const signMask = Math.pow(2, format.exponentBits + format.mantissaBits);
    const isNegative = (Math.floor(raw / signMask) % 2) === 1;
    const exponent = Math.floor(raw / Math.pow(2, format.mantissaBits)) % Math.pow(2, format.exponentBits);
    const mantissa = raw % Math.pow(2, format.mantissaBits);
    return new DecimalIntegral(isNegative, exponent, mantissa, format);
  }

  equals(other: unknown): boolean {
    if (!(other instanceof DecimalIntegral)) return false;
    return other.isNegative === this.isNegative && other.exponentValue === this.exponentValue &&
      other.mantissaValue === this.mantissaValue && other.format === this.format;
  }

  toString(): string {
    return "Sign: " + (this.isNegative ? "-" : "+") + " Exponent: " + this.exponentValue +
      " Mantissa: " + this.mantissaValue + " Format: " + this.format;
  }
}

function halfToDouble(negative: boolean, exponent: number, mantissa: number): number {
  let value: number;
  if (exponent === 0) value = mantissa === 0 ? 0 : (mantissa / 1024) * Math.pow(2, -14);
  else if (exponent === 31) value = mantissa === 0 ? Infinity : NaN;
  else value = (1 + mantissa / 1024) * Math.pow(2, exponent - 15);
  return negative ? -value : value;
}

function bfloatToDouble(negative: boolean, exponent: number, mantissa: number): number {
  let value: number;
  if (exponent === 0) value = mantissa === 0 ? 0 : (mantissa / 128) * Math.pow(2, -126);
  else if (exponent === 255) value = mantissa === 0 ? Infinity : NaN;
  else value = (1 + mantissa / 128) * Math.pow(2, exponent - 127);
  return negative ? -value : value;
}

/** Decoded floating point value with Java-like accessors. */
export class IntegralDecimal {
  private readonly decimalIntegral: DecimalIntegral;
  private readonly decimalValue: number | null;

  constructor(decimalIntegral?: DecimalIntegral) {
    this.decimalIntegral = decimalIntegral === undefined ? new DecimalIntegral(0.0) : decimalIntegral;
    const format = this.decimalIntegral.format;
    if (format === DecimalFormat.IEEE_754_DOUBLE_64) {
      this.decimalValue = IntegralDecimal.getDoubleValue(this.decimalIntegral);
    } else if (format === DecimalFormat.IEEE_754_FLOAT_32) {
      this.decimalValue = IntegralDecimal.getFloatValue(this.decimalIntegral);
    } else if (format === DecimalFormat.IEEE_754_HALF_16) {
      this.decimalValue = halfToDouble(this.decimalIntegral.isNegative, this.decimalIntegral.exponentValue, Number(this.decimalIntegral.mantissaValue));
    } else if (format === DecimalFormat.BFLOAT_16) {
      this.decimalValue = bfloatToDouble(this.decimalIntegral.isNegative, this.decimalIntegral.exponentValue, Number(this.decimalIntegral.mantissaValue));
    } else {
      this.decimalValue = null;
    }
  }

  public static getFloatValue(decimalIntegral: DecimalIntegral): number {
    const format = decimalIntegral.format;
    let raw = 0;
    if (decimalIntegral.isNegative) raw |= 1 << (format.mantissaBits + format.exponentBits);
    raw |= (decimalIntegral.exponentValue << format.mantissaBits) | Number(decimalIntegral.mantissaValue);
    view.setUint32(0, raw >>> 0);
    return view.getFloat32(0);
  }

  public static getDoubleValue(decimalIntegral: DecimalIntegral): number {
    const mantissa = Number(decimalIntegral.mantissaValue);
    const hi = ((decimalIntegral.isNegative ? 1 : 0) << 31) | (decimalIntegral.exponentValue << 20) | Math.floor(mantissa / 4294967296);
    const lo = mantissa % 4294967296;
    view.setUint32(0, hi >>> 0);
    view.setUint32(4, lo >>> 0);
    return view.getFloat64(0);
  }

  public value(): number | null { return this.decimalValue; }

  equals(other: unknown): boolean {
    if (this.decimalValue !== null) return this.decimalValue === other;
    return this.decimalIntegral.equals(other);
  }

  toString(): string {
    if (this.decimalValue !== null) return String(this.decimalValue);
    return this.decimalIntegral.toString();
  }
}

/** IEEE-754 floating-point bit-stream primitive with explicit formats. */
export class Decimal implements BitStreamSerializable<Decimal> {
  private readonly decimalIntegral: DecimalIntegral;

  constructor(value?: DecimalIntegral | number) {
    if (value instanceof DecimalIntegral) this.decimalIntegral = value;
    else if (value === undefined) this.decimalIntegral = new DecimalIntegral(0.0);
    else if (typeof value === "number") this.decimalIntegral = new DecimalIntegral(value);
    else throw new InvalidArgumentError("Unsupported Numeric Object Type.");
  }

  public getFormat(): DecimalFormat { return this.decimalIntegral.format; }
  public getDecimalIntegral(): DecimalIntegral { return this.decimalIntegral; }

  public doubleValue(): number {
    const value = new IntegralDecimal(this.decimalIntegral).value();
    if (value !== null) return value;
    throw new InvalidArgumentError("Decoded decimal format does not have a double value.");
  }

  public readFrom(bitInputStream: BitInputStream): Decimal {
    const format = this.decimalIntegral.format;
    const isNegative = new DCPBoolean().readFrom(bitInputStream).value();
    const exponentValue = new UnsignedInteger(format.exponentBits).readFrom(bitInputStream).value();
    let mantissaValue: number | string;
    if (format.mantissaBits <= 53) {
      mantissaValue = new UnsignedInteger(format.mantissaBits).readFrom(bitInputStream).value();
    } else {
      mantissaValue = new BigUnsignedInteger(format.mantissaBits).readFrom(bitInputStream).value();
    }
    return new Decimal(new DecimalIntegral(isNegative, exponentValue, mantissaValue, format));
  }

  public writeTo(bitOutputStream: BitOutputStream): void {
    const format = this.decimalIntegral.format;
    new DCPBoolean(this.decimalIntegral.isNegative).writeTo(bitOutputStream);
    new UnsignedInteger(this.decimalIntegral.exponentValue, format.exponentBits).writeTo(bitOutputStream);
    if (format.mantissaBits <= 53) {
      new UnsignedInteger(Number(this.decimalIntegral.mantissaValue), format.mantissaBits).writeTo(bitOutputStream);
    } else {
      new BigUnsignedInteger(String(this.decimalIntegral.mantissaValue), format.mantissaBits).writeTo(bitOutputStream);
    }
  }

  public equals(other: unknown): boolean {
    return new IntegralDecimal(this.decimalIntegral).equals(other);
  }

  toString(): string {
    return new IntegralDecimal(this.decimalIntegral).toString();
  }
}

export default Decimal;
