import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { UnsignedInteger } from "../primitives/unsigned_integer.js";
import { EliasGammaInteger } from "../primitives/elias_gamma_integer.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { InvalidArgumentError } from "../errors.js";
import { normalizeBytes, requireNonNegativeIntegerHint } from "./codec_support.js";
import type { BitStreamCodec } from "../bit/codec.js";

/**
 * Prefix-free variable-length codec for byte strings using varicode-style concatenated prefix
 * codes.
 *
 * Streaming hint: the number of input bytes for encodeTo and the number of decoded output bytes
 * for decodeFrom.
 */
export class VaricodeCodec implements BitStreamCodec<number | null> {
  /** Encodes the hinted number of bytes as Elias Gamma symbols. */
  public encodeTo(output: BitOutputStream, input: BitInputStream, hint: number | null): void {
    const length = requireNonNegativeIntegerHint(hint, "Varicode");
    for (let index = 0; index < length; index++) {
      const value = new UnsignedInteger(8).readFrom(input).value();
      new EliasGammaInteger(value).writeTo(output);
    }
  }

  /** Decodes hinted Elias Gamma symbols into bytes. */
  public decodeFrom(input: BitInputStream, output: BitOutputStream, hint: number | null): void {
    const length = requireNonNegativeIntegerHint(hint, "Varicode");
    for (let index = 0; index < length; index++) {
      const value = new EliasGammaInteger().readFrom(input).value();
      if (value < 0 || value > 255) {
        throw new InvalidArgumentError("Varicode symbol out of range: " + value);
      }
      new UnsignedInteger(value, 8).writeTo(output);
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

export default VaricodeCodec;
