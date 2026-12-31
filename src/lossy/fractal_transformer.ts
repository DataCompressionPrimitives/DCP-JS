import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { IndexOutOfBoundsError, InvalidArgumentError } from "../errors.js";
import { readDoubles, writeDoubles } from "../bit/bit_stream_codec_support.js";
import {
  readInt32,
  requireInput,
  requireOutput,
  requireValue,
  writeInt32
} from "./lossy_support.js";

/** Self-similar decimation transformer: stores a coarse sample and interpolates the signal. */
export class FractalTransformer {
  private constructor() {}

  /** Writes the length, stride and decimated coarse samples. */
  public static writeTo(
    output: BitOutputStream | null | undefined,
    values: ArrayLike<number> | null | undefined,
    stride: number
  ): void {
    const source = requireValue(values, "Values must not be null.");
    if (stride < 1) {
      throw new InvalidArgumentError("Stride must be >= 1: " + stride);
    }
    const out = requireOutput(output);
    const coarseLength = source.length === 0
      ? 0
      : Math.floor((source.length - 1) / stride) + 1;
    const coarse: number[] = [];
    for (let index = 0; index < coarseLength; index++) {
      coarse.push(source[index * stride]);
    }
    writeInt32(out, source.length);
    writeInt32(out, stride);
    writeDoubles(out, coarse);
  }

  /** Reads a decimated signal and linearly interpolates the missing samples. */
  public static readFrom(
    input: BitInputStream | null | undefined
  ): number[] {
    const source = requireInput(input);
    const length = readInt32(source);
    const stride = readInt32(source);
    const coarse = readDoubles(source);
    if (length < 0 || stride < 1) {
      throw new InvalidArgumentError("Invalid fractal transform header.");
    }
    const result: number[] = [];
    for (let index = 0; index < length; index++) {
      const coarseIndex = Math.floor(index / stride);
      if (coarseIndex >= coarse.length) {
        throw new IndexOutOfBoundsError("Fractal coarse index out of range.");
      }
      if (coarseIndex + 1 >= coarse.length) {
        result.push(coarse[coarseIndex]);
      } else {
        const fraction = (index % stride) / stride;
        result.push(
          coarse[coarseIndex] +
            fraction * (coarse[coarseIndex + 1] - coarse[coarseIndex])
        );
      }
    }
    return result;
  }
}

export default FractalTransformer;
