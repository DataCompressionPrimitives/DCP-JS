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
  copyOfNumbers,
  countLeadingZeros32,
  readInt32,
  requireInput,
  requireOutput,
  requireValue,
  writeInt32
} from "./lossy_support.js";

/** Vector quantizer using k-means codebook training and index assignment. */
export class VectorQuantizer {
  private constructor() {}

  private static nearest(centroids: ArrayLike<ArrayLike<number>>, vector: ArrayLike<number>): number {
    let bestIndex = 0;
    let bestDistance = VectorQuantizer.distance(centroids[0], vector);
    for (let index = 1; index < centroids.length; index++) {
      const currentDistance = VectorQuantizer.distance(centroids[index], vector);
      if (currentDistance < bestDistance) {
        bestDistance = currentDistance;
        bestIndex = index;
      }
    }
    return bestIndex;
  }

  private static distance(first: ArrayLike<number>, second: ArrayLike<number>): number {
    let sum = 0.0;
    for (let dim = 0; dim < first.length; dim++) {
      const difference = first[dim] - second[dim];
      sum += difference * difference;
    }
    return sum;
  }

  /** Trains a codebook and writes centroids and assignments. */
  public static writeTo(
    output: BitOutputStream | null | undefined,
    vectors: ArrayLike<ArrayLike<number>> | null | undefined,
    codebookSize: number,
    iterations: number
  ): void {
    const source = requireValue(vectors, "Vectors must not be null.");
    const out = requireOutput(output);
    if (source.length === 0) {
      writeInt32(out, 0);
      writeInt32(out, 0);
      writeInt32(out, 1);
      return;
    }
    const dimension = source[0].length;
    if (dimension === 0) {
      throw new InvalidArgumentError("Vector dimension must be positive.");
    }
    if (codebookSize < 1 || codebookSize > 256) {
      throw new InvalidArgumentError("Codebook size must be 1-256: " + codebookSize);
    }
    if (iterations < 0) {
      throw new InvalidArgumentError("Iterations cannot be negative.");
    }
    const actualSize = Math.min(codebookSize, source.length);
    const centroids: number[][] = [];
    for (let cluster = 0; cluster < actualSize; cluster++) {
      const row = source[cluster];
      if (row === null || row === undefined || row.length < dimension) {
        throw new InvalidArgumentError("Vector dimension mismatch.");
      }
      centroids.push(copyOfNumbers(row, dimension));
    }
    const assignments: number[] = [];
    for (let index = 0; index < source.length; index++) assignments.push(0);
    for (let iteration = 0; iteration < iterations; iteration++) {
      const sums: number[][] = [];
      const counts: number[] = [];
      for (let cluster = 0; cluster < actualSize; cluster++) {
        sums.push(copyOfNumbers([], dimension));
        counts.push(0);
      }
      for (let index = 0; index < source.length; index++) {
        const row = source[index];
        if (row === null || row === undefined || row.length < dimension) {
          throw new InvalidArgumentError("Vector dimension mismatch.");
        }
        const nearest = VectorQuantizer.nearest(centroids, row);
        assignments[index] = nearest;
        counts[nearest]++;
        for (let dim = 0; dim < dimension; dim++) {
          sums[nearest][dim] += row[dim];
        }
      }
      for (let cluster = 0; cluster < actualSize; cluster++) {
        if (counts[cluster] > 0) {
          for (let dim = 0; dim < dimension; dim++) {
            centroids[cluster][dim] = sums[cluster][dim] / counts[cluster];
          }
        }
      }
    }
    for (let index = 0; index < source.length; index++) {
      assignments[index] = VectorQuantizer.nearest(centroids, source[index]);
    }
    const bitsPerIndex = actualSize <= 1
      ? 1
      : 32 - countLeadingZeros32(actualSize - 1);
    writeInt32(out, source.length);
    writeInt32(out, dimension);
    writeInt32(out, actualSize);
    writeInt32(out, bitsPerIndex);
    for (let cluster = 0; cluster < centroids.length; cluster++) {
      for (let dim = 0; dim < dimension; dim++) {
        writeDouble(out, centroids[cluster][dim]);
      }
    }
    for (let index = 0; index < source.length; index++) {
      writeUnsigned(out, assignments[index], bitsPerIndex);
    }
  }

  /** Reads centroids and assignments and reconstructs quantized vectors. */
  public static readFrom(
    input: BitInputStream | null | undefined
  ): number[][] {
    const source = requireInput(input);
    const vectorCount = readInt32(source);
    const dimension = readInt32(source);
    const codebookSize = readInt32(source);
    if (vectorCount === 0 && dimension === 0) {
      return [];
    }
    if (
      vectorCount < 0 ||
      dimension < 1 ||
      codebookSize < 1 ||
      codebookSize > 256
    ) {
      throw new InvalidArgumentError("Invalid vector quantizer header.");
    }
    const bitsPerIndex = readInt32(source);
    if (bitsPerIndex < 1 || bitsPerIndex > 8) {
      throw new InvalidArgumentError("Invalid vector index width.");
    }
    const centroids: number[][] = [];
    for (let cluster = 0; cluster < codebookSize; cluster++) {
      const centroid: number[] = [];
      for (let dim = 0; dim < dimension; dim++) {
        centroid.push(readDouble(source));
      }
      centroids.push(centroid);
    }
    const result: number[][] = [];
    for (let index = 0; index < vectorCount; index++) {
      const cluster = readUnsigned(source, bitsPerIndex);
      if (cluster < 0 || cluster >= codebookSize) {
        throw new InvalidArgumentError("Vector index out of range: " + cluster);
      }
      result.push(copyOfNumbers(centroids[cluster], dimension));
    }
    return result;
  }
}

export default VectorQuantizer;
