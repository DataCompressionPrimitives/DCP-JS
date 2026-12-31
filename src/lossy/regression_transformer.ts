import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { InvalidArgumentError } from "../errors.js";
import { readDouble, writeDouble } from "../bit/bit_stream_codec_support.js";
import {
  readInt32,
  requireInput,
  requireOutput,
  requireValue,
  writeInt32
} from "./lossy_support.js";

/** Linear regression transformer fitting y = intercept + slope * x and reconstructing the line. */
export class RegressionTransformer {
  private constructor() {}

  /** Fits intercept and slope coefficients by least squares over integer indices. */
  public static fitLinear(
    values: ArrayLike<number> | null | undefined
  ): number[] {
    const source = requireValue(values, "Values must not be null.");
    const count = source.length;
    const meanX = (count - 1) / 2.0;
    let meanY = 0.0;
    for (let index = 0; index < count; index++) {
      meanY += source[index];
    }
    meanY = count === 0 ? 0.0 : meanY / count;
    let covariance = 0.0;
    let varianceX = 0.0;
    for (let index = 0; index < count; index++) {
      const dx = index - meanX;
      covariance += dx * (source[index] - meanY);
      varianceX += dx * dx;
    }
    const slope = varianceX === 0.0 ? 0.0 : covariance / varianceX;
    const intercept = meanY - slope * meanX;
    return [intercept, slope];
  }

  /** Writes the count, intercept and slope. */
  public static writeTo(
    output: BitOutputStream | null | undefined,
    values: ArrayLike<number> | null | undefined
  ): void {
    const coefficients = RegressionTransformer.fitLinear(values);
    const out = requireOutput(output);
    writeInt32(out, (values as ArrayLike<number>).length);
    writeDouble(out, coefficients[0]);
    writeDouble(out, coefficients[1]);
  }

  /** Reads a fitted line and evaluates it at integer indices. */
  public static readFrom(
    input: BitInputStream | null | undefined
  ): number[] {
    const source = requireInput(input);
    const count = readInt32(source);
    const intercept = readDouble(source);
    const slope = readDouble(source);
    if (count < 0) {
      throw new InvalidArgumentError("Invalid regression count.");
    }
    const result: number[] = [];
    for (let index = 0; index < count; index++) {
      result.push(intercept + slope * index);
    }
    return result;
  }
}

export default RegressionTransformer;
