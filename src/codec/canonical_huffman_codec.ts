import { checkedIntLength, readBytes, readUnsigned, writeUnsigned } from "../bit/bit_stream_codec_support.js";
import { InvalidArgumentError } from "../errors.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { normalizeBytes } from "./huffman_codec.js";
import { CanonicalHuffman } from "./canonical_huffman.js";
import type { BitStreamCodec } from "../bit/codec.js";

/** Explicit canonical Huffman codec that serializes symbols and code lengths. */
export class CanonicalHuffmanCodec implements BitStreamCodec<number | null> {
  /** Creates a canonical Huffman codec. */
  constructor() {}

  /** Reports that this codec buffers its input while encoding. */
  public isBufferingCodec(): boolean {
    return true;
  }

  /** Encodes the hinted number of bytes with a canonical code table. */
  public encodeTo(output: BitOutputStream, input: BitInputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "Canonical Huffman");
    if (length === 0) return;
    const bytes = readBytes(input, length);
    const frequencies: number[] = [];
    for (let symbol = 0; symbol < 256; symbol++) frequencies.push(0);
    for (let index = 0; index < bytes.length; index++) {
      frequencies[bytes[index] & 0xff]++;
    }
    const symbols: number[] = [];
    const weights: number[] = [];
    for (let symbol = 0; symbol < 256; symbol++) {
      if (frequencies[symbol] > 0) {
        symbols.push(symbol);
        weights.push(frequencies[symbol]);
      }
    }
    const table = CanonicalHuffman.build(
      symbols,
      weights,
      CanonicalHuffman.MAXIMUM_CODE_BITS
    );
    writeUnsigned(output, table.symbolCount(), 32);
    for (let entry = 0; entry < table.symbolCount(); entry++) {
      writeUnsigned(output, table.symbolAt(entry), 8);
      writeUnsigned(output, table.lengthAt(entry), 16);
    }
    for (let index = 0; index < bytes.length; index++) {
      table.writeSymbol(output, bytes[index] & 0xff);
    }
  }

  /** Decodes the hinted number of bytes from a canonical Huffman payload. */
  public decodeFrom(input: BitInputStream, output: BitOutputStream, hint: number | null): void {
    if (hint === null || hint === undefined || hint < 0) {
      throw new InvalidArgumentError("Canonical Huffman length hint must be non-negative.");
    }
    const length = checkedIntLength(hint, "Canonical Huffman");
    if (length === 0) return;
    const symbolCountLong = readUnsigned(input, 32);
    if (symbolCountLong < 1 || symbolCountLong > 256) {
      throw new InvalidArgumentError(
        "Canonical Huffman symbol count out of range: " + symbolCountLong
      );
    }
    const symbolCount = symbolCountLong;
    const symbols: number[] = [];
    const lengths: number[] = [];
    for (let index = 0; index < symbolCount; index++) {
      symbols.push(readUnsigned(input, 8));
      lengths.push(readUnsigned(input, 16));
    }
    const table = CanonicalHuffman.fromCodeLengths(symbols, lengths);
    for (let index = 0; index < length; index++) {
      output.writeByte(table.readSymbol(input));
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
    this.decodeFrom(
      new ByteArrayBitInputStream(bytes),
      output,
      hint === undefined ? null : hint
    );
    return output.toBytes();
  }
}

export default CanonicalHuffmanCodec;
