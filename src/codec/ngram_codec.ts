import { checkedIntLength, readUnsigned, writeUnsigned } from "../bit/bit_stream_codec_support.js";
import { InvalidArgumentError } from "../errors.js";
import { ArithmeticCodingEngine } from "../entropy/arithmetic_coding_engine.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { normalizeBytes } from "./codec_support.js";
import type { BitStreamCodec } from "../bit/codec.js";

const MAXIMUM_ORDER = 6;
const DEFAULT_ORDER = 4;
const RESCALE_THRESHOLD = 16384;
const SYMBOL_COUNT = 256;

class NgramContext {
  public readonly counts: number[] = [];
  public total = 0;

  constructor() {
    for (let index = 0; index < SYMBOL_COUNT; index++) this.counts.push(0);
  }

  public increment(symbol: number): void {
    this.counts[symbol]++;
    this.total++;
    if (this.total >= RESCALE_THRESHOLD) {
      this.total = 0;
      for (let index = 0; index < SYMBOL_COUNT; index++) {
        this.counts[index] = Math.floor((this.counts[index] + 1) / 2);
        this.total += this.counts[index];
      }
    }
  }
}

function ngramContextKey(history: number, historyLength: number, order: number): string {
  const boundedLength = Math.min(order, historyLength);
  if (boundedLength === 0) return "0";
  const modulus = Math.pow(2, boundedLength * 8);
  return boundedLength + ":" + (history % modulus);
}

/**
 * Fixed-order N-gram (order-N Markov context) codec for byte streams.
 *
 * Each context of up to {@code order} preceding bytes maintains smoothed symbol counts (count + 1
 * for every symbol 0..255). Symbols are arithmetic coded and the decoder needs only the hint of
 * how many bytes to decode.
 */
export class NgramCodec implements BitStreamCodec<number | null> {
  private readonly contextOrder: number;

  /** Creates an N-gram codec with the given context order (1-6, default 4). */
  constructor(order: number = DEFAULT_ORDER) {
    if (order < 1 || order > MAXIMUM_ORDER || Math.floor(order) !== order) {
      throw new InvalidArgumentError("N-gram order must be in range 1-6. Order: " + order);
    }
    this.contextOrder = order;
  }

  /** Returns the configured context order. */
  public order(): number {
    return this.contextOrder;
  }

  /** Encodes the hinted number of bytes with order-N smoothed arithmetic coding. */
  public encodeTo(output: BitOutputStream, input: BitInputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "N-gram");
    writeUnsigned(output, this.contextOrder, 8);
    const contexts: { [key: string]: NgramContext } = Object.create(null);
    const encoder = new ArithmeticCodingEngine.Encoder(output);
    let history = 0;
    let historyLength = 0;
    for (let index = 0; index < length; index++) {
      const symbol = input.readByte() & 0xff;
      const key = ngramContextKey(history, historyLength, this.contextOrder);
      let context = contexts[key];
      if (context === undefined) {
        context = new NgramContext();
        contexts[key] = context;
      }
      const totalWeight = context.total + SYMBOL_COUNT;
      let cumulative = 0;
      for (let candidate = 0; candidate < symbol; candidate++) {
        cumulative += context.counts[candidate] + 1;
      }
      const weight = context.counts[symbol] + 1;
      encoder.encode(cumulative, cumulative + weight, totalWeight);
      context.increment(symbol);
      history = ((history % 1099511627776) * 256) + symbol;
      if (historyLength < MAXIMUM_ORDER) historyLength++;
    }
    encoder.finish();
    writeUnsigned(output, 0, 32);
  }

  /** Decodes the hinted number of bytes from an order-N arithmetic stream. */
  public decodeFrom(input: BitInputStream, output: BitOutputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "N-gram");
    const decodedOrder = readUnsigned(input, 8);
    if (decodedOrder < 1 || decodedOrder > MAXIMUM_ORDER) {
      throw new InvalidArgumentError("N-gram order out of range. Order: " + decodedOrder);
    }
    const contexts: { [key: string]: NgramContext } = Object.create(null);
    const decoder = new ArithmeticCodingEngine.Decoder(input);
    let history = 0;
    let historyLength = 0;
    for (let index = 0; index < length; index++) {
      const key = ngramContextKey(history, historyLength, decodedOrder);
      let context = contexts[key];
      if (context === undefined) {
        context = new NgramContext();
        contexts[key] = context;
      }
      const totalWeight = context.total + SYMBOL_COUNT;
      const value = decoder.value(totalWeight);
      let cumulative = 0;
      let symbol = -1;
      for (let candidate = 0; candidate < SYMBOL_COUNT; candidate++) {
        const weight = context.counts[candidate] + 1;
        if (value < cumulative + weight) {
          symbol = candidate;
          decoder.update(cumulative, cumulative + weight, totalWeight);
          break;
        }
        cumulative += weight;
      }
      if (symbol < 0) {
        throw new InvalidArgumentError("N-gram decoded symbol out of range.");
      }
      context.increment(symbol);
      output.writeByte(symbol);
      history = ((history % 1099511627776) * 256) + symbol;
      if (historyLength < MAXIMUM_ORDER) historyLength++;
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

export default NgramCodec;

