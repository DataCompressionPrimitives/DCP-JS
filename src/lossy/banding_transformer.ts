import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { InvalidArgumentError } from "../errors.js";
import { readDouble, writeDouble } from "../bit/bit_stream_codec_support.js";
import {
  isFiniteNumber,
  javaRound,
  readInt32,
  requireInput,
  requireOutput,
  requireValue,
  writeInt32
} from "./lossy_support.js";

/** Quantizes values into fixed-width bands and reconstructs band midpoints. */
export class BandingTransformer {
  private constructor() {}

  /** Writes the count, origin, band width and quantized bands to the stream. */
  public static writeTo(
    output: BitOutputStream | null | undefined,
    values: ArrayLike<number> | null | undefined,
    bandWidth: number
  ): void {
    const source = requireValue(values, "Values must not be null.");
    if (!(bandWidth > 0.0) || !isFiniteNumber(bandWidth)) {
      throw new InvalidArgumentError("Band width must be positive and finite.");
    }
    const out = requireOutput(output);
    let origin = 0.0;
    if (source.length > 0) {
      origin = source[0];
      for (let index = 0; index < source.length; index++) {
        origin = Math.min(origin, source[index]);
      }
    }
    writeInt32(out, source.length);
    writeDouble(out, origin);
    writeDouble(out, bandWidth);
    for (let index = 0; index < source.length; index++) {
      const band = javaRound((source[index] - origin) / bandWidth);
      writeInt32(out, band | 0);
    }
  }

  /** Reads a banded sequence and reconstructs band midpoints. */
  public static readFrom(
    input: BitInputStream | null | undefined
  ): number[] {
    const source = requireInput(input);
    const count = readInt32(source);
    const origin = readDouble(source);
    const bandWidth = readDouble(source);
    if (count < 0 || !(bandWidth > 0.0)) {
      throw new InvalidArgumentError("Invalid banding header.");
    }
    const result: number[] = [];
    for (let index = 0; index < count; index++) {
      const band = readInt32(source);
      result.push(origin + (band + 0.5) * bandWidth);
    }
    return result;
  }
}

export default BandingTransformer;
