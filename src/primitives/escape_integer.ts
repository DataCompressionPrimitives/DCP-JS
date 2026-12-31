import { InvalidArgumentError } from "../errors.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import type { BitStreamSerializable } from "../bit/codec.js";
import {
  MAX_SAFE_INTEGER_VALUE,
  readUnsignedBits,
  requireNonNegativeSafeInteger,
  writeUnsignedBits
} from "./golomb_util.js";

/**
 * Escape coded non-negative integer using a sequence of fixed-width blocks.
 *
 * Each block except the last reserves the all-ones value as an escape marker and encodes the
 * remaining values inline. The last block uses all values and terminates the code.
 */
export class EscapeInteger implements BitStreamSerializable<EscapeInteger> {
  private readonly integralValue: number;
  private readonly blockBits: number[];

  /**
   * Creates an escape-coded integer.
   * @param integralValue non-negative value
   * @param blockBits one or more block widths (varargs or a single array)
   */
  constructor(integralValue: number, ...blockBits: Array<number | number[]>) {
    requireNonNegativeSafeInteger(integralValue);
    this.integralValue = integralValue;
    this.blockBits = EscapeInteger.normalizeBlocks(blockBits);
  }

  private static normalizeBlocks(blockBits: Array<number | number[]> | null | undefined): number[] {
    if (blockBits === null || blockBits === undefined || blockBits.length === 0) {
      throw new InvalidArgumentError("At least one block width is required.");
    }
    let source: Array<number | number[]>;
    if (blockBits.length === 1 && Array.isArray(blockBits[0])) {
      source = blockBits[0] as number[];
      if (source.length === 0) {
        throw new InvalidArgumentError("At least one block width is required.");
      }
    } else {
      source = blockBits;
    }
    const result: number[] = [];
    for (let index = 0; index < source.length; index++) {
      const bits = source[index] as number;
      if (typeof bits !== "number" || bits !== bits || Math.floor(bits) !== bits
          || bits < 1 || bits > 63) {
        throw new InvalidArgumentError(
            "Block width must be in range 1-63. Width: " + bits);
      }
      result.push(bits);
    }
    return result;
  }

  private static maximumValue(bits: number): number {
    return Math.pow(2, bits) - 1;
  }

  /** Returns the integral value. */
  public value(): number {
    return this.integralValue;
  }

  /** Returns a copy of the configured block widths. */
  public getBlockBits(): number[] {
    const result: number[] = [];
    for (let index = 0; index < this.blockBits.length; index++) {
      result.push(this.blockBits[index]);
    }
    return result;
  }

  /** Returns the encoded length of value for the configured block widths. */
  public static sizeInBitsForValue(
      value: number, ...blockBits: Array<number | number[]>): number {
    requireNonNegativeSafeInteger(value);
    const blocks = EscapeInteger.normalizeBlocks(blockBits);
    let remaining = value;
    let totalBits = 0;
    for (let blockIter = 0; blockIter < blocks.length; blockIter++) {
      const bits = blocks[blockIter];
      const maxValue = EscapeInteger.maximumValue(bits);
      const lastBlock = blockIter === blocks.length - 1;
      const maxData = lastBlock ? maxValue : maxValue - 1;
      totalBits += bits;
      if (remaining <= maxData) {
        return totalBits;
      }
      if (lastBlock) {
        throw new InvalidArgumentError("Value too large for configured Escape blocks.");
      }
      remaining -= maxValue;
    }
    throw new InvalidArgumentError("Value too large for configured Escape blocks.");
  }

  /** Returns the encoded length in bits. */
  public getSizeInBits(): number {
    return EscapeInteger.sizeInBitsForValue(this.integralValue, this.blockBits);
  }

  /** Reads an escape-coded value from the input stream. */
  public readFrom(bitInputStream: BitInputStream): EscapeInteger {
    let minimumValue = 0;
    for (let blockIter = 0; blockIter < this.blockBits.length; blockIter++) {
      const bits = this.blockBits[blockIter];
      const maxValue = EscapeInteger.maximumValue(bits);
      const lastBlock = blockIter === this.blockBits.length - 1;
      const chunk = readUnsignedBits(bitInputStream, bits);
      if (!lastBlock && chunk === maxValue) {
        if (minimumValue > MAX_SAFE_INTEGER_VALUE - maxValue) {
          throw new InvalidArgumentError("Escape decoded value out of range.");
        }
        minimumValue += maxValue;
        continue;
      }
      if (minimumValue > MAX_SAFE_INTEGER_VALUE - chunk) {
        throw new InvalidArgumentError("Escape decoded value out of range.");
      }
      const decodedValue = minimumValue + chunk;
      return new EscapeInteger(decodedValue, this.blockBits);
    }
    throw new InvalidArgumentError("Escape code did not terminate within configured blocks.");
  }

  /** Writes the escape code to the output stream. */
  public writeTo(bitOutputStream: BitOutputStream): void {
    let remaining = this.integralValue;
    for (let blockIter = 0; blockIter < this.blockBits.length; blockIter++) {
      const bits = this.blockBits[blockIter];
      const maxValue = EscapeInteger.maximumValue(bits);
      const lastBlock = blockIter === this.blockBits.length - 1;
      const maxData = lastBlock ? maxValue : maxValue - 1;
      if (remaining <= maxData) {
        writeUnsignedBits(bitOutputStream, remaining, bits);
        return;
      }
      writeUnsignedBits(bitOutputStream, maxValue, bits);
      remaining -= maxValue;
    }
    throw new InvalidArgumentError("Value too large for configured Escape blocks.");
  }

  /** Compares this value with another EscapeInteger or number. */
  public equals(other: unknown): boolean {
    if (this === other) return true;
    if (other === null || other === undefined) return false;
    if (other instanceof EscapeInteger) return other.value() === this.value();
    if (typeof other === "number") return this.value() === other;
    return false;
  }

  /** Returns the decimal string representation of the value. */
  toString(): string {
    return String(this.integralValue);
  }
}
