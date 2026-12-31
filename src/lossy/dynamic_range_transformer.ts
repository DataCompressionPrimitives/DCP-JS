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

/** Maps values from their observed dynamic range to fixed-width unsigned integers and back. */
export class DynamicRangeTransformer {
  private constructor() {}

  /** Writes the dynamic range header and fixed-width quantized values. */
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
    let minimum = Infinity;
    let maximum = -Infinity;
    for (let index = 0; index < source.length; index++) {
      const value = source[index];
      if (!isFiniteNumber(value)) {
        throw new InvalidArgumentError("Values must be finite.");
      }
      minimum = Math.min(minimum, value);
      maximum = Math.max(maximum, value);
    }
    if (source.length === 0) {
      minimum = 0.0;
      maximum = 0.0;
    }
    const levels = Math.pow(2, bits) - 1;
    const range = maximum - minimum;
    writeInt32(out, source.length);
    writeInt32(out, bits);
    writeDouble(out, minimum);
    writeDouble(out, maximum);
    for (let index = 0; index < source.length; index++) {
      const quantized = range === 0.0
        ? 0
        : javaRound(((source[index] - minimum) / range) * levels);
      writeUnsigned(out, quantized, bits);
    }
  }

  /** Reads the dynamic range header and reconstructs values. */
  public static readFrom(
    input: BitInputStream | null | undefined
  ): number[] {
    const source = requireInput(input);
    const count = readInt32(source);
    const bits = readInt32(source);
    if (count < 0 || bits < 1 || bits > 32) {
      throw new InvalidArgumentError("Invalid dynamic range header.");
    }
    const minimum = readDouble(source);
    const maximum = readDouble(source);
    const levels = Math.pow(2, bits) - 1;
    const result: number[] = [];
    for (let index = 0; index < count; index++) {
      const quantized = readUnsigned(source, bits);
      result.push(
        levels === 0
          ? minimum
          : minimum + (quantized / levels) * (maximum - minimum)
      );
    }
    return result;
  }
}

export default DynamicRangeTransformer;
