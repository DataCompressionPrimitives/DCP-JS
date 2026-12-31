import { InvalidArgumentError } from "../errors.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import type { BitStreamSerializable } from "../bit/codec.js";
import { ZigZagUtil } from "../util/zig_zag_util.js";
import { MAX_SAFE_INTEGER_VALUE, requireNonNegativeSafeInteger } from "./golomb_util.js";

/** Protobuf/Thrift-style base-128 varint (7 data bits per byte, LSB group first). */
export class Base128Varint implements BitStreamSerializable<Base128Varint> {
  private readonly integralValue: number;
  private readonly signed: boolean;

  private constructor(value: number, signed: boolean) {
    this.integralValue = value;
    this.signed = signed;
  }

  /** Writes an unsigned varint for a non-negative safe integer. */
  public static writeUnsigned(output: BitOutputStream, value: number): void {
    if (output === null || output === undefined) {
      throw new InvalidArgumentError("BitOutputStream must not be null.");
    }
    requireNonNegativeSafeInteger(value);
    let remaining = value;
    while (remaining >= 128) {
      output.writeByte((remaining % 128) + 0x80);
      remaining = Math.floor(remaining / 128);
    }
    output.writeByte(remaining);
  }

  /** Reads an unsigned varint from the input stream. */
  public static readUnsigned(input: BitInputStream): number {
    if (input === null || input === undefined) {
      throw new InvalidArgumentError("BitInputStream must not be null.");
    }
    let result = 0;
    let shift = 0;
    while (shift <= 63) {
      const current = input.readByte() & 0xff;
      if (shift === 63) {
        if ((current & 0x7e) !== 0) {
          throw new InvalidArgumentError("Base-128 varint overflows 64 bits.");
        }
        if ((current & 1) !== 0) {
          throw new InvalidArgumentError("Base-128 varint exceeds safe integer range.");
        }
      } else {
        const part = current & 0x7f;
        if (part !== 0) {
          const scale = Math.pow(2, shift);
          if (shift >= 53 || part > Math.floor(MAX_SAFE_INTEGER_VALUE / scale)) {
            throw new InvalidArgumentError("Base-128 varint exceeds safe integer range.");
          }
          const addend = part * scale;
          if (result > MAX_SAFE_INTEGER_VALUE - addend) {
            throw new InvalidArgumentError("Base-128 varint exceeds safe integer range.");
          }
          result += addend;
        }
      }
      if ((current & 0x80) === 0) return result;
      shift += 7;
    }
    throw new InvalidArgumentError("Base-128 varint is too long.");
  }

  /** Writes a ZigZag-encoded signed varint. */
  public static writeSigned(output: BitOutputStream, value: number): void {
    if (typeof value !== "number" || value !== value || value === Infinity || value === -Infinity
        || Math.floor(value) !== value || Math.abs(value) > MAX_SAFE_INTEGER_VALUE) {
      throw new InvalidArgumentError("Value must be a safe integer. Value: " + value);
    }
    if (value > 0 && value > Math.floor(MAX_SAFE_INTEGER_VALUE / 2)) {
      throw new InvalidArgumentError("Signed value exceeds safe varint range. Value: " + value);
    }
    if (value < 0 && -value > Math.floor((MAX_SAFE_INTEGER_VALUE + 1) / 2)) {
      throw new InvalidArgumentError("Signed value exceeds safe varint range. Value: " + value);
    }
    const encoded = ZigZagUtil.zigzagEncode(value);
    if (encoded > MAX_SAFE_INTEGER_VALUE) {
      throw new InvalidArgumentError("Signed value exceeds safe varint range. Value: " + value);
    }
    Base128Varint.writeUnsigned(output, encoded);
  }

  /** Reads and decodes a ZigZag-encoded signed varint. */
  public static readSigned(input: BitInputStream): number {
    return ZigZagUtil.zigzagDecode(Base128Varint.readUnsigned(input));
  }

  /** Creates an unsigned varint wrapper for the given value. */
  public static ofUnsigned(value: number): Base128Varint {
    requireNonNegativeSafeInteger(value);
    return new Base128Varint(value, false);
  }

  /** Creates a signed varint wrapper for the given value. */
  public static ofSigned(value: number): Base128Varint {
    if (typeof value !== "number" || value !== value || value === Infinity || value === -Infinity
        || Math.floor(value) !== value || Math.abs(value) > MAX_SAFE_INTEGER_VALUE) {
      throw new InvalidArgumentError("Value must be a safe integer. Value: " + value);
    }
    return new Base128Varint(value, true);
  }

  /** Returns the stored value. */
  public value(): number {
    return this.integralValue;
  }

  /** Reports whether this varint uses signed ZigZag encoding. */
  public isSigned(): boolean {
    return this.signed;
  }

  /** Reads a varint using this instance's signedness. */
  public readFrom(input: BitInputStream): Base128Varint {
    return new Base128Varint(
        this.signed ? Base128Varint.readSigned(input) : Base128Varint.readUnsigned(input),
        this.signed);
  }

  /** Writes this varint using its signedness. */
  public writeTo(output: BitOutputStream): void {
    if (this.signed) {
      Base128Varint.writeSigned(output, this.integralValue);
    } else {
      Base128Varint.writeUnsigned(output, this.integralValue);
    }
  }
}
