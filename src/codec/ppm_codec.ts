import { checkedIntLength, writeUnsigned } from "../bit/bit_stream_codec_support.js";
import { InvalidArgumentError } from "../errors.js";
import { ArithmeticCodingEngine } from "../entropy/arithmetic_coding_engine.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { normalizeBytes } from "./codec_support.js";
import type { BitStreamCodec } from "../bit/codec.js";

const MAXIMUM_ORDER = 5;
const RESCALE_THRESHOLD = 16384;
const SYMBOL_COUNT = 256;
const HISTORY_MODULUS = 1099511627776;

class PpmContext {
  public readonly counts: number[] = [];
  public total = 0;
  public distinct = 0;

  constructor() {
    for (let index = 0; index < SYMBOL_COUNT; index++) this.counts.push(0);
  }

  public increment(symbol: number): void {
    if (this.counts[symbol] === 0) this.distinct++;
    this.counts[symbol]++;
    this.total++;
    if (this.total >= RESCALE_THRESHOLD) {
      this.total = 0;
      this.distinct = 0;
      for (let index = 0; index < SYMBOL_COUNT; index++) {
        if (this.counts[index] > 0) {
          this.counts[index] = Math.floor((this.counts[index] + 1) / 2);
          this.total += this.counts[index];
          this.distinct++;
        }
      }
    }
  }
}

function ppmContextKey(history: number, order: number): string {
  if (order === 0) return "0";
  const modulus = Math.pow(2, order * 8);
  return order + ":" + (history % modulus);
}

/**
 * Prediction by Partial Matching (PPM) codec for byte streams.
 *
 * Uses contexts up to order 5 with escape method C and a uniform order -1 model. The streaming
 * decoder needs only the hint of how many bytes to decode.
 */
export class PpmCodec implements BitStreamCodec<number | null> {
  /** Creates an order-5 PPM byte codec. */
  constructor() {}

  /** Encodes the hinted number of bytes with order-5 PPM arithmetic coding. */
  public encodeTo(output: BitOutputStream, input: BitInputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "PPM");
    const contexts: { [key: string]: PpmContext } = Object.create(null);
    const encoder = new ArithmeticCodingEngine.Encoder(output);
    let history = 0;
    let historyLength = 0;
    for (let index = 0; index < length; index++) {
      const symbol = input.readByte() & 0xff;
      let found = false;
      for (let order = Math.min(MAXIMUM_ORDER, historyLength); order >= 0; order--) {
        const context = contexts[ppmContextKey(history, order)];
        if (context === undefined) continue;
        const escapeWeight = context.distinct;
        const totalWeight = context.total + escapeWeight;
        const symbolCount = context.counts[symbol];
        if (symbolCount > 0) {
          let cumulative = 0;
          for (let candidate = 0; candidate < symbol; candidate++) {
            cumulative += context.counts[candidate];
          }
          encoder.encode(cumulative, cumulative + symbolCount, totalWeight);
          found = true;
          break;
        } else {
          encoder.encode(context.total, totalWeight, totalWeight);
        }
      }
      if (!found) {
        encoder.encode(symbol, symbol + 1, SYMBOL_COUNT);
      }
      PpmCodec.updateContexts(contexts, history, historyLength, symbol);
      history = ((history * 256) + symbol) % HISTORY_MODULUS;
      if (historyLength < MAXIMUM_ORDER) historyLength++;
    }
    encoder.finish();
    writeUnsigned(output, 0, 32);
  }

  /** Decodes the hinted number of bytes from a PPM arithmetic stream. */
  public decodeFrom(input: BitInputStream, output: BitOutputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "PPM");
    const contexts: { [key: string]: PpmContext } = Object.create(null);
    const decoder = new ArithmeticCodingEngine.Decoder(input);
    let history = 0;
    let historyLength = 0;
    for (let index = 0; index < length; index++) {
      let symbol = -1;
      for (let order = Math.min(MAXIMUM_ORDER, historyLength); order >= 0; order--) {
        const context = contexts[ppmContextKey(history, order)];
        if (context === undefined) continue;
        const escapeWeight = context.distinct;
        const totalWeight = context.total + escapeWeight;
        const value = decoder.value(totalWeight);
        if (value < context.total) {
          let cumulative = 0;
          for (let candidate = 0; candidate < SYMBOL_COUNT; candidate++) {
            const next = cumulative + context.counts[candidate];
            if (value < next) {
              symbol = candidate;
              decoder.update(cumulative, next, totalWeight);
              break;
            }
            cumulative = next;
          }
          if (symbol < 0) {
            throw new InvalidArgumentError("PPM context decoding failed.");
          }
          break;
        } else {
          decoder.update(context.total, totalWeight, totalWeight);
        }
      }
      if (symbol < 0) {
        const value = decoder.value(SYMBOL_COUNT);
        if (value < 0 || value >= SYMBOL_COUNT) {
          throw new InvalidArgumentError("PPM order -1 value out of range.");
        }
        symbol = value;
        decoder.update(symbol, symbol + 1, SYMBOL_COUNT);
      }
      output.writeByte(symbol);
      PpmCodec.updateContexts(contexts, history, historyLength, symbol);
      history = ((history * 256) + symbol) % HISTORY_MODULUS;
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

  private static updateContexts(
    contexts: { [key: string]: PpmContext },
    history: number,
    historyLength: number,
    symbol: number
  ): void {
    for (let order = 0; order <= Math.min(MAXIMUM_ORDER, historyLength); order++) {
      const key = ppmContextKey(history, order);
      let context = contexts[key];
      if (context === undefined) {
        context = new PpmContext();
        contexts[key] = context;
      }
      context.increment(symbol);
    }
  }
}

export default PpmCodec;
