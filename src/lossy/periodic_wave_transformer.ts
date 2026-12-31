import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { InvalidArgumentError } from "../errors.js";
import { readDoubles, writeDoubles } from "../bit/bit_stream_codec_support.js";
import {
  readInt32,
  requireInput,
  requireOutput,
  requireValue,
  writeInt32
} from "./lossy_support.js";

/** Periodic wave transformer: averages each residue class modulo a period and repeats it. */
export class PeriodicWaveTransformer {
  private constructor() {}

  /** Writes the length, period and averaged wave pattern. */
  public static writeTo(
    output: BitOutputStream | null | undefined,
    values: ArrayLike<number> | null | undefined,
    period: number
  ): void {
    const source = requireValue(values, "Values must not be null.");
    if (period < 1 || period > 65536) {
      throw new InvalidArgumentError("Period must be 1-65536: " + period);
    }
    const out = requireOutput(output);
    const sums: number[] = [];
    const counts: number[] = [];
    for (let index = 0; index < period; index++) {
      sums.push(0.0);
      counts.push(0);
    }
    for (let index = 0; index < source.length; index++) {
      const residue = index % period;
      sums[residue] += source[index];
      counts[residue]++;
    }
    const pattern: number[] = [];
    for (let residue = 0; residue < period; residue++) {
      pattern.push(counts[residue] === 0 ? 0.0 : sums[residue] / counts[residue]);
    }
    writeInt32(out, source.length);
    writeInt32(out, period);
    writeDoubles(out, pattern);
  }

  /** Reads a periodic pattern and repeats it to the stored length. */
  public static readFrom(
    input: BitInputStream | null | undefined
  ): number[] {
    const source = requireInput(input);
    const length = readInt32(source);
    const period = readInt32(source);
    const pattern = readDoubles(source);
    if (length < 0 || period < 1 || pattern.length !== period) {
      throw new InvalidArgumentError("Invalid periodic wave header.");
    }
    const result: number[] = [];
    for (let index = 0; index < length; index++) {
      result.push(pattern[index % period]);
    }
    return result;
  }
}

export default PeriodicWaveTransformer;
