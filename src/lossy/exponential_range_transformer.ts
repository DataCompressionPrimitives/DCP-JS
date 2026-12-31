import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { InvalidArgumentError } from "../errors.js";
import {
  readDouble,
  readUnsigned,
  writeDouble,
  writeUnsigned
} from "../bit/bit_stream_codec_support.js";
import {
  isFiniteNumber,
  javaRound,
  readInt32,
  requireInput,
  requireOutput,
  requireValue,
  writeInt32
} from "./lossy_support.js";

/** Logarithmic/exponential range quantizer for strictly positive values spanning many decades. */
export class ExponentialRangeTransformer {
  private constructor() {}

  /** Writes the log-range header and fixed-width quantized values. */
  public static writeTo(
    output: BitOutputStream | null | undefined,
    values: ArrayLike<number> | null | undefined,
    bits: number
  ): void {
    const source = requireValue(values, "Values must not be null.");
    if (bits < 1 || bits > 32) {
      throw new InvalidArgumentError("Bits must be 1-32: " + bits);
    }
    const out = requireOutput(output);
    let minimumLog = Infinity;
    let maximumLog = -Infinity;
    for (let index = 0; index < source.length; index++) {
      const value = source[index];
      if (!(value > 0.0) || !isFiniteNumber(value)) {
        throw new InvalidArgumentError(
          "Exponential range values must be positive finite: " + value
        );
      }
      const logarithm = Math.log(value);
      minimumLog = Math.min(minimumLog, logarithm);
      maximumLog = Math.max(maximumLog, logarithm);
    }
    if (source.length === 0) {
      minimumLog = 0.0;
      maximumLog = 0.0;
    }
    const levels = Math.pow(2, bits) - 1;
    const range = maximumLog - minimumLog;
    writeInt32(out, source.length);
    writeInt32(out, bits);
    writeDouble(out, minimumLog);
    writeDouble(out, maximumLog);
    for (let index = 0; index < source.length; index++) {
      const quantized = range === 0.0
        ? 0
        : javaRound(((Math.log(source[index]) - minimumLog) / range) * levels);
      writeUnsigned(out, quantized, bits);
    }
  }

  /** Reads the log-range header and reconstructs positive values. */
  public static readFrom(
    input: BitInputStream | null | undefined
  ): number[] {
    const source = requireInput(input);
    const count = readInt32(source);
    const bits = readInt32(source);
    if (count < 0 || bits < 1 || bits > 32) {
      throw new InvalidArgumentError("Invalid exponential range header.");
    }
    const minimumLog = readDouble(source);
    const maximumLog = readDouble(source);
    const levels = Math.pow(2, bits) - 1;
    const result: number[] = [];
    for (let index = 0; index < count; index++) {
      const quantized = readUnsigned(source, bits);
      const logarithm = levels === 0
        ? minimumLog
        : minimumLog + (quantized / levels) * (maximumLog - minimumLog);
      result.push(Math.exp(logarithm));
    }
    return result;
  }
}

export default ExponentialRangeTransformer;
