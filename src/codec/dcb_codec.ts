import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { BrotliCodec } from "./brotli_codec.js";
import { DictionaryCodecSupport } from "./dictionary_codec_support.js";
import { SharedDictionaryHint } from "./shared_dictionary_hint.js";
import { normalizeBytes } from "./codec_support.js";
import type { BitStreamCodec } from "../bit/codec.js";

const MAGIC = [0xff, 0x44, 0x43, 0x42];

/** RFC 9842 dcb Dictionary-Compressed Brotli framing codec. */
export class DcbCodec implements BitStreamCodec<SharedDictionaryHint | null> {
  /** Reports that this codec buffers through its Brotli delegate. */
  public isBufferingCodec(): boolean {
    return true;
  }

  /** Encodes content with a fixed magic/digest header and dictionary-prefixed Brotli stream. */
  public encodeTo(
    output: BitOutputStream,
    input: BitInputStream,
    hint: SharedDictionaryHint | null
  ): void {
    DictionaryCodecSupport.encode(output, input, hint, new BrotliCodec(), MAGIC);
  }

  /** Decodes and verifies a dcb stream, emitting only the content after the dictionary prefix. */
  public decodeFrom(
    input: BitInputStream,
    output: BitOutputStream,
    hint: SharedDictionaryHint | null
  ): void {
    DictionaryCodecSupport.decode(input, output, hint, new BrotliCodec(), MAGIC);
  }

  /** Encodes bytes with a shared dictionary hint. */
  public encode(
    data: Uint8Array | number[] | string,
    hint?: SharedDictionaryHint | null
  ): Uint8Array {
    const bytes = normalizeBytes(data, "Data");
    const output = new ByteArrayBitOutputStream();
    this.encodeTo(output, new ByteArrayBitInputStream(bytes), hint === undefined ? null : hint);
    return output.toBytes();
  }

  /** Decodes a dcb stream with a shared dictionary hint. */
  public decode(
    data: Uint8Array | number[] | string,
    hint?: SharedDictionaryHint | null
  ): Uint8Array {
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

export default DcbCodec;
