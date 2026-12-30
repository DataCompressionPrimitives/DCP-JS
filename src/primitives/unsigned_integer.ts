import { InvalidArgumentError } from "../errors.js";
import { Bit } from "../bit/bit.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import type { BitStreamSerializable } from "../bit/codec.js";

/** Number of safe integer bits available without BigInt. */
export const SAFE_INTEGER_BITS = 53;

/** Unsigned integer backed by a JavaScript number for widths up to 53 bits. */
export class UnsignedInteger implements BitStreamSerializable<UnsignedInteger> {
  private readonly sizeInBits: number;
  private readonly integralValue: number;

  constructor(valueOrSize: number | ArrayLike<Bit>, sizeInBits?: number) {
    if (typeof valueOrSize === "number" && sizeInBits === undefined) {
      this.sizeInBits = valueOrSize;
      this.integralValue = 0;
      this.validateWidth(this.sizeInBits);
      return;
    }
    if (typeof valueOrSize === "number") {
      const width = sizeInBits as number;
      this.validateWidth(width);
      if (valueOrSize < 0) {
        throw new InvalidArgumentError("Unsigned numbers cannot be negative. Value: " + valueOrSize);
      }
      const maximumValue = width >= SAFE_INTEGER_BITS ? Number.MAX_SAFE_INTEGER : Math.pow(2, width) - 1;
      if (valueOrSize > maximumValue || Math.floor(valueOrSize) !== valueOrSize) {
        throw new InvalidArgumentError("Value cannot be greater than Maximum: " + maximumValue + ". Value: " + valueOrSize);
      }
      this.sizeInBits = width;
      this.integralValue = valueOrSize;
      return;
    }
    const width = sizeInBits === undefined ? valueOrSize.length : sizeInBits;
    this.validateWidth(width);
    if (width > SAFE_INTEGER_BITS) {
      throw new InvalidArgumentError("Size cannot be greater than Maximum: " + SAFE_INTEGER_BITS + ". Size: " + width);
    }
    let value = 0;
    const limit = Math.min(valueOrSize.length, width);
    for (let index = 0; index < limit; index++) {
      value = value * 2 + valueOrSize[index].intValue();
    }
    this.sizeInBits = width;
    this.integralValue = value;
  }

  private validateWidth(width: number): void {
    if (Math.floor(width) !== width || width < 0 || width > SAFE_INTEGER_BITS) {
      throw new InvalidArgumentError("Unsigned integer width must be in range 0-" + SAFE_INTEGER_BITS + ". Width: " + width);
    }
  }

/** Provides the value operation. */
  public value(): number { return this.integralValue; }
/** Returns the size in bits value. */
  public getSizeInBits(): number { return this.sizeInBits; }

/** Converts the value to bits. */
  public toBits(): Bit[] {
    const bits: Bit[] = [];
    for (let index = this.sizeInBits - 1; index >= 0; index--) {
      const bitValue = Math.floor(this.integralValue / Math.pow(2, index)) % 2;
      bits.push(bitValue === 1 ? Bit.TRUE : Bit.FALSE);
    }
    return bits;
  }

/** Reads from from the input. */
  public readFrom(bitInputStream: BitInputStream): UnsignedInteger {
    return new UnsignedInteger(bitInputStream.readBits(this.sizeInBits), this.sizeInBits);
  }

/** Writes to to the output. */
  public writeTo(bitOutputStream: BitOutputStream): void {
    const bits = this.toBits();
    for (let index = 0; index < bits.length; index++) {
      bitOutputStream.writeBit(bits[index]);
    }
  }

/** Reports whether this value equals another value. */
  public equals(other: unknown): boolean {
    if (other instanceof UnsignedInteger) return other.value() === this.integralValue;
    if (typeof other === "number") return other === this.integralValue;
    return false;
  }

/** Reports whether the h code value is present or enabled. */
  public hashCode(): number { return this.integralValue | 0; }
  toString(): string { return String(this.integralValue); }
}
