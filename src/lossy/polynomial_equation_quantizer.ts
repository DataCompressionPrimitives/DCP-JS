import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { InvalidArgumentError } from "../errors.js";
import {
  readDoubles,
  writeDoubles
} from "../bit/bit_stream_codec_support.js";
import { RegressionTransformer } from "./regression_transformer.js";
import {
  copyOfNumbers,
  readInt32,
  requireInput,
  requireOutput,
  requireValue,
  writeInt32
} from "./lossy_support.js";

function solve(augmented: ArrayLike<ArrayLike<number>>): number[] {
  const dimension = augmented.length;
  const matrix: number[][] = [];
  for (let row = 0; row < dimension; row++) {
    matrix.push(copyOfNumbers(augmented[row], dimension + 1));
  }
  for (let column = 0; column < dimension; column++) {
    let pivot = column;
    for (let row = column + 1; row < dimension; row++) {
      if (Math.abs(matrix[row][column]) > Math.abs(matrix[pivot][column])) {
        pivot = row;
      }
    }
    if (Math.abs(matrix[pivot][column]) < 1e-12) {
      continue;
    }
    const swap = matrix[column];
    matrix[column] = matrix[pivot];
    matrix[pivot] = swap;
    const divisor = matrix[column][column];
    for (let entry = column; entry <= dimension; entry++) {
      matrix[column][entry] /= divisor;
    }
    for (let row = 0; row < dimension; row++) {
      if (row === column) continue;
      const factor = matrix[row][column];
      if (factor === 0.0) continue;
      for (let entry = column; entry <= dimension; entry++) {
        matrix[row][entry] -= factor * matrix[column][entry];
      }
    }
  }
  const solution: number[] = [];
  for (let index = 0; index < dimension; index++) {
    solution.push(matrix[index][dimension]);
  }
  return solution;
}

/** Fits a polynomial of a chosen degree to a signal using least squares. */
export class PolynomialEquationQuantizer {
  private constructor() {}

  /** Fits a polynomial of degree 0-8 and writes its coefficients. */
  public static writeTo(
    output: BitOutputStream | null | undefined,
    values: ArrayLike<number> | null | undefined,
    degree: number
  ): void {
    const source = requireValue(values, "Values must not be null.");
    if (degree < 0 || degree > 8) {
      throw new InvalidArgumentError("Degree must be 0-8: " + degree);
    }
    const out = requireOutput(output);
    let coefficients: number[];
    if (degree === 1) {
      coefficients = RegressionTransformer.fitLinear(source);
    } else {
      const dimension = degree + 1;
      const matrix: number[][] = [];
      for (let row = 0; row < dimension; row++) {
        const matrixRow: number[] = [];
        for (let column = 0; column < dimension; column++) {
          let sum = 0.0;
          for (let index = 0; index < source.length; index++) {
            sum += Math.pow(index, row + column);
          }
          matrixRow.push(sum);
        }
        let rhs = 0.0;
        for (let index = 0; index < source.length; index++) {
          rhs += source[index] * Math.pow(index, row);
        }
        matrixRow.push(rhs);
        matrix.push(matrixRow);
      }
      coefficients = solve(matrix);
    }
    writeInt32(out, source.length);
    writeInt32(out, degree);
    writeDoubles(out, coefficients);
  }

  /** Reads polynomial coefficients and evaluates them at integer indices. */
  public static readFrom(
    input: BitInputStream | null | undefined
  ): number[] {
    const source = requireInput(input);
    const count = readInt32(source);
    const degree = readInt32(source);
    const coefficients = readDoubles(source);
    if (
      count < 0 ||
      degree < 0 ||
      degree > 8 ||
      coefficients.length !== degree + 1
    ) {
      throw new InvalidArgumentError("Invalid polynomial header.");
    }
    const result: number[] = [];
    for (let index = 0; index < count; index++) {
      let value = 0.0;
      let power = 1.0;
      for (let coefficientIndex = 0; coefficientIndex < coefficients.length; coefficientIndex++) {
        value += coefficients[coefficientIndex] * power;
        power *= index;
      }
      result.push(value);
    }
    return result;
  }
}

export default PolynomialEquationQuantizer;
