import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { InvalidArgumentError } from "../errors.js";
import { UnsignedInteger } from "../primitives/unsigned_integer.js";
import { normalizeBytes, requireNonNegativeIntegerHint } from "./codec_support.js";
import type { BitStreamCodec } from "../bit/codec.js";

const MAXIMUM_RUN_LENGTH = 65535;

/** Run-length encoding codec for byte arrays. */
export class RunLengthCodec implements BitStreamCodec<number | null> {
  /** Encodes a hinted number of bytes as symbol and 16-bit run-length triples. */
  public encodeTo(output: BitOutputStream, input: BitInputStream, hint: number | null): void {
    const length = requireNonNegativeIntegerHint(hint, "Run-length");
    let remaining = length;
    if (remaining === 0) return;
    let currentSymbol = new UnsignedInteger(8).readFrom(input).value();
    let runLength = 1;
    remaining--;
    while (remaining > 0) {
      const nextSymbol = new UnsignedInteger(8).readFrom(input).value();
      remaining--;
      if (nextSymbol === currentSymbol && runLength < MAXIMUM_RUN_LENGTH) {
        runLength++;
      } else {
        this.emitRun(output, currentSymbol, runLength);
        currentSymbol = nextSymbol;
        runLength = 1;
      }
    }
    this.emitRun(output, currentSymbol, runLength);
  }

  /** Decodes run-length triples into the hinted number of bytes. */
  public decodeFrom(input: BitInputStream, output: BitOutputStream, hint: number | null): void {
    const length = requireNonNegativeIntegerHint(hint, "Run-length");
    let produced = 0;
    while (produced < length) {
      const symbol = new UnsignedInteger(8).readFrom(input).value();
      const runLength = new UnsignedInteger(16).readFrom(input).value();
      if (runLength < 1) {
        throw new InvalidArgumentError("Run length zero is invalid.");
      }
      if (produced + runLength > length) {
        throw new InvalidArgumentError("Run length exceeds hinted output size.");
      }
      const byteValue = new UnsignedInteger(symbol, 8);
      for (let count = 0; count < runLength; count++) {
        byteValue.writeTo(output);
      }
      produced += runLength;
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

  private emitRun(output: BitOutputStream, symbol: number, runLength: number): void {
    new UnsignedInteger(symbol, 8).writeTo(output);
    new UnsignedInteger(runLength, 16).writeTo(output);
  }
}

export default RunLengthCodec;
