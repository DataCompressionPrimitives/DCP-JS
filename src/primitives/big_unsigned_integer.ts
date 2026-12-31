import { Bit } from "../bit/bit.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { InvalidArgumentError } from "../errors.js";
import type { BitStreamSerializable } from "../bit/codec.js";

/** Pure-JS unsigned bits stored little-endian, used for arbitrary precision values. */
export type BigBits = number[];

export function parseUnsignedDecimalBits(text: string): BigBits {
  if (!/^[0-9]+$/.test(text)) throw new InvalidArgumentError("Invalid unsigned integer: " + text);
  let bits: BigBits = [];
  for (let index = 0; index < text.length; index++) {
    let carry = text.charCodeAt(index) - 48;
    for (let bitIndex = 0; bitIndex < bits.length; bitIndex++) {
      const value = bits[bitIndex] * 10 + carry;
      bits[bitIndex] = value & 1;
      carry = Math.floor(value / 2);
    }
    while (carry > 0) {
      bits.push(carry & 1);
      carry = Math.floor(carry / 2);
    }
  }
  while (bits.length > 0 && bits[bits.length - 1] === 0) bits.pop();
  return bits;
}

export function bitsToUnsignedDecimal(bits: BigBits): string {
  let digits: number[] = [0];
  for (let bitIndex = bits.length - 1; bitIndex >= 0; bitIndex--) {
    let carry = bits[bitIndex];
    for (let digitIndex = 0; digitIndex < digits.length; digitIndex++) {
      const value = digits[digitIndex] * 2 + carry;
      digits[digitIndex] = value % 10;
      carry = Math.floor(value / 10);
    }
    while (carry > 0) {
      digits.push(carry % 10);
      carry = Math.floor(carry / 10);
    }
  }
  let output = "";
  for (let index = digits.length - 1; index >= 0; index--) output += String(digits[index]);
  output = output.replace(/^0+/, "") || "0";
  return output;
}

export function bitLengthOfBits(bits: BigBits): number {
  return bits.length;
}

function normalizeValue(value: number | string | BigUnsignedInteger): { negative: boolean; magnitude: BigBits } {
  if (value instanceof BigUnsignedInteger) {
    return { negative: false, magnitude: value.toBits() };
  }
  if (typeof value === "number") {
    if (Math.floor(value) !== value || !isFinite(value)) {
      throw new InvalidArgumentError("Value must be an integer. Value: " + value);
    }
    if (value < 0) throw new InvalidArgumentError("Unsigned numbers cannot be negative. Value: " + value);
    if (value > 9007199254740991) {
      throw new InvalidArgumentError("Value exceeds safe integer range; use a decimal string. Value: " + value);
    }
    return { negative: false, magnitude: parseUnsignedDecimalBits(String(value)) };
  }
  if (typeof value === "string") {
    const negative = value.charAt(0) === "-";
    const text = negative ? value.slice(1) : value;
    if (negative) throw new InvalidArgumentError("Unsigned numbers cannot be negative. Value: " + value);
    return { negative: false, magnitude: parseUnsignedDecimalBits(text) };
  }
  throw new InvalidArgumentError("Unsupported value type.");
}

/** Arbitrary precision unsigned integer with a fixed bit width. */
export class BigUnsignedInteger implements BitStreamSerializable<BigUnsignedInteger> {
  private readonly magnitude: BigBits;
  private readonly sizeInBits: number;

  /** Creates an unsigned value from a number/string or a size-only zero instance. */
  constructor(valueOrSize: number | string | BigUnsignedInteger, sizeInBits?: number) {
    if (sizeInBits === undefined && typeof valueOrSize === "number") {
      this.magnitude = [];
      this.sizeInBits = valueOrSize;
      this.validate(this.sizeInBits);
      return;
    }
    const width = sizeInBits === undefined ? 0 : sizeInBits;
    this.validate(width);
    const normalized = normalizeValue(valueOrSize as number | string | BigUnsignedInteger);
    if (normalized.magnitude.length > width) {
      throw new InvalidArgumentError("Value does not fit in given size. Value: " + bitsToUnsignedDecimal(normalized.magnitude) + " Size: " + width);
    }
    this.magnitude = normalized.magnitude;
    this.sizeInBits = width;
  }

  private validate(width: number): void {
    if (Math.floor(width) !== width || width < 0) {
      throw new InvalidArgumentError("Size cannot be negative. Size: " + width);
    }
  }

  /** Returns an instance from raw bit storage. */
  public static fromBits(bits: BigBits, sizeInBits: number): BigUnsignedInteger {
    const value = new BigUnsignedInteger(sizeInBits);
    if (bits.length > sizeInBits) throw new InvalidArgumentError("Value does not fit in given size.");
    (value as unknown as { magnitude: BigBits }).magnitude = bits.slice();
    return value;
  }

  /** Returns the canonical decimal string value. */
  public value(): string { return bitsToUnsignedDecimal(this.magnitude); }
  /** Returns the integer value when it fits safely in a JavaScript number. */
  public toNumber(): number {
    const text = this.value();
    const result = Number(text);
    if (result > 9007199254740991) throw new InvalidArgumentError("Value exceeds safe integer range. Value: " + text);
    return result;
  }
  public toBits(): BigBits { return this.magnitude.slice(); }
  public bitLength(): number { return this.magnitude.length; }
  public getSizeInBits(): number { return this.sizeInBits; }
  public testBit(index: number): boolean {
    if (index < 0) return false;
    return (this.magnitude[index] || 0) === 1;
  }

  public readFrom(bitInputStream: BitInputStream): BigUnsignedInteger {
    const bits: BigBits = [];
    for (let bitIter = 0; bitIter < this.sizeInBits; bitIter++) bits.push(bitInputStream.readBit().intValue());
    let result: BigUnsignedInteger = new BigUnsignedInteger(this.sizeInBits);
    result.magnitude.length = 0;
    for (let index = bits.length - 1; index >= 0; index--) result.magnitude.push(bits[index]);
    while (result.magnitude.length > 0 && result.magnitude[result.magnitude.length - 1] === 0) result.magnitude.pop();
    return result;
  }

  public writeTo(bitOutputStream: BitOutputStream): void {
    for (let bitIter = this.sizeInBits - 1; bitIter >= 0; bitIter--) {
      bitOutputStream.writeBit(this.testBit(bitIter) ? Bit.TRUE : Bit.FALSE);
    }
  }

  public equals(other: unknown): boolean {
    if (other instanceof BigUnsignedInteger) return other.value() === this.value();
    if (typeof other === "number" || typeof other === "string") return other.toString() === this.value();
    return false;
  }

  toString(): string { return this.value(); }
}

export default BigUnsignedInteger;
