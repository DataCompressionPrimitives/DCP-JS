import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { readDoubles, writeDoubles } from "../bit/bit_stream_codec_support.js";
import {
  requireInput,
  requireOutput,
  requireValue
} from "./lossy_support.js";

/** Differential transformer: stores successive differences and reconstructs by integration. */
export class DifferentialTransformer {
  private constructor() {}

  /** Computes first differences from an initial value of zero. */
  public static transform(
    values: ArrayLike<number> | null | undefined
  ): number[] {
    const source = requireValue(values, "Values must not be null.");
    const deltas: number[] = [];
    let previous = 0.0;
    for (let index = 0; index < source.length; index++) {
      deltas.push(source[index] - previous);
      previous = source[index];
    }
    return deltas;
  }

  /** Reconstructs values from successive differences. */
  public static inverse(
    deltas: ArrayLike<number> | null | undefined
  ): number[] {
    const source = requireValue(deltas, "Deltas must not be null.");
    const values: number[] = [];
    let running = 0.0;
    for (let index = 0; index < source.length; index++) {
      running += source[index];
      values.push(running);
    }
    return values;
  }

  /** Writes the framed difference sequence. */
  public static writeTo(
    output: BitOutputStream | null | undefined,
    values: ArrayLike<number> | null | undefined
  ): void {
    const deltas = DifferentialTransformer.transform(values);
    const out = requireOutput(output);
    writeDoubles(out, deltas);
  }

  /** Reads a framed difference sequence and integrates it. */
  public static readFrom(
    input: BitInputStream | null | undefined
  ): number[] {
    return DifferentialTransformer.inverse(readDoubles(requireInput(input)));
  }
}

export default DifferentialTransformer;
