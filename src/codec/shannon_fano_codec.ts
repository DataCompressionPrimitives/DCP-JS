import { checkedIntLength, readBytes } from "../bit/bit_stream_codec_support.js";
import { InvalidArgumentError } from "../errors.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { normalizeBytes } from "./huffman_codec.js";
import { PrefixCodecSupport, PrefixNode } from "./prefix_codec_support.js";
import type { BitStreamCodec } from "../bit/codec.js";

/** A byte symbol paired with its positive frequency. */
class SymbolFrequency {
  public readonly symbol: number;
  public readonly frequency: number;

  constructor(symbol: number, frequency: number) {
    this.symbol = symbol;
    this.frequency = frequency;
  }
}

/** Shannon-Fano prefix codec for byte arrays using a serialized prefix tree. */
export class ShannonFanoCodec implements BitStreamCodec<number | null> {
  private readonly support = new PrefixCodecSupport();

  /** Creates a Shannon-Fano codec. */
  constructor() {}

  /** Reports that this codec buffers its input while encoding. */
  public isBufferingCodec(): boolean {
    return true;
  }

  /** Encodes the hinted number of bytes with a Shannon-Fano tree. */
  public encodeTo(output: BitOutputStream, input: BitInputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "ShannonFanoCodec");
    if (length === 0) return;
    const bytes = readBytes(input, length);
    this.support.encodePrefixPayload(output, bytes, ShannonFanoCodec.buildTree(bytes));
  }

  /** Decodes the hinted number of bytes from a Shannon-Fano payload. */
  public decodeFrom(input: BitInputStream, output: BitOutputStream, hint: number | null): void {
    if (hint === null || hint === undefined || hint < 0) {
      throw new InvalidArgumentError("ShannonFanoCodec length hint must be non-negative.");
    }
    this.support.decodePrefixPayload(
      input,
      output,
      checkedIntLength(hint, "ShannonFanoCodec")
    );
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

  private static buildTree(input: Uint8Array): PrefixNode {
    const frequencies: number[] = [];
    for (let symbol = 0; symbol < 256; symbol++) frequencies.push(0);
    for (let index = 0; index < input.length; index++) {
      frequencies[input[index] & 0xff]++;
    }
    const symbols: SymbolFrequency[] = [];
    for (let symbol = 0; symbol < 256; symbol++) {
      if (frequencies[symbol] > 0) {
        symbols.push(new SymbolFrequency(symbol, frequencies[symbol]));
      }
    }
    symbols.sort((first: SymbolFrequency, second: SymbolFrequency): number => {
      if (first.frequency !== second.frequency) {
        return second.frequency > first.frequency ? 1 : -1;
      }
      if (first.symbol !== second.symbol) return first.symbol < second.symbol ? -1 : 1;
      return 0;
    });
    return ShannonFanoCodec.buildSubtree(symbols, 0, symbols.length);
  }

  private static buildSubtree(
    symbols: SymbolFrequency[],
    startIndex: number,
    endIndex: number
  ): PrefixNode {
    if (endIndex - startIndex === 1) {
      const symbol = symbols[startIndex];
      return PrefixNode.leaf(symbol.symbol, symbol.frequency);
    }
    let totalFrequency = 0;
    for (let index = startIndex; index < endIndex; index++) {
      totalFrequency += symbols[index].frequency;
    }
    let cumulativeFrequency = 0;
    let bestDifference = Number.MAX_VALUE;
    let bestSplit = startIndex + 1;
    for (let splitIndex = startIndex + 1; splitIndex < endIndex; splitIndex++) {
      cumulativeFrequency += symbols[splitIndex - 1].frequency;
      const difference = Math.abs(totalFrequency - 2 * cumulativeFrequency);
      if (difference < bestDifference) {
        bestDifference = difference;
        bestSplit = splitIndex;
      }
    }
    const left = ShannonFanoCodec.buildSubtree(symbols, startIndex, bestSplit);
    const right = ShannonFanoCodec.buildSubtree(symbols, bestSplit, endIndex);
    return PrefixNode.internal(left, right);
  }
}

export default ShannonFanoCodec;
