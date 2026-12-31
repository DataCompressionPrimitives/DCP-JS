import { checkedIntLength, writeUnsigned } from "../bit/bit_stream_codec_support.js";
import { AdaptiveFrequencyModel } from "../entropy/adaptive_frequency_model.js";
import { ArithmeticCodingEngine } from "../entropy/arithmetic_coding_engine.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { normalizeBytes } from "./codec_support.js";
import type { BitStreamCodec } from "../bit/codec.js";

/**
 * Adaptive order-0 arithmetic codec for byte arrays.
 *
 * Uses the shared 32-bit arithmetic engine with a synchronously adapting frequency model
 * initialized with count 1 for every byte value. The encoded stream contains arithmetic-coded
 * bits followed by 32 zero bits of decoder look-ahead.
 */
export class ArithmeticCodec implements BitStreamCodec<number | null> {
  /** Creates an adaptive order-0 arithmetic codec. */
  constructor() {}

  /** Encodes the hinted number of bytes using adaptive order-0 arithmetic coding. */
  public encodeTo(output: BitOutputStream, input: BitInputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "Arithmetic");
    if (length === 0) return;
    const model = new AdaptiveFrequencyModel();
    const encoder = new ArithmeticCodingEngine.Encoder(output);
    for (let index = 0; index < length; index++) {
      const symbol = input.readByte() & 0xff;
      const symbolLow = model.cumulative(symbol);
      const symbolHigh = symbolLow + model.frequency(symbol);
      encoder.encode(symbolLow, symbolHigh, model.total());
      model.update(symbol);
    }
    encoder.finish();
    writeUnsigned(output, 0, 32);
  }

  /** Decodes the hinted number of bytes from an adaptive arithmetic stream. */
  public decodeFrom(input: BitInputStream, output: BitOutputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "Arithmetic");
    if (length === 0) return;
    const model = new AdaptiveFrequencyModel();
    const decoder = new ArithmeticCodingEngine.Decoder(input);
    for (let index = 0; index < length; index++) {
      const value = decoder.value(model.total());
      const symbol = model.symbolForValue(value);
      const symbolLow = model.cumulative(symbol);
      const symbolHigh = symbolLow + model.frequency(symbol);
      decoder.update(symbolLow, symbolHigh, model.total());
      model.update(symbol);
      output.writeByte(symbol);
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

export default ArithmeticCodec;
