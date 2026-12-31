import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { InvalidArgumentError } from "../errors.js";
import { BigInteger } from "./big_integer.js";
import { parseUnsignedDecimalBits } from "./big_unsigned_integer.js";
import type { BitStreamSerializable } from "../bit/codec.js";

interface DecimalParts { unscaled: string; scale: number; }

function parseDecimalParts(value: string): DecimalParts {
  let text = value.trim();
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)) {
    throw new InvalidArgumentError("Invalid decimal value: " + value);
  }
  let negative = false;
  if (text.charAt(0) === "-" || text.charAt(0) === "+") {
    negative = text.charAt(0) === "-";
    text = text.slice(1);
  }
  let exponent = 0;
  const expIndex = Math.max(text.indexOf("e"), text.indexOf("E"));
  if (expIndex >= 0) {
    exponent = Number(text.slice(expIndex + 1));
    text = text.slice(0, expIndex);
  }
  let scale = 0;
  const dotIndex = text.indexOf(".");
  if (dotIndex >= 0) {
    scale = text.length - dotIndex - 1;
    text = text.slice(0, dotIndex) + text.slice(dotIndex + 1);
  }
  scale -= exponent;
  text = text.replace(/^0+/, "") || "0";
  if (text === "0") negative = false;
  return { unscaled: (negative ? "-" : "") + text, scale };
}

function partsFromUnscaledScale(unscaled: string, scale: number): DecimalParts {
  return { unscaled: unscaled === "-0" ? "0" : unscaled, scale };
}

export function decimalToPlainString(unscaled: string, scale: number): string {
  const negative = unscaled.charAt(0) === "-";
  const digits = negative ? unscaled.slice(1) : unscaled;
  let result: string;
  if (scale <= 0) {
    result = digits + Array(1 - scale).join("0");
  } else if (digits.length > scale) {
    result = digits.slice(0, digits.length - scale) + "." + digits.slice(digits.length - scale);
  } else {
    result = "0." + Array(scale - digits.length + 1).join("0") + digits;
  }
  return (negative ? "-" : "") + result;
}

/** Arbitrary precision decimal with fixed-width signed serialization. */
export class BigDecimal implements BitStreamSerializable<BigDecimal> {
  private readonly unscaled: string;
  private readonly decimalScale: number;
  private readonly valueBits: number;
  private readonly scaleBits: number;

  /** Creates a decimal from a string/number/parts and fixed bit widths. */
  constructor(valueOrValueBits: string | number | { unscaledValue: string; scale: number } | BigDecimal, valueBits?: number, scaleBits?: number) {
    const argCount = arguments.length;
    if (argCount === 2 && typeof valueOrValueBits === "number" && typeof valueBits === "number") {
      this.unscaled = "0";
      this.decimalScale = 0;
      this.valueBits = valueOrValueBits;
      this.scaleBits = valueBits;
    } else {
      if (typeof valueOrValueBits === "number") throw new InvalidArgumentError("Unsupported decimal value.");
      let parsed: DecimalParts;
      if (valueOrValueBits instanceof BigDecimal) {
        parsed = { unscaled: valueOrValueBits.unscaledValue(), scale: valueOrValueBits.scale() };
        if (valueBits === undefined && scaleBits === undefined) {
          valueBits = valueOrValueBits.getValueBits();
          scaleBits = valueOrValueBits.getScaleBits();
        }
      } else if (typeof valueOrValueBits === "string") {
        parsed = parseDecimalParts(valueOrValueBits);
      } else if (valueOrValueBits && typeof valueOrValueBits === "object" && typeof valueOrValueBits.unscaledValue === "string") {
        parsed = partsFromUnscaledScale(valueOrValueBits.unscaledValue, valueOrValueBits.scale);
      } else {
        throw new InvalidArgumentError("Value must not be null.");
      }
      this.valueBits = valueBits === undefined ? 0 : valueBits;
      this.scaleBits = scaleBits === undefined ? 0 : scaleBits;
      this.unscaled = parsed.unscaled;
      this.decimalScale = parsed.scale;
    }
    if (this.valueBits < 1) throw new InvalidArgumentError("Value size must be at least 1. Size: " + this.valueBits);
    if (this.scaleBits < 1) throw new InvalidArgumentError("Scale size must be at least 1. Size: " + this.scaleBits);
    new BigInteger(this.unscaled, this.valueBits);
    if (Math.floor(this.decimalScale) !== this.decimalScale || Math.abs(this.decimalScale) > 9007199254740991) {
      throw new InvalidArgumentError("Scale must be an integer. Scale: " + this.decimalScale);
    }
    const scaleBitsNeeded = parseUnsignedDecimalBits(String(Math.abs(this.decimalScale))).length;
    if (scaleBitsNeeded > this.scaleBits - 1) {
      throw new InvalidArgumentError("Scale does not fit in given size. Scale: " + this.decimalScale + " Size: " + this.scaleBits);
    }
  }

  public static fromParts(unscaled: string, scale: number, valueBits: number, scaleBits: number): BigDecimal {
    return new BigDecimal({ unscaledValue: unscaled, scale }, valueBits, scaleBits);
  }

  /** Returns the unscaled integer value as a decimal string. */
  public unscaledValue(): string { return this.unscaled; }
  /** Returns the decimal scale (digits to the right of the decimal point). */
  public scale(): number { return this.decimalScale; }
  /** Returns the value inside a small mutable holder with Java-like helpers. */
  public value(): { unscaledValue: () => string; scale: () => number; toPlainString: () => string; toString: () => string } {
    const self = this;
    return {
      unscaledValue: function () { return self.unscaled; },
      scale: function () { return self.decimalScale; },
      toPlainString: function () { return decimalToPlainString(self.unscaled, self.decimalScale); },
      toString: function () { return decimalToPlainString(self.unscaled, self.decimalScale); }
    };
  }
  public getValueBits(): number { return this.valueBits; }
  public getScaleBits(): number { return this.scaleBits; }
  public getSizeInBits(): number { return this.valueBits + this.scaleBits; }

  public readFrom(bitInputStream: BitInputStream): BigDecimal {
    const unscaled = new BigInteger(this.valueBits).readFrom(bitInputStream).value();
    const scale = new BigInteger(this.scaleBits).readFrom(bitInputStream).value();
    const scaleNumber = Number(scale);
    if (scaleNumber < -2147483648 || scaleNumber > 2147483647) {
      throw new InvalidArgumentError("Decoded scale out of range. Scale: " + scale);
    }
    return new BigDecimal({ unscaledValue: unscaled, scale: scaleNumber }, this.valueBits, this.scaleBits);
  }

  public writeTo(bitOutputStream: BitOutputStream): void {
    new BigInteger(this.unscaled, this.valueBits).writeTo(bitOutputStream);
    new BigInteger(this.decimalScale, this.scaleBits).writeTo(bitOutputStream);
  }

  public equals(other: unknown): boolean {
    if (other instanceof BigDecimal) {
      return other.unscaled === this.unscaled && other.decimalScale === this.decimalScale;
    }
    if (typeof other === "string") return this.toString() === other;
    return false;
  }

  toString(): string { return decimalToPlainString(this.unscaled, this.decimalScale); }
}

export default BigDecimal;
