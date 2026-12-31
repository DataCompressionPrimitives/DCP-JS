import { InvalidArgumentError } from "../errors.js";
import { Bit } from "../bit/bit.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import type { BitStreamSerializable } from "../bit/codec.js";
import { requireNonNegativeSafeInteger } from "./golomb_util.js";

/** Unary-coded non-negative integer: n one-bits followed by a terminating zero bit. */
export class UnaryInteger implements BitStreamSerializable<UnaryInteger> {
  /** Upper bound guarding against accidental multi-gigabit unary expansion. */
  public static readonly MAXIMUM_REASONABLE_VALUE = 1048576;

  private readonly integralValue: number;

  /** Creates a unary integer with an optional non-negative value (default 0). */
  constructor(integralValue: number = 0) {
    requireNonNegativeSafeInteger(integralValue);
    if (integralValue > UnaryInteger.MAXIMUM_REASONABLE_VALUE) {
      throw new InvalidArgumentError(
          "Unary value exceeds reasonable limit " + UnaryInteger.MAXIMUM_REASONABLE_VALUE
          + ". Value: " + integralValue);
    }
    this.integralValue = integralValue;
  }

  /** Returns the integral value. */
  public value(): number {
    return this.integralValue;
  }

  /** Returns the encoded length in bits (value + 1). */
  public getSizeInBits(): number {
    return this.integralValue + 1;
  }

  /** Reads a unary-coded value from the input stream. */
  public readFrom(bitInputStream: BitInputStream): UnaryInteger {
    let count = 0;
    while (bitInputStream.readBit().value()) {
      count++;
      if (count > UnaryInteger.MAXIMUM_REASONABLE_VALUE) {
        throw new InvalidArgumentError(
            "Unary value exceeds reasonable limit " + UnaryInteger.MAXIMUM_REASONABLE_VALUE + ".");
      }
    }
    return new UnaryInteger(count);
  }

  /** Writes value one-bits followed by a zero bit. */
  public writeTo(bitOutputStream: BitOutputStream): void {
    for (let index = 0; index < this.integralValue; index++) {
      bitOutputStream.writeBit(Bit.TRUE);
    }
    bitOutputStream.writeBit(Bit.FALSE);
  }

  /** Compares this value with another UnaryInteger or number. */
  public equals(other: unknown): boolean {
    if (this === other) return true;
    if (other === null || other === undefined) return false;
    if (other instanceof UnaryInteger) return other.value() === this.value();
    if (typeof other === "number") return this.value() === other;
    return false;
  }

  /** Returns the decimal string representation of the value. */
  toString(): string {
    return String(this.integralValue);
  }
}
