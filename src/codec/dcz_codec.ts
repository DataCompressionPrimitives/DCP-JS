import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { ZstandardCodec } from "./zstandard_codec.js";
import { DictionaryCodecSupport } from "./dictionary_codec_support.js";
import { SharedDictionaryHint } from "./shared_dictionary_hint.js";
import { normalizeBytes } from "./codec_support.js";
import type { BitStreamCodec } from "../bit/codec.js";

const MAGIC = [0x5e, 0x2a, 0x4d, 0x18, 0x20, 0x00, 0x00, 0x00];

/** RFC 9842 dcz Dictionary-Compressed Zstandard framing codec. */
export class DczCodec implements BitStreamCodec<SharedDictionaryHint | null> {
  /** Reports that this codec buffers through its Zstandard delegate. */
  public isBufferingCodec(): boolean {
    return true;
  }

  /** Encodes content with a fixed skippable-frame magic/digest header and Zstandard stream. */
  public encodeTo(
    output: BitOutputStream,
    input: BitInputStream,
    hint: SharedDictionaryHint | null
  ): void {
    DictionaryCodecSupport.encode(output, input, hint, new ZstandardCodec(), MAGIC);
  }

  /** Decodes and verifies a dcz stream, emitting only the content after the dictionary prefix. */
  public decodeFrom(
    input: BitInputStream,
    output: BitOutputStream,
    hint: SharedDictionaryHint | null
  ): void {
    DictionaryCodecSupport.decode(input, output, hint, new ZstandardCodec(), MAGIC);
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

  /** Decodes a dcz stream with a shared dictionary hint. */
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

export default DczCodec;
