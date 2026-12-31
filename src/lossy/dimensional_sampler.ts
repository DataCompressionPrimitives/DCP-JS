import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { InvalidArgumentError } from "../errors.js";
import { readDouble, writeDouble } from "../bit/bit_stream_codec_support.js";
import {
  readInt32,
  requireInput,
  requireOutput,
  writeInt32
} from "./lossy_support.js";

/** Projects points onto a selected subset of dimensions and serializes the sampled matrix. */
export class DimensionalSampler {
  private constructor() {}

  /** Samples the requested column indices from each row. */
  public static sample(
    points: ArrayLike<ArrayLike<number>> | null | undefined,
    dimensions: ArrayLike<number> | null | undefined
  ): number[][] {
    if (points === null || points === undefined || dimensions === null || dimensions === undefined) {
      throw new InvalidArgumentError("Points and dimensions must not be null.");
    }
    const result: number[][] = [];
    for (let row = 0; row < points.length; row++) {
      const point = points[row];
      if (point === null || point === undefined) {
        throw new InvalidArgumentError("Point row is null.");
      }
      const sampledRow: number[] = [];
      for (let column = 0; column < dimensions.length; column++) {
        const dimension = dimensions[column];
        if (dimension < 0 || dimension >= point.length) {
          throw new InvalidArgumentError("Dimension out of range: " + dimension);
        }
        sampledRow.push(point[dimension]);
      }
      result.push(sampledRow);
    }
    return result;
  }

  /** Writes the sampled matrix header and values. */
  public static writeTo(
    output: BitOutputStream | null | undefined,
    points: ArrayLike<ArrayLike<number>> | null | undefined,
    dimensions: ArrayLike<number> | null | undefined
  ): void {
    const sampled = DimensionalSampler.sample(points, dimensions);
    const out = requireOutput(output);
    const selected = dimensions as ArrayLike<number>;
    writeInt32(out, sampled.length);
    writeInt32(out, selected.length);
    for (let index = 0; index < selected.length; index++) {
      writeInt32(out, selected[index]);
    }
    for (let row = 0; row < sampled.length; row++) {
      for (let column = 0; column < sampled[row].length; column++) {
        writeDouble(out, sampled[row][column]);
      }
    }
  }

  /** Reads a sampled matrix, skipping the stored dimension list. */
  public static readFrom(
    input: BitInputStream | null | undefined
  ): number[][] {
    const source = requireInput(input);
    const rows = readInt32(source);
    const columns = readInt32(source);
    if (rows < 0 || columns < 0) {
      throw new InvalidArgumentError("Invalid sampled matrix dimensions.");
    }
    for (let index = 0; index < columns; index++) {
      readInt32(source);
    }
    const result: number[][] = [];
    for (let row = 0; row < rows; row++) {
      const sampledRow: number[] = [];
      for (let column = 0; column < columns; column++) {
        sampledRow.push(readDouble(source));
      }
      result.push(sampledRow);
    }
    return result;
  }

  /** Reads only the stored dimension indices from a sampled matrix stream. */
  public static readDimensions(
    input: BitInputStream | null | undefined
  ): number[] {
    const source = requireInput(input);
    readInt32(source);
    const columns = readInt32(source);
    if (columns < 0) {
      throw new InvalidArgumentError("Invalid sampled matrix dimensions.");
    }
    const dimensions: number[] = [];
    for (let index = 0; index < columns; index++) {
      dimensions.push(readInt32(source));
    }
    return dimensions;
  }

  /** Flattens a rectangular matrix in row-major order. */
  public static flatten(values: ArrayLike<ArrayLike<number>>): number[] {
    const rows = values.length;
    const columns = rows === 0 ? 0 : values[0].length;
    const result: number[] = [];
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        result.push(values[row][column]);
      }
    }
    return result;
  }
}

export default DimensionalSampler;
