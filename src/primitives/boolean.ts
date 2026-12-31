import { InvalidArgumentError } from "../errors.js";
import { Bit } from "../bit/bit.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import type { BitStreamSerializable } from "../bit/codec.js";

/** Bit-stream serializable boolean primitive. */
export class Boolean implements BitStreamSerializable<Boolean> {
  private readonly bitValue: boolean;

  /**
   * Creates a boolean from a boolean, a Bit, or (default) false.
   * @param valueOrBit boolean or Bit value
   */
  constructor(valueOrBit: boolean | Bit = false) {
    if (valueOrBit instanceof Bit) {
      this.bitValue = valueOrBit.value();
      return;
    }
    if (typeof valueOrBit === "boolean") {
      this.bitValue = valueOrBit;
      return;
    }
    throw new InvalidArgumentError("Value must be a boolean or Bit.");
  }

  /** Returns the boolean value. */
  public value(): boolean {
    return this.bitValue;
  }

  /** Reads a boolean bit from the input stream. */
  public readFrom(bitInputStream: BitInputStream): Boolean {
    return new Boolean(bitInputStream.readBit().value());
  }

  /** Writes the boolean as a single bit to the output stream. */
  public writeTo(bitOutputStream: BitOutputStream): void {
    bitOutputStream.writeBit(Bit.valueOf(this.bitValue));
  }

  /** Compares this boolean with another DCP Boolean, Bit, boolean, string, or number. */
  public equals(other: unknown): boolean {
    if (other === null || other === undefined) return false;
    if (this === other) return true;
    if (other instanceof Boolean) return this.bitValue === other.bitValue;
    if (other instanceof Bit) return this.bitValue === other.value();
    if (typeof other === "boolean") return this.bitValue === other;
    if (typeof other === "string" || typeof other === "number") {
      try {
        return Bit.valueOf(other).value() === this.bitValue;
      } catch (_error) {
        return false;
      }
    }
    return false;
  }

  /** Returns "true" or "false". */
  toString(): string {
    return String(this.bitValue);
  }
}
