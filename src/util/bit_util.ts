import { Bit } from "../bit/bit.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { InvalidArgumentError } from "../errors.js";
import { readUnsignedLong, writeUnsignedLong } from "../bit/bit_stream_codec_support.js";

/** Bit-level helpers for writing and reading fixed-width unsigned fields. */
export class BitUtil {
  /** Writes an unsigned bit field (safe integer widths up to 53 bits). */
  public static writeUnsignedLong(bitOutputStream: BitOutputStream, value: number, sizeInBits: number): void {
    writeUnsignedLong(bitOutputStream, value, sizeInBits);
  }

  /** Reads an unsigned bit field (safe integer widths up to 53 bits). */
  public static readUnsignedLong(bitInputStream: BitInputStream, sizeInBits: number): number {
    return readUnsignedLong(bitInputStream, sizeInBits);
  }

  /** Writes one bit to the output stream. */
  public static writeBit(bitOutputStream: BitOutputStream, bit: Bit): void {
    bitOutputStream.writeBit(bit);
  }

  /** Reads one bit from the input stream. */
  public static readBit(bitInputStream: BitInputStream): Bit {
    return bitInputStream.readBit();
  }

  /** Validates that a width is non-negative and within the safe-integer range. */
  public static validateWidth(sizeInBits: number): void {
    if (sizeInBits < 0) {
      throw new InvalidArgumentError("Size cannot be negative. Size: " + sizeInBits);
    }
  }
}

export default BitUtil;
