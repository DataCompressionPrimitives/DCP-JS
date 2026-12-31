import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { normalizeBytes, requireNonNegativeIntegerHint } from "./codec_support.js";
import type { BitStreamCodec } from "../bit/codec.js";

/** Streaming byte delta encoder/decoder using modulo-256 differences. */
export class StreamDeltaEncoder implements BitStreamCodec<number | null> {
  /** Encodes each byte as the modulo-256 difference from the previous byte. */
  public encodeTo(output: BitOutputStream, input: BitInputStream, hint: number | null): void {
    const length = requireNonNegativeIntegerHint(hint, "Stream delta");
    let previous = 0;
    for (let index = 0; index < length; index++) {
      const current = input.readByte() & 0xff;
      output.writeByte((current - previous) & 0xff);
      previous = current;
    }
  }

  /** Decodes modulo-256 byte differences back into the original bytes. */
  public decodeFrom(input: BitInputStream, output: BitOutputStream, hint: number | null): void {
    const length = requireNonNegativeIntegerHint(hint, "Stream delta");
    let previous = 0;
    for (let index = 0; index < length; index++) {
      previous = (previous + (input.readByte() & 0xff)) & 0xff;
      output.writeByte(previous);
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

export default StreamDeltaEncoder;
