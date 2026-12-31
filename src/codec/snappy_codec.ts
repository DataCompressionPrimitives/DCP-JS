import { InvalidArgumentError } from "../errors.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import {
  checkedIntLength,
  readLittleEndian
} from "../bit/bit_stream_codec_support.js";
import { Lz77MatchFinder } from "./lz77_match_finder.js";
import { normalizeBytes } from "./codec_support.js";
import type { BitStreamCodec } from "../bit/codec.js";

const WINDOW_SIZE = 1 << 16;
const WINDOW_MASK = WINDOW_SIZE - 1;

/** Snappy block-format codec for byte streams. */
export class SnappyCodec implements BitStreamCodec<number | null> {
  /** Reports that this codec buffers its input while encoding. */
  public isBufferingCodec(): boolean {
    return true;
  }

  /** Encodes bytes as Snappy literal and copy elements. */
  public encodeTo(output: BitOutputStream, input: BitInputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "Snappy");
    const bytes = new Uint8Array(length);
    input.readBytes(bytes, 0, length);
    SnappyCodec.writeVarint(output, bytes.length);
    if (bytes.length === 0) return;
    const finder = new Lz77MatchFinder(bytes, 65535, 4, 256);
    let position = 0;
    let literalStart = 0;
    while (position < bytes.length) {
      const match = finder.findLongestMatch(position);
      finder.insert(position);
      if (match.found()) {
        SnappyCodec.emitLiteral(output, bytes, literalStart, position - literalStart);
        SnappyCodec.emitCopy(output, match.distance, match.length);
        for (let offset = 1; offset < match.length; offset++) {
          finder.insert(position + offset);
        }
        position += match.length;
        literalStart = position;
      } else {
        position++;
      }
    }
    SnappyCodec.emitLiteral(output, bytes, literalStart, bytes.length - literalStart);
  }

  /** Decodes Snappy literal and copy elements into the original bytes. */
  public decodeFrom(input: BitInputStream, output: BitOutputStream, _hint: number | null): void {
    const uncompressedLength = SnappyCodec.readVarint(input);
    if (uncompressedLength < 0 || uncompressedLength > 2147483647) {
      throw new InvalidArgumentError("Snappy length out of range. Length: " + uncompressedLength);
    }
    if (uncompressedLength === 0) return;
    const window = new Uint8Array(WINDOW_SIZE);
    let outputPosition = 0;
    while (outputPosition < uncompressedLength) {
      const tag = input.readByte() & 0xff;
      const type = tag & 3;
      if (type === 0) {
        const code = tag >>> 2;
        let literalLength = 0;
        if (code < 60) {
          literalLength = code + 1;
        } else {
          const lengthBytes = code - 59;
          let value = 0;
          for (let byteIter = 0; byteIter < lengthBytes; byteIter++) {
            value += (input.readByte() & 0xff) * Math.pow(256, byteIter);
          }
          literalLength = value + 1;
        }
        if (literalLength < 0 || literalLength > uncompressedLength - outputPosition) {
          throw new InvalidArgumentError("Snappy literal length out of range.");
        }
        for (let index = 0; index < literalLength; index++) {
          const value = input.readByte() & 0xff;
          output.writeByte(value);
          window[outputPosition & WINDOW_MASK] = value;
          outputPosition++;
        }
      } else {
        let length = 0;
        let offset = 0;
        if (type === 1) {
          length = 4 + ((tag >>> 2) & 0x7);
          offset = (((tag >>> 5) & 0x7) << 8) | (input.readByte() & 0xff);
        } else if (type === 2) {
          length = 1 + (tag >>> 2);
          offset = (input.readByte() & 0xff) | ((input.readByte() & 0xff) << 8);
        } else {
          length = 1 + (tag >>> 2);
          offset = readLittleEndian(input, 4);
        }
        if (offset < 1 || offset > outputPosition || offset > WINDOW_SIZE) {
          throw new InvalidArgumentError(
            "Snappy copy offset invalid. Offset: " + offset + " Position: " + outputPosition);
        }
        if (length > uncompressedLength - outputPosition) {
          throw new InvalidArgumentError("Snappy copy length exceeds output length.");
        }
        for (let index = 0; index < length; index++) {
          const value = window[(outputPosition - offset) & WINDOW_MASK];
          output.writeByte(value & 0xff);
          window[outputPosition & WINDOW_MASK] = value;
          outputPosition++;
        }
      }
    }
  }

  /** Encodes bytes, defaulting the length hint to the input length. */
  public encode(data: Uint8Array | number[] | string, hint?: number | null): Uint8Array {
    const bytes = normalizeBytes(data, "Data");
    const resolvedHint = hint === undefined || hint === null ? bytes.length : hint;
    const output = new ByteArrayBitOutputStream();
    this.encodeTo(output, new ByteArrayBitInputStream(bytes), resolvedHint);
    return output.toBytes();
  }

  /** Decodes a self-describing Snappy stream. */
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

  private static emitLiteral(output: BitOutputStream, input: Uint8Array, start: number, length: number): void {
    if (length <= 0) return;
    const lengthMinusOne = length - 1;
    if (lengthMinusOne < 60) {
      output.writeByte(lengthMinusOne << 2);
    } else {
      let lengthBytes = 1;
      if (lengthMinusOne <= 0xff) lengthBytes = 1;
      else if (lengthMinusOne <= 0xffff) lengthBytes = 2;
      else if (lengthMinusOne <= 0xffffff) lengthBytes = 3;
      else lengthBytes = 4;
      output.writeByte((59 + lengthBytes) << 2);
      for (let byteIter = 0; byteIter < lengthBytes; byteIter++) {
        output.writeByte((lengthMinusOne >>> (8 * byteIter)) & 0xff);
      }
    }
    output.writeBytes(input, start, length);
  }

  private static emitCopy(output: BitOutputStream, offset: number, length: number): void {
    let remaining = length;
    while (remaining > 0) {
      const chunkLength = Math.min(remaining, 64);
      output.writeByte(((chunkLength - 1) << 2) | 2);
      output.writeByte(offset & 0xff);
      output.writeByte((offset >>> 8) & 0xff);
      remaining -= chunkLength;
    }
  }

  private static writeVarint(output: BitOutputStream, value: number): void {
    let current = value;
    while ((current & ~0x7f) !== 0) {
      output.writeByte((current & 0x7f) | 0x80);
      current >>>= 7;
    }
    output.writeByte(current);
  }

  private static readVarint(input: BitInputStream): number {
    let value = 0;
    let shift = 0;
    for (;;) {
      const currentByte = input.readByte() & 0xff;
      value += (currentByte & 0x7f) * Math.pow(2, shift);
      if ((currentByte & 0x80) === 0) return value;
      shift += 7;
      if (shift > 35) {
        throw new InvalidArgumentError("Snappy varint too long.");
      }
    }
  }
}

export default SnappyCodec;
