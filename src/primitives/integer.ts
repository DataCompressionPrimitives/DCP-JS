import { InvalidArgumentError } from "../errors.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import type { BitStreamSerializable } from "../bit/codec.js";
import { EntropyUtil } from "../entropy/entropy_util.js";
import { SAFE_INTEGER_BITS, UnsignedInteger } from "./unsigned_integer.js";
import { Boolean } from "./boolean.js";

/** Signed sign-magnitude integer bit-stream primitive. */
export class Integer implements BitStreamSerializable<Integer> {
  private readonly unsignedInteger: UnsignedInteger;
  private readonly sizeInBits: number;
  private readonly isNegative: boolean;

  /**
   * Creates a signed integer. With one argument, creates zero with that width.
   * @param valueOrSize integral value, or size in bits when sizeInBits is omitted
   * @param sizeInBits total width including sign bit
   */
  constructor(valueOrSize: number, sizeInBits?: number) {
    let integralValue: number;
    let width: number;
    if (sizeInBits === undefined) {
      integralValue = 0;
      width = valueOrSize;
    } else {
      integralValue = valueOrSize;
      width = sizeInBits;
    }
    if (typeof integralValue !== "number" || integralValue !== integralValue
        || integralValue === Infinity || integralValue === -Infinity
        || Math.floor(integralValue) !== integralValue
        || Math.abs(integralValue) > 9007199254740991) {
      throw new InvalidArgumentError("Value must be a safe integer. Value: " + integralValue);
    }
    if (typeof width !== "number" || width !== width || Math.floor(width) !== width
        || width < 1 || width - 1 > SAFE_INTEGER_BITS) {
      throw new InvalidArgumentError(
          "Integer width must be in range 1-" + (SAFE_INTEGER_BITS + 1) + ". Width: " + width);
    }
    if (integralValue === 0) {
      integralValue = 0;
    }
    this.isNegative = integralValue < 0;
    const unsignedValue = this.isNegative ? -integralValue : integralValue;
    const unsignedWidth = width - 1;
    const neededSize = EntropyUtil.findSizeOfBitsToHold(unsignedValue);
    if (neededSize > unsignedWidth) {
      throw new InvalidArgumentError(
          "Size too small to Hold Value. NeededSize: " + neededSize
          + " SizeUnsigned: " + unsignedWidth);
    }
    this.sizeInBits = width;
    this.unsignedInteger = new UnsignedInteger(unsignedValue, unsignedWidth);
  }

  /** Returns the signed integral value. */
  public value(): number {
    const unsignedValue = this.unsignedInteger.value();
    return this.isNegative ? -unsignedValue : unsignedValue;
  }

  /** Returns the total width in bits, including the sign bit. */
  public getSizeInBits(): number {
    return this.sizeInBits;
  }

  /** Reads a sign bit and magnitude from the input stream. */
  public readFrom(bitInputStream: BitInputStream): Integer {
    const negative = bitInputStream.readBit().value();
    const readInteger = this.unsignedInteger.readFrom(bitInputStream);
    const unsignedValue = readInteger.value();
    const integralValue = negative ? -unsignedValue : unsignedValue;
    return new Integer(integralValue, readInteger.getSizeInBits() + 1);
  }

  /** Writes the sign bit followed by the magnitude to the output stream. */
  public writeTo(bitOutputStream: BitOutputStream): void {
    new Boolean(this.isNegative).writeTo(bitOutputStream);
    this.unsignedInteger.writeTo(bitOutputStream);
  }

  /** Compares this integer with another DCP Integer or number. */
  public equals(other: unknown): boolean {
    if (this === other) return true;
    if (other === null || other === undefined) return false;
    if (other instanceof Integer) return other.value() === this.value();
    if (typeof other === "number") return this.value() === other;
    return false;
  }

  /** Returns the decimal string representation of the value. */
  toString(): string {
    return String(this.value());
  }
}
