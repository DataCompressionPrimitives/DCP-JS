import { checkedIntLength } from "../bit/bit_stream_codec_support.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { normalizeBytes } from "./huffman_codec.js";
import { CanonicalHuffman } from "./canonical_huffman.js";
import type { BitStreamCodec } from "../bit/codec.js";

/** Symbol-adaptive canonical Huffman codec driven by deterministic frequency updates. */
export class AdaptiveHuffmanCodec implements BitStreamCodec<number | null> {
  private static readonly SYMBOL_COUNT = 256;

  /** Creates an adaptive Huffman codec. */
  constructor() {}

  /** Encodes the hinted number of bytes, adapting the table after every symbol. */
  public encodeTo(output: BitOutputStream, input: BitInputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "AdaptiveHuffmanCodec");
    if (length === 0) return;
    const weights = AdaptiveHuffmanCodec.initialWeights();
    const symbols = AdaptiveHuffmanCodec.symbols();
    for (let index = 0; index < length; index++) {
      const symbol = input.readByte() & 0xff;
      const table = CanonicalHuffman.build(
        symbols,
        weights,
        CanonicalHuffman.MAXIMUM_CODE_BITS
      );
      table.writeSymbol(output, symbol);
      weights[symbol]++;
    }
  }

  /** Decodes the hinted number of bytes, adapting the table after every symbol. */
  public decodeFrom(input: BitInputStream, output: BitOutputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "AdaptiveHuffmanCodec");
    if (length === 0) return;
    const weights = AdaptiveHuffmanCodec.initialWeights();
    const symbols = AdaptiveHuffmanCodec.symbols();
    for (let index = 0; index < length; index++) {
      const table = CanonicalHuffman.build(
        symbols,
        weights,
        CanonicalHuffman.MAXIMUM_CODE_BITS
      );
      const symbol = table.readSymbol(input);
      output.writeByte(symbol);
      weights[symbol]++;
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

  private static initialWeights(): number[] {
    const weights: number[] = [];
    for (let symbol = 0; symbol < AdaptiveHuffmanCodec.SYMBOL_COUNT; symbol++) {
      weights.push(1);
    }
    return weights;
  }

  private static symbols(): number[] {
    const symbols: number[] = [];
    for (let symbol = 0; symbol < AdaptiveHuffmanCodec.SYMBOL_COUNT; symbol++) {
      symbols.push(symbol);
    }
    return symbols;
  }
}

export default AdaptiveHuffmanCodec;
