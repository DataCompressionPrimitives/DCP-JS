import { Bit } from "../bit/bit.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { InvalidArgumentError } from "../errors.js";
import { BigUnsignedInteger, BigBits, bitsToUnsignedDecimal, parseUnsignedDecimalBits } from "./big_unsigned_integer.js";
import type { BitStreamSerializable } from "../bit/codec.js";

/** Arbitrary precision signed integer with a fixed bit width. */
export class BigInteger implements BitStreamSerializable<BigInteger> {
  private readonly isNegative: boolean;
  private readonly magnitude: BigUnsignedInteger;
  private readonly sizeInBits: number;

  /** Creates a signed value from a number/string or a size-only zero instance. */
  constructor(valueOrSize: number | string | BigUnsignedInteger, sizeInBits?: number) {
    if (sizeInBits === undefined && typeof valueOrSize === "number") {
      this.sizeInBits = valueOrSize;
      this.isNegative = false;
      this.magnitude = new BigUnsignedInteger(Math.max(0, valueOrSize - 1));
      if (this.sizeInBits < 1 || Math.floor(this.sizeInBits) !== this.sizeInBits) {
        throw new InvalidArgumentError("Size must be at least 1. Size: " + this.sizeInBits);
      }
      return;
    }
    const width = sizeInBits === undefined ? 0 : sizeInBits;
    if (Math.floor(width) !== width || width < 1) {
      throw new InvalidArgumentError("Size must be at least 1. Size: " + width);
    }
    let negative = false;
    let text: string;
    if (valueOrSize instanceof BigUnsignedInteger) {
      text = valueOrSize.value();
    } else if (typeof valueOrSize === "number") {
      if (Math.floor(valueOrSize) !== valueOrSize || !isFinite(valueOrSize)) {
        throw new InvalidArgumentError("Value must be an integer. Value: " + valueOrSize);
      }
      if (Math.abs(valueOrSize) > 9007199254740991) {
        throw new InvalidArgumentError("Value exceeds safe integer range; use a decimal string. Value: " + valueOrSize);
      }
      negative = valueOrSize < 0;
      text = String(negative ? -valueOrSize : valueOrSize);
    } else if (typeof valueOrSize === "string") {
      const raw = valueOrSize.replace(/^\+/, "");
      negative = raw.charAt(0) === "-";
      text = negative ? raw.slice(1) : raw;
    } else {
      throw new InvalidArgumentError("Unsupported value type.");
    }
    const bits = parseUnsignedDecimalBits(text);
    if (bits.length > width - 1) {
      throw new InvalidArgumentError("Value does not fit in given size. Value: " + valueOrSize + " Size: " + width);
    }
    this.isNegative = negative;
    this.magnitude = BigUnsignedInteger.fromBits(bits, width - 1);
    this.sizeInBits = width;
  }

  /** Returns the signed decimal string value. */
  public value(): string {
    const magnitude = this.magnitude.value();
    if (magnitude === "0") return "0";
    return this.isNegative ? "-" + magnitude : magnitude;
  }

  public toNumber(): number {
    const value = Number(this.value());
    if (Math.abs(value) > 9007199254740991) throw new InvalidArgumentError("Value exceeds safe integer range. Value: " + this.value());
    return value;
  }

  public getSizeInBits(): number { return this.sizeInBits; }
  public signum(): number { return this.magnitude.value() === "0" ? 0 : (this.isNegative ? -1 : 1); }
  public isNegativeValue(): boolean { return this.isNegative && this.magnitude.value() !== "0"; }
  public abs(): BigUnsignedInteger { return this.magnitude; }

  public readFrom(bitInputStream: BitInputStream): BigInteger {
    const negative = bitInputStream.readBit().value();
    const magnitude = new BigUnsignedInteger(this.sizeInBits - 1).readFrom(bitInputStream);
    return new BigInteger(negative && magnitude.value() !== "0" ? "-" + magnitude.value() : magnitude.value(), this.sizeInBits);
  }

  public writeTo(bitOutputStream: BitOutputStream): void {
    bitOutputStream.writeBit(this.isNegativeValue() ? Bit.TRUE : Bit.FALSE);
    this.magnitude.writeTo(bitOutputStream);
  }

  public equals(other: unknown): boolean {
    if (other instanceof BigInteger) return other.value() === this.value();
    if (typeof other === "number" || typeof other === "string") return String(other) === this.value();
    return false;
  }

  toString(): string { return this.value(); }
}

export { BigBits, bitsToUnsignedDecimal };
export default BigInteger;
