import {
  checkedIntLength,
  readBytes,
  readUnsigned,
  writeBytes,
  writeUnsigned
} from "../bit/bit_stream_codec_support.js";
import { InvalidArgumentError } from "../errors.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { normalizeBytes } from "./huffman_codec.js";
import type { BitStreamCodec } from "../bit/codec.js";

/** Result of a forward Burrows-Wheeler transform. */
export class BurrowsWheelerResult {
  public readonly lastColumn: Uint8Array;
  public readonly primaryIndex: number;

  /** Creates a transform result. */
  constructor(lastColumn: Uint8Array, primaryIndex: number) {
    this.lastColumn = lastColumn;
    this.primaryIndex = primaryIndex;
  }
}

/** Burrows-Wheeler transform codec for byte arrays using cyclic rotations. */
export class BurrowsWheelerCodec implements BitStreamCodec<number | null> {
  /** Creates a Burrows-Wheeler codec. */
  constructor() {}

  /** Reports that this codec buffers its input while encoding. */
  public isBufferingCodec(): boolean {
    return true;
  }

  /** Encodes the hinted number of bytes as a primary index and last column. */
  public encodeTo(output: BitOutputStream, input: BitInputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "BWT");
    const bytes = readBytes(input, length);
    const result = BurrowsWheelerCodec.forward(bytes);
    writeUnsigned(output, result.primaryIndex, 32);
    writeBytes(output, result.lastColumn);
  }

  /** Decodes the hinted number of bytes from a BWT payload. */
  public decodeFrom(input: BitInputStream, output: BitOutputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "BWT");
    const primaryIndex = readUnsigned(input, 32);
    const lastColumn = readBytes(input, length);
    const decoded = BurrowsWheelerCodec.inverse(lastColumn, primaryIndex);
    writeBytes(output, decoded);
  }

  /** Encodes bytes, defaulting the length hint to the input length. */
  public encode(data: Uint8Array | number[] | string, hint?: number | null): Uint8Array {
    const bytes = normalizeBytes(data, "Data");
    const resolvedHint = hint === undefined || hint === null ? bytes.length : hint;
    const output = new ByteArrayBitOutputStream();
    this.encodeTo(output, new ByteArrayBitInputStream(bytes), resolvedHint);
    return output.toBytes();
  }

  /** Decodes bytes of the hinted original length. */
  public decode(data: Uint8Array | number[] | string, hint?: number | null): Uint8Array {
    const bytes = normalizeBytes(data, "Encoded data");
    const output = new ByteArrayBitOutputStream();
    this.decodeFrom(
      new ByteArrayBitInputStream(bytes),
      output,
      hint === undefined ? null : hint
    );
    return output.toBytes();
  }

  /** Applies the forward Burrows-Wheeler transform to a byte array. */
  public static forward(input: Uint8Array): BurrowsWheelerResult {
    if (input === null || input === undefined) {
      throw new InvalidArgumentError("Input must not be null.");
    }
    const length = input.length;
    if (length === 0) {
      return new BurrowsWheelerResult(new Uint8Array(0), 0);
    }
    const order = BurrowsWheelerCodec.sortedRotationStarts(input);
    const lastColumn = new Uint8Array(length);
    let primaryIndex = 0;
    for (let row = 0; row < length; row++) {
      const start = order[row];
      lastColumn[row] = input[(start + length - 1) % length];
      if (start === 0) primaryIndex = row;
    }
    return new BurrowsWheelerResult(lastColumn, primaryIndex);
  }

  /** Applies the inverse Burrows-Wheeler transform to a last column. */
  public static inverse(lastColumn: Uint8Array, primaryIndex: number): Uint8Array {
    if (lastColumn === null || lastColumn === undefined) {
      throw new InvalidArgumentError("Last column must not be null.");
    }
    const length = lastColumn.length;
    if (length === 0) {
      return new Uint8Array(0);
    }
    if (primaryIndex < 0 || primaryIndex >= length) {
      throw new InvalidArgumentError(
        "Primary index out of range. Index: " + primaryIndex + " Length: " + length
      );
    }
    const counts: number[] = [];
    for (let symbol = 0; symbol < 256; symbol++) counts.push(0);
    for (let index = 0; index < length; index++) {
      counts[lastColumn[index] & 0xff]++;
    }
    const starts: number[] = [];
    let cumulative = 0;
    for (let symbol = 0; symbol < 256; symbol++) {
      starts.push(cumulative);
      cumulative += counts[symbol];
    }
    const nextRow: number[] = [];
    for (let index = 0; index < length; index++) nextRow.push(0);
    const occurrences: number[] = [];
    for (let symbol = 0; symbol < 256; symbol++) occurrences.push(0);
    for (let row = 0; row < length; row++) {
      const symbol = lastColumn[row] & 0xff;
      nextRow[row] = starts[symbol] + occurrences[symbol];
      occurrences[symbol]++;
    }
    const result = new Uint8Array(length);
    let row = primaryIndex;
    for (let position = length - 1; position >= 0; position--) {
      result[position] = lastColumn[row];
      row = nextRow[row];
    }
    return result;
  }

  private static sortedRotationStarts(input: Uint8Array): number[] {
    const length = input.length;
    const order: number[] = [];
    const classes: number[] = [];
    for (let index = 0; index < length; index++) {
      order.push(0);
      classes.push(0);
    }
    const countLength = Math.max(256, length);
    const counts: number[] = [];
    for (let index = 0; index < countLength; index++) counts.push(0);
    for (let index = 0; index < length; index++) {
      counts[input[index] & 0xff]++;
    }
    for (let symbol = 1; symbol < 256; symbol++) {
      counts[symbol] += counts[symbol - 1];
    }
    for (let index = length - 1; index >= 0; index--) {
      const symbol = input[index] & 0xff;
      counts[symbol]--;
      order[counts[symbol]] = index;
    }
    let classCount = 1;
    classes[order[0]] = 0;
    for (let index = 1; index < length; index++) {
      if ((input[order[index]] & 0xff) !== (input[order[index - 1]] & 0xff)) {
        classCount++;
      }
      classes[order[index]] = classCount - 1;
    }
    let shift = 1;
    while (shift < length && classCount < length) {
      const newOrder: number[] = [];
      for (let index = 0; index < length; index++) {
        let shifted = order[index] - shift;
        if (shifted < 0) shifted += length;
        newOrder.push(shifted);
      }
      const classCounts: number[] = [];
      for (let index = 0; index < classCount; index++) classCounts.push(0);
      for (let index = 0; index < length; index++) {
        classCounts[classes[newOrder[index]]]++;
      }
      for (let index = 1; index < classCount; index++) {
        classCounts[index] += classCounts[index - 1];
      }
      for (let index = length - 1; index >= 0; index--) {
        const start = newOrder[index];
        const clazz = classes[start];
        classCounts[clazz]--;
        order[classCounts[clazz]] = start;
      }
      const newClasses: number[] = [];
      for (let index = 0; index < length; index++) newClasses.push(0);
      let newClassCount = 1;
      newClasses[order[0]] = 0;
      for (let index = 1; index < length; index++) {
        const current = order[index];
        const previous = order[index - 1];
        const currentPair1 = classes[current];
        const currentPair2 = classes[(current + shift) % length];
        const previousPair1 = classes[previous];
        const previousPair2 = classes[(previous + shift) % length];
        if (
          currentPair1 !== previousPair1 ||
          currentPair2 !== previousPair2
        ) {
          newClassCount++;
        }
        newClasses[current] = newClassCount - 1;
      }
      for (let index = 0; index < length; index++) classes[index] = newClasses[index];
      classCount = newClassCount;
      shift *= 2;
    }
    return order;
  }
}

export default BurrowsWheelerCodec;
