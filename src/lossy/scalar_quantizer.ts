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
  writeInt32
} from "./lossy_support.js";

/** Uniform scalar quantizer with a fixed step size. */
export class ScalarQuantizer {
  private constructor() {}

  private static validateStep(stepSize: number): void {
    if (!(stepSize > 0.0) || !isFiniteNumber(stepSize)) {
      throw new InvalidArgumentError("Step size must be positive and finite.");
    }
  }

  private static quantizeScalar(value: number, stepSize: number): number {
    if (typeof value !== "number" || isNaN(value) || !isFiniteNumber(value)) {
      throw new InvalidArgumentError("Value must be finite: " + value);
    }
    const quantized = javaRound(value / stepSize);
    if (quantized < -2147483648 || quantized > 2147483647) {
      throw new InvalidArgumentError("Quantized value out of range: " + quantized);
    }
    return quantized;
  }

  /** Quantizes one value to a signed 32-bit level. */
  public static quantize(value: number, stepSize: number): number;
  /** Quantizes an array of values to signed 32-bit levels. */
  public static quantize(
    values: ArrayLike<number> | null | undefined,
    stepSize: number
  ): number[];
  public static quantize(
    valueOrValues: number | ArrayLike<number> | null | undefined,
    stepSize: number
  ): number | number[] {
    if (valueOrValues === null || valueOrValues === undefined) {
      throw new InvalidArgumentError("Values must not be null.");
    }
    ScalarQuantizer.validateStep(stepSize);
    if (typeof valueOrValues === "number") {
      return ScalarQuantizer.quantizeScalar(valueOrValues, stepSize);
    }
    const result: number[] = [];
    for (let index = 0; index < valueOrValues.length; index++) {
      result.push(ScalarQuantizer.quantizeScalar(valueOrValues[index], stepSize));
    }
    return result;
  }

  /** Dequantizes one level with the step size. */
  public static dequantize(quantized: number, stepSize: number): number;
  /** Dequantizes an array of signed or byte levels with the step size. */
  public static dequantize(
    quantized: ArrayLike<number> | null | undefined,
    stepSize: number
  ): number[];
  public static dequantize(
    quantizedOrValues: number | ArrayLike<number> | null | undefined,
    stepSize: number
  ): number | number[] {
    if (quantizedOrValues === null || quantizedOrValues === undefined) {
      throw new InvalidArgumentError("Quantized values must not be null.");
    }
    ScalarQuantizer.validateStep(stepSize);
    if (typeof quantizedOrValues === "number") {
      return quantizedOrValues * stepSize;
    }
    const result: number[] = [];
    for (let index = 0; index < quantizedOrValues.length; index++) {
      result.push(quantizedOrValues[index] * stepSize);
    }
    return result;
  }

  /** Writes the count, step size and quantized levels. */
  public static writeTo(
    output: BitOutputStream | null | undefined,
    values: ArrayLike<number> | null | undefined,
    stepSize: number
  ): void {
    const quantized = ScalarQuantizer.quantize(values, stepSize);
    const out = requireOutput(output);
    writeInt32(out, quantized.length);
    writeDouble(out, stepSize);
    for (let index = 0; index < quantized.length; index++) {
      writeInt32(out, quantized[index]);
    }
  }

  /** Reads a quantized level sequence and dequantizes it. */
  public static readFrom(
    input: BitInputStream | null | undefined
  ): number[] {
    const source = requireInput(input);
    const count = readInt32(source);
    const stepSize = readDouble(source);
    if (count < 0 || !(stepSize > 0.0)) {
      throw new InvalidArgumentError("Invalid scalar quantizer header.");
    }
    const result: number[] = [];
    for (let index = 0; index < count; index++) {
      result.push(readInt32(source) * stepSize);
    }
    return result;
  }
}

export default ScalarQuantizer;
