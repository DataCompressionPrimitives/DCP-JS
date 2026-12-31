import { checkedIntLength } from "../bit/bit_stream_codec_support.js";
import { AdaptiveFrequencyModel } from "../entropy/adaptive_frequency_model.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { normalizeBytes } from "./codec_support.js";
import type { BitStreamCodec } from "../bit/codec.js";

const TOP = 16777216;
const BOT = 65536;
const MODULUS = 4294967296;

function u32(value: number): number {
  return ((value % MODULUS) + MODULUS) % MODULUS;
}

/**
 * Adaptive order-0 range codec for byte arrays.
 *
 * Uses a 32-bit range coder with byte renormalization and the shared adapting frequency model.
 */
export class RangeCodec implements BitStreamCodec<number | null> {
  /** Creates an adaptive order-0 range codec. */
  constructor() {}

  /** Encodes the hinted number of bytes with adaptive range coding. */
  public encodeTo(output: BitOutputStream, input: BitInputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "Range");
    if (length === 0) return;
    const model = new AdaptiveFrequencyModel();
    let low = 0;
    let range = 4294967295;
    for (let index = 0; index < length; index++) {
      const symbol = input.readByte() & 0xff;
      const symbolLow = model.cumulative(symbol);
      const symbolHigh = symbolLow + model.frequency(symbol);
      range = Math.floor(range / model.total());
      low = u32(low + symbolLow * range);
      range = u32(range * (symbolHigh - symbolLow));
      for (;;) {
        const shiftedRange = u32(low + range);
        const topBits = u32(low ^ shiftedRange);
        if (topBits < TOP) {
          // Normalize.
        } else if (range < BOT) {
          range = u32(-low) % BOT;
        } else {
          break;
        }
        output.writeByte(Math.floor(low / 16777216) & 0xff);
        range = u32(range * 256);
        low = u32(low * 256);
      }
      model.update(symbol);
    }
    for (let flushIter = 0; flushIter < 4; flushIter++) {
      output.writeByte(Math.floor(low / 16777216) & 0xff);
      low = u32(low * 256);
    }
    for (let paddingIter = 0; paddingIter < 4; paddingIter++) {
      output.writeByte(0);
    }
  }

  /** Decodes the hinted number of bytes from an adaptive range-coded stream. */
  public decodeFrom(input: BitInputStream, output: BitOutputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "Range");
    if (length === 0) return;
    const model = new AdaptiveFrequencyModel();
    let code = 0;
    for (let byteIter = 0; byteIter < 4; byteIter++) {
      code = u32(code * 256 + (input.readByte() & 0xff));
    }
    let low = 0;
    let range = 4294967295;
    for (let index = 0; index < length; index++) {
      range = Math.floor(range / model.total());
      const offset = u32(code - low);
      const value = Math.floor(offset / range);
      const symbol = model.symbolForValue(value);
      const symbolLow = model.cumulative(symbol);
      const symbolHigh = symbolLow + model.frequency(symbol);
      low = u32(low + symbolLow * range);
      range = u32(range * (symbolHigh - symbolLow));
      for (;;) {
        const shiftedRange = u32(low + range);
        const topBits = u32(low ^ shiftedRange);
        if (topBits < TOP) {
          // Normalize.
        } else if (range < BOT) {
          range = u32(-low) % BOT;
        } else {
          break;
        }
        code = u32(code * 256 + (input.readByte() & 0xff));
        range = u32(range * 256);
        low = u32(low * 256);
      }
      output.writeByte(symbol);
      model.update(symbol);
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

export default RangeCodec;
