import { BITS_IN_A_BYTE } from "../constants.js";
import { InvalidArgumentError } from "../errors.js";
import { Bit } from "../bit/bit.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { checkedIntLength, readBytes } from "../bit/bit_stream_codec_support.js";
import { PrefixCodecSupport, PrefixNode } from "./prefix_codec_support.js";
import type { BitStreamCodec } from "../bit/codec.js";

/** Converts a string to UTF-8 bytes without relying on TextEncoder. */
export function utf8Encode(text: string): Uint8Array {
  const bytes: number[] = [];
  for (let index = 0; index < text.length; index++) {
    let codePoint = text.charCodeAt(index);
    if (codePoint >= 0xd800 && codePoint <= 0xdbff && index + 1 < text.length) {
      const next = text.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        codePoint = 0x10000 + ((codePoint - 0xd800) << 10) + (next - 0xdc00);
        index++;
      }
    }
    if (codePoint < 0x80) {
      bytes.push(codePoint);
    } else if (codePoint < 0x800) {
      bytes.push(0xc0 | (codePoint >> 6), 0x80 | (codePoint & 0x3f));
    } else if (codePoint < 0x10000) {
      bytes.push(0xe0 | (codePoint >> 12), 0x80 | ((codePoint >> 6) & 0x3f), 0x80 | (codePoint & 0x3f));
    } else {
      bytes.push(0xf0 | (codePoint >> 18), 0x80 | ((codePoint >> 12) & 0x3f),
        0x80 | ((codePoint >> 6) & 0x3f), 0x80 | (codePoint & 0x3f));
    }
  }
  return new Uint8Array(bytes);
}

/** Checks whether a byte array is a Uint8Array, a number array, or a string. */
export function normalizeBytes(data: Uint8Array | number[] | string, name: string): Uint8Array {
  if (data === null || data === undefined) {
    throw new InvalidArgumentError(name + " must not be null.");
  }
  if (typeof data === "string") return utf8Encode(data);
  if (data instanceof Uint8Array) return data;
  if (Array.isArray(data)) {
    const bytes = new Uint8Array(data.length);
    for (let index = 0; index < data.length; index++) {
      bytes[index] = data[index] & 0xff;
    }
    return bytes;
  }
  throw new InvalidArgumentError(name + " must be a Uint8Array, number array or string.");
}

/** Huffman coding codec for byte arrays with a serialized prefix tree. */
export class HuffmanCodec implements BitStreamCodec<number | null> {
  private readonly support = new PrefixCodecSupport();

/** Reports whether the buffering codec condition holds. */
  public isBufferingCodec(): boolean { return true; }

/** Encodes the input using this codec or helper. */
  public encodeTo(output: BitOutputStream, input: BitInputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "HuffmanCodec");
    if (length === 0) return;
    const data = readBytes(input, length);
    this.support.encodePrefixPayload(output, data, this.buildTree(data));
  }

/** Decodes the input using this codec or helper. */
  public decodeFrom(input: BitInputStream, output: BitOutputStream, hint: number | null): void {
    if (hint === null || hint === undefined || hint < 0) {
      throw new InvalidArgumentError("HuffmanCodec length hint must be non-negative.");
    }
    this.support.decodePrefixPayload(input, output, checkedIntLength(hint, "HuffmanCodec"));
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

  private buildTree(input: Uint8Array): PrefixNode {
    const frequencies: number[] = [];
    for (let index = 0; index < 256; index++) frequencies.push(0);
    for (let index = 0; index < input.length; index++) {
      frequencies[input[index] & 0xff]++;
    }
    return PrefixCodecSupport.buildTreeFromFrequencies(frequencies) as PrefixNode;
  }
}

export { BITS_IN_A_BYTE, Bit };
