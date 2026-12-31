import { InvalidArgumentError } from "../errors.js";
import { Bit } from "../bit/bit.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import type { BitStreamSerializable } from "../bit/codec.js";
import { UnsignedInteger } from "./unsigned_integer.js";

/** Variable-width unsigned integer using continuation buckets. */
export class VarUnsignedInteger implements BitStreamSerializable<VarUnsignedInteger> {
  private readonly unsignedValue: UnsignedInteger;
  private readonly sizeInBits: number;
  private readonly chunkSizeInBits: number;
  private readonly chunkValueBits: number;

  /**
   * Creates a variable-width unsigned integer.
   * @param value fixed-width unsigned value
   * @param chunkSizeInBits total chunk width including sentinel bit
   */
  constructor(value: UnsignedInteger, chunkSizeInBits: number) {
    if (value === null || value === undefined || !(value instanceof UnsignedInteger)) {
      throw new InvalidArgumentError("Value must be an UnsignedInteger.");
    }
    if (typeof chunkSizeInBits !== "number" || chunkSizeInBits !== chunkSizeInBits
        || Math.floor(chunkSizeInBits) !== chunkSizeInBits) {
      throw new InvalidArgumentError("ChunkSize must be an integer. ChunkSize: " + chunkSizeInBits);
    }
    const absoluteMinSizeInBits = 2;
    if (chunkSizeInBits < absoluteMinSizeInBits) {
      throw new InvalidArgumentError(
          "Given ChunkSize is Lesser than Absolute Minimum: " + absoluteMinSizeInBits
          + ". ChunkSize: " + chunkSizeInBits);
    }
    const optimumSizeInBits = 8;
    if (chunkSizeInBits < optimumSizeInBits) {
      throw new InvalidArgumentError(
          "Given ChunkSize is Lesser than Optimum: " + optimumSizeInBits
          + ". Consider Fixed Length. ChunkSize: " + chunkSizeInBits);
    }
    this.sizeInBits = value.getSizeInBits();
    if (chunkSizeInBits === this.sizeInBits) {
      throw new InvalidArgumentError(
          "Given ChunkSize is Equal to ValueSize: " + this.sizeInBits
          + ". Consider Fixed Length.");
    }
    if (chunkSizeInBits > this.sizeInBits) {
      throw new InvalidArgumentError(
          "Given ChunkSize is Greater Size: " + this.sizeInBits
          + ". ChunkSize: " + chunkSizeInBits);
    }
    this.chunkSizeInBits = chunkSizeInBits;
    this.chunkValueBits = chunkSizeInBits - 1;
    this.unsignedValue = value;
  }

  /** Returns the unsigned value as a JavaScript number. */
  public value(): number {
    return this.unsignedValue.value();
  }

  /** Reads a variable-width unsigned integer from the input stream. */
  public readFrom(bitInputStream: BitInputStream): VarUnsignedInteger {
    const numberOfChunks = Math.floor(this.sizeInBits / this.chunkValueBits);
    const leftOverBits = this.sizeInBits % this.chunkValueBits;
    const paddedBits = leftOverBits === 0 ? 0 : this.chunkValueBits - leftOverBits;
    const totalNumberOfChunks = numberOfChunks + (paddedBits > 0 ? 1 : 0);
    const totalNumberOfBits = totalNumberOfChunks * this.chunkValueBits;
    const totalBits: Bit[] = [];
    for (let index = 0; index < totalNumberOfBits; index++) {
      totalBits.push(Bit.FALSE);
    }

    let readBits = 0;
    let chunkIter = totalNumberOfChunks;
    while (chunkIter-- > 0) {
      const sentinelBit = bitInputStream.readBit();
      if (chunkIter === 0 && sentinelBit.value()) {
        throw new InvalidArgumentError(
            "Did not get End Sentinel in TotalChunks: " + totalNumberOfChunks
            + ". Size: " + this.sizeInBits);
      }
      const chunkBits = bitInputStream.readBits(this.chunkValueBits);
      for (let index = 0; index < chunkBits.length; index++) {
        totalBits[readBits++] = chunkBits[index];
      }
      if (!sentinelBit.value()) break;
    }

    const readIntegerBits: Bit[] = [];
    if (this.sizeInBits === readBits) {
      for (let index = 0; index < readBits; index++) {
        readIntegerBits.push(totalBits[index]);
      }
    } else if (readBits < this.sizeInBits) {
      const bitsToPadLeft = this.sizeInBits - readBits;
      for (let index = 0; index < bitsToPadLeft; index++) {
        readIntegerBits.push(Bit.FALSE);
      }
      for (let index = 0; index < readBits; index++) {
        readIntegerBits.push(totalBits[index]);
      }
    } else {
      const bitsToUnpad = readBits - this.sizeInBits;
      for (let index = bitsToUnpad; index < readBits; index++) {
        readIntegerBits.push(totalBits[index]);
      }
    }

    const unsignedInteger = new UnsignedInteger(readIntegerBits, this.sizeInBits);
    return new VarUnsignedInteger(unsignedInteger, this.chunkSizeInBits);
  }

  /** Writes the variable-width unsigned integer to the output stream. */
  public writeTo(bitOutputStream: BitOutputStream): void {
    const numberOfChunks = Math.floor(this.sizeInBits / this.chunkValueBits);
    const leftOverBits = this.sizeInBits % this.chunkValueBits;
    const paddedBits = leftOverBits === 0 ? 0 : this.chunkValueBits - leftOverBits;
    const totalNumberOfChunks = numberOfChunks + (paddedBits > 0 ? 1 : 0);
    const totalBits: Bit[] = [];
    if (paddedBits > 0) {
      for (let index = 0; index < paddedBits; index++) {
        totalBits.push(Bit.FALSE);
      }
    }
    const valueBits = this.unsignedValue.toBits();
    for (let index = 0; index < valueBits.length; index++) {
      totalBits.push(valueBits[index]);
    }

    for (let currentChunk = 0; currentChunk < totalNumberOfChunks; currentChunk++) {
      const nextChunk = currentChunk + 1;
      const startIndex = currentChunk * this.chunkValueBits;
      const endIndex = nextChunk * this.chunkValueBits;
      bitOutputStream.writeBit(Bit.valueOf(nextChunk < totalNumberOfChunks));
      for (let index = startIndex; index < endIndex; index++) {
        bitOutputStream.writeBit(totalBits[index]);
      }
    }
  }

  /** Compares this value with another VarUnsignedInteger or number. */
  public equals(other: unknown): boolean {
    if (this === other) return true;
    if (other === null || other === undefined) return false;
    if (other instanceof VarUnsignedInteger) return other.value() === this.value();
    if (typeof other === "number") return this.value() === other;
    return false;
  }

  /** Returns the decimal string representation of the value. */
  toString(): string {
    return String(this.value());
  }
}
