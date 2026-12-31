import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { InvalidArgumentError } from "../errors.js";
import {
  readDoubles,
  writeDoubles
} from "../bit/bit_stream_codec_support.js";
import {
  copyOfNumbers,
  readInt32,
  requireInput,
  requireOutput,
  writeInt32
} from "./lossy_support.js";

const POWER_ITERATIONS = 64;

interface Projection {
  rows: number;
  dimension: number;
  components: number;
  mean: number[];
  basis: number[][];
  projections: number[][];
}

function multiply(matrix: ArrayLike<ArrayLike<number>>, vector: ArrayLike<number>): number[] {
  const result: number[] = [];
  for (let row = 0; row < vector.length; row++) {
    let sum = 0.0;
    for (let column = 0; column < vector.length; column++) {
      sum += matrix[row][column] * vector[column];
    }
    result.push(sum);
  }
  return result;
}

function dot(first: ArrayLike<number>, second: ArrayLike<number>): number {
  let sum = 0.0;
  for (let index = 0; index < first.length; index++) {
    sum += first[index] * second[index];
  }
  return sum;
}

function vectorNorm(values: ArrayLike<number>): number {
  return Math.sqrt(dot(values, values));
}

function reconstruct(
  rows: number,
  dimension: number,
  components: number,
  mean: ArrayLike<number>,
  basis: ArrayLike<ArrayLike<number>>,
  projections: ArrayLike<ArrayLike<number>>
): number[][] {
  const result: number[][] = [];
  for (let row = 0; row < rows; row++) {
    const reconstructed = copyOfNumbers(mean, dimension);
    for (let component = 0; component < components; component++) {
      for (let dim = 0; dim < dimension; dim++) {
        reconstructed[dim] += projections[row][component] * basis[component][dim];
      }
    }
    result.push(reconstructed);
  }
  return result;
}

function computeProjection(
  data: ArrayLike<ArrayLike<number>> | null | undefined,
  components: number
): Projection {
  if (data === null || data === undefined) {
    throw new InvalidArgumentError("Data must not be null.");
  }
  if (data.length === 0) {
    return {
      rows: 0,
      dimension: 0,
      components: 0,
      mean: [],
      basis: [],
      projections: []
    };
  }
  const dimension = data[0].length;
  if (dimension === 0) {
    throw new InvalidArgumentError("Dimension must be positive.");
  }
  if (components < 0 || components > dimension) {
    throw new InvalidArgumentError(
      "Components must be in range 0-" + dimension + ": " + components
    );
  }
  const rows = data.length;
  const mean: number[] = [];
  for (let dim = 0; dim < dimension; dim++) mean.push(0.0);
  for (let row = 0; row < rows; row++) {
    const values = data[row];
    if (values === null || values === undefined) {
      throw new InvalidArgumentError("Data row must not be null.");
    }
    for (let dim = 0; dim < dimension; dim++) {
      mean[dim] += values[dim];
    }
  }
  for (let dim = 0; dim < dimension; dim++) {
    mean[dim] /= rows;
  }
  const covariance: number[][] = [];
  for (let first = 0; first < dimension; first++) {
    covariance.push(copyOfNumbers([], dimension));
  }
  for (let row = 0; row < rows; row++) {
    const values = data[row];
    for (let first = 0; first < dimension; first++) {
      const centeredFirst = values[first] - mean[first];
      for (let second = first; second < dimension; second++) {
        covariance[first][second] += centeredFirst * (values[second] - mean[second]);
      }
    }
  }
  for (let first = 0; first < dimension; first++) {
    for (let second = first; second < dimension; second++) {
      covariance[first][second] /= rows;
      covariance[second][first] = covariance[first][second];
    }
  }
  const basis: number[][] = [];
  for (let component = 0; component < components; component++) {
    let vector: number[] = copyOfNumbers([], dimension);
    vector[component % dimension] = 1.0;
    for (let iteration = 0; iteration < POWER_ITERATIONS; iteration++) {
      const next = multiply(covariance, vector);
      const normValue = vectorNorm(next);
      if (normValue < 1e-12) {
        vector = copyOfNumbers([], dimension);
        break;
      }
      for (let dim = 0; dim < dimension; dim++) {
        vector[dim] = next[dim] / normValue;
      }
    }
    const eigenvalue = dot(vector, multiply(covariance, vector));
    basis.push(vector);
    for (let first = 0; first < dimension; first++) {
      for (let second = 0; second < dimension; second++) {
        covariance[first][second] -= eigenvalue * vector[first] * vector[second];
      }
    }
  }
  const projections: number[][] = [];
  for (let row = 0; row < rows; row++) {
    const rowProjections: number[] = [];
    for (let component = 0; component < components; component++) {
      let projection = 0.0;
      for (let dim = 0; dim < dimension; dim++) {
        projection += (data[row][dim] - mean[dim]) * basis[component][dim];
      }
      rowProjections.push(projection);
    }
    projections.push(rowProjections);
  }
  return {
    rows: rows,
    dimension: dimension,
    components: components,
    mean: mean,
    basis: basis,
    projections: projections
  };
}

/** Eigenvalue (PCA-style) sampler using iterative power iteration and deflation. */
export class EigenvalueSampler {
  private constructor() {}

  /** Projects the data onto principal components and reconstructs the approximation. */
  public static sample(
    data: ArrayLike<ArrayLike<number>> | null | undefined,
    components: number
  ): number[][] {
    const projection = computeProjection(data, components);
    return reconstruct(
      projection.rows,
      projection.dimension,
      projection.components,
      projection.mean,
      projection.basis,
      projection.projections
    );
  }

  /** Writes the mean, basis vectors and projections. */
  public static writeTo(
    output: BitOutputStream | null | undefined,
    data: ArrayLike<ArrayLike<number>> | null | undefined,
    components: number
  ): void {
    const projection = computeProjection(data, components);
    const out = requireOutput(output);
    writeInt32(out, projection.rows);
    writeInt32(out, projection.dimension);
    writeInt32(out, projection.components);
    if (projection.rows === 0 && projection.dimension === 0) return;
    writeDoubles(out, projection.mean);
    for (let component = 0; component < projection.basis.length; component++) {
      writeDoubles(out, projection.basis[component]);
    }
    for (let row = 0; row < projection.projections.length; row++) {
      writeDoubles(out, projection.projections[row]);
    }
  }

  /** Reads a projection and reconstructs the approximated data. */
  public static readFrom(
    input: BitInputStream | null | undefined
  ): number[][] {
    const source = requireInput(input);
    const rows = readInt32(source);
    const dimension = readInt32(source);
    const components = readInt32(source);
    if (rows === 0 && dimension === 0) {
      return [];
    }
    if (rows < 0 || dimension < 1 || components < 0 || components > dimension) {
      throw new InvalidArgumentError("Invalid eigenvalue sampler header.");
    }
    const mean = readDoubles(source);
    if (mean.length !== dimension) {
      throw new InvalidArgumentError("Invalid mean dimension.");
    }
    const basis: number[][] = [];
    for (let component = 0; component < components; component++) {
      const vector = readDoubles(source);
      if (vector.length !== dimension) {
        throw new InvalidArgumentError("Invalid basis vector dimension.");
      }
      basis.push(vector);
    }
    const projections: number[][] = [];
    for (let row = 0; row < rows; row++) {
      const rowProjection = readDoubles(source);
      if (rowProjection.length !== components) {
        throw new InvalidArgumentError("Invalid projection dimension.");
      }
      projections.push(rowProjection);
    }
    return reconstruct(rows, dimension, components, mean, basis, projections);
  }
}

export default EigenvalueSampler;
