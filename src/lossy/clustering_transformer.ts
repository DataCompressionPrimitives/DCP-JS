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
  countLeadingZeros32,
  readInt32,
  requireInput,
  requireOutput,
  requireValue,
  writeInt32
} from "./lossy_support.js";

/** One-dimensional k-means clustering transformer storing centroids and cluster assignments. */
export class ClusteringTransformer {
  private constructor() {}

  private static nearest(centroids: ArrayLike<number>, value: number): number {
    let bestIndex = 0;
    let bestDistance = Math.abs(value - centroids[0]);
    for (let index = 1; index < centroids.length; index++) {
      const distance = Math.abs(value - centroids[index]);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = index;
      }
    }
    return bestIndex;
  }

  /** Trains up to clusterCount centroids and writes the assignments. */
  public static writeTo(
    output: BitOutputStream | null | undefined,
    values: ArrayLike<number> | null | undefined,
    clusterCount: number,
    iterations: number
  ): void {
    const source = requireValue(values, "Values must not be null.");
    if (clusterCount < 1 || clusterCount > 256) {
      throw new InvalidArgumentError("Cluster count must be 1-256: " + clusterCount);
    }
    if (iterations < 0) {
      throw new InvalidArgumentError("Iterations cannot be negative.");
    }
    const out = requireOutput(output);
    let minimum = Infinity;
    let maximum = -Infinity;
    for (let index = 0; index < source.length; index++) {
      minimum = Math.min(minimum, source[index]);
      maximum = Math.max(maximum, source[index]);
    }
    if (source.length === 0) {
      minimum = 0.0;
      maximum = 0.0;
    }
    const actualClusters = Math.max(1, Math.min(clusterCount, source.length));
    const centroids: number[] = [];
    for (let index = 0; index < actualClusters; index++) {
      centroids.push(
        actualClusters === 1
          ? (minimum + maximum) / 2.0
          : minimum + ((maximum - minimum) * index) / (actualClusters - 1)
      );
    }
    const assignments: number[] = [];
    for (let index = 0; index < source.length; index++) assignments.push(0);
    for (let iteration = 0; iteration < iterations; iteration++) {
      const sums: number[] = [];
      const counts: number[] = [];
      for (let cluster = 0; cluster < actualClusters; cluster++) {
        sums.push(0.0);
        counts.push(0);
      }
      for (let index = 0; index < source.length; index++) {
        const assignment = ClusteringTransformer.nearest(centroids, source[index]);
        assignments[index] = assignment;
        sums[assignment] += source[index];
        counts[assignment]++;
      }
      for (let cluster = 0; cluster < actualClusters; cluster++) {
        if (counts[cluster] > 0) {
          centroids[cluster] = sums[cluster] / counts[cluster];
        }
      }
    }
    for (let index = 0; index < source.length; index++) {
      assignments[index] = ClusteringTransformer.nearest(centroids, source[index]);
    }
    const bitsPerCluster = actualClusters <= 1
      ? 1
      : 32 - countLeadingZeros32(actualClusters - 1);
    writeInt32(out, source.length);
    writeInt32(out, actualClusters);
    writeInt32(out, bitsPerCluster);
    for (let index = 0; index < actualClusters; index++) {
      writeDouble(out, centroids[index]);
    }
    for (let index = 0; index < source.length; index++) {
      writeUnsigned(out, assignments[index], bitsPerCluster);
    }
  }

  /** Reads centroids and assignments and reconstructs values. */
  public static readFrom(
    input: BitInputStream | null | undefined
  ): number[] {
    const source = requireInput(input);
    const count = readInt32(source);
    const clusterCount = readInt32(source);
    const bitsPerCluster = readInt32(source);
    if (
      count < 0 ||
      clusterCount < 1 ||
      clusterCount > 256 ||
      bitsPerCluster < 1 ||
      bitsPerCluster > 8
    ) {
      throw new InvalidArgumentError("Invalid clustering header.");
    }
    const centroids: number[] = [];
    for (let index = 0; index < clusterCount; index++) {
      centroids.push(readDouble(source));
    }
    const result: number[] = [];
    for (let index = 0; index < count; index++) {
      const cluster = readUnsigned(source, bitsPerCluster);
      if (cluster < 0 || cluster >= clusterCount) {
        throw new InvalidArgumentError("Cluster index out of range: " + cluster);
      }
      result.push(centroids[cluster]);
    }
    return result;
  }
}

export default ClusteringTransformer;
