import { Bit } from "../bit/bit.js";
import { BITS_IN_A_BYTE } from "../constants.js";
import { InvalidArgumentError } from "../errors.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { checkedIntLength, readBytes } from "../bit/bit_stream_codec_support.js";
import { UnsignedInteger } from "../primitives/unsigned_integer.js";
import { Lz77MatchFinder } from "./lz77_match_finder.js";
import { normalizeBytes, requireNonNegativeIntegerHint } from "./codec_support.js";
import type { BitStreamCodec } from "../bit/codec.js";

const WINDOW_BITS = 16;
const WINDOW_SIZE = 1 << WINDOW_BITS;
const MAXIMUM_DISTANCE = WINDOW_SIZE - 1;
const MINIMUM_MATCH = 3;
const MATCH_LENGTH_BITS = 8;
const MAXIMUM_MATCH = MINIMUM_MATCH + (1 << MATCH_LENGTH_BITS) - 1;

/** Lightweight Brotli-style LZ77 codec for byte streams. */
export class BrotliCodec implements BitStreamCodec<number | null> {
  /** Reports that this codec buffers its input while encoding. */
  public isBufferingCodec(): boolean {
    return true;
  }

  /** Encodes bytes into literal and backward-match tokens. */
  public encodeTo(output: BitOutputStream, input: BitInputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "Brotli");
    if (length === 0) return;
    const bytes = readBytes(input, length);
    const finder = new Lz77MatchFinder(bytes, MAXIMUM_DISTANCE, MINIMUM_MATCH, MAXIMUM_MATCH);
    let position = 0;
    while (position < bytes.length) {
      const match = finder.findLongestMatch(position);
      if (match.found()) {
        output.writeBit(Bit.TRUE);
        new UnsignedInteger(match.distance, WINDOW_BITS).writeTo(output);
        new UnsignedInteger(match.length - MINIMUM_MATCH, MATCH_LENGTH_BITS).writeTo(output);
        for (let offset = 0; offset < match.length; offset++) {
          finder.insert(position + offset);
        }
        position += match.length;
      } else {
        output.writeBit(Bit.FALSE);
        new UnsignedInteger(bytes[position] & 0xff, BITS_IN_A_BYTE).writeTo(output);
        finder.insert(position);
        position++;
      }
    }
  }

  /** Decodes literal and backward-match tokens using a sliding window. */
  public decodeFrom(input: BitInputStream, output: BitOutputStream, hint: number | null): void {
    const length = requireNonNegativeIntegerHint(hint, "Brotli");
    const window = new Uint8Array(WINDOW_SIZE);
    let outputPosition = 0;
    while (outputPosition < length) {
      const isMatch = input.readBit().value();
      if (!isMatch) {
        const literal = new UnsignedInteger(BITS_IN_A_BYTE).readFrom(input).value();
        window[outputPosition % WINDOW_SIZE] = literal;
        output.writeByte(literal);
        outputPosition++;
      } else {
        const distance = new UnsignedInteger(WINDOW_BITS).readFrom(input).value();
        const matchLength = new UnsignedInteger(MATCH_LENGTH_BITS).readFrom(input).value() + MINIMUM_MATCH;
        if (distance < 1 || distance > outputPosition) {
          throw new InvalidArgumentError(
            "Invalid Brotli distance. Distance: " + distance + " Position: " + outputPosition);
        }
        if (outputPosition + matchLength > length) {
          throw new InvalidArgumentError("Brotli match exceeds declared output length.");
        }
        for (let offset = 0; offset < matchLength; offset++) {
          const value = window[(outputPosition - distance) % WINDOW_SIZE];
          window[outputPosition % WINDOW_SIZE] = value;
          output.writeByte(value & 0xff);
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

  /** Decodes bytes of the hinted original length. */
  public decode(data: Uint8Array | number[] | string, hint?: number | null): Uint8Array {
    const bytes = normalizeBytes(data, "Encoded data");
    const output = new ByteArrayBitOutputStream();
    this.decodeFrom(new ByteArrayBitInputStream(bytes), output, hint === undefined ? null : hint);
    return output.toBytes();
  }
}

export default BrotliCodec;
